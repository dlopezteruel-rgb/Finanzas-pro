import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {NeonFailure,validateControlPlane,type ReviewedTarget,type ControlPlaneEvidence} from './approval';
import {controlPlaneRequestPlan} from './validation';

const exec=promisify(execFile);
export interface CliMetadataSource {cliFile:string; profile:string}

/** Fixed GET requests only. No shell, SQL, credential export or context discovery. */
export function metadataCommand(target:ReviewedTarget,source:CliMetadataSource,url:string):string[] {
  if(!path.isAbsolute(source.cliFile)||!/^[-a-zA-Z0-9_]{1,80}$/.test(source.profile)||!controlPlaneRequestPlan(target).includes(url))throw new NeonFailure('CONFIGURATION');
  const route=url.slice('https://console.neon.tech/api/v2'.length);
  return ['--use-system-ca',source.cliFile,'api',route,'--method','GET','--profile',source.profile,'--output','json'];
}

export function metadataEnvironment(inherited:NodeJS.ProcessEnv=process.env):NodeJS.ProcessEnv {
  if(inherited.NODE_TLS_REJECT_UNAUTHORIZED==='0')throw new NeonFailure('CONFIGURATION');
  // The explicitly selected OS-keyring profile owns authentication. No inherited
  // API key, host override, node injection or PG credential reaches the child.
  return Object.fromEntries(Object.entries(inherited).filter(([key])=>/^(PATH|SystemRoot|WINDIR|TEMP|TMP|COMSPEC|PATHEXT|HOME|USERPROFILE|APPDATA|LOCALAPPDATA|XDG_CONFIG_HOME|XDG_DATA_HOME|DBUS_SESSION_BUS_ADDRESS)$/i.test(key)));
}

export function normalizeMetadata(target:ReviewedTarget,p:any,b:any,e:any,fetchedAt:string):ControlPlaneEvidence {
  const evidence:ControlPlaneEvidence={
    project:{id:p?.project?.id,region_id:p?.project?.region_id},
    branch:{id:b?.branch?.id,project_id:b?.branch?.project_id,name:b?.branch?.name,default:b?.branch?.default},
    endpoints:e?.endpoint?[{id:e.endpoint.id,project_id:e.endpoint.project_id,branch_id:e.endpoint.branch_id,host:e.endpoint.host,type:e.endpoint.type}]:[],
    fetchedAt,
  };
  validateControlPlane(target,evidence);
  return evidence;
}

/** Public metadata only; this read does not mint a database capability. The
 * stage-B attestation calls it again in-process immediately before connection. */
export async function readCliMetadata(target:ReviewedTarget,source:CliMetadataSource):Promise<ControlPlaneEvidence> {
  const startedAt=new Date().toISOString();
  const env=metadataEnvironment();
  const responses=[];
  for(const url of controlPlaneRequestPlan(target)) {
    const args=metadataCommand(target,source,url);
    try {
      const {stdout}=await exec(process.execPath,args,{env,windowsHide:true,timeout:20000,maxBuffer:131072});
      responses.push(JSON.parse(stdout));
    }catch{throw new NeonFailure('CLIENT_FAILED');}
  }
  return normalizeMetadata(target,responses[0],responses[1],responses[2],startedAt);
}
