import {reviewedConfiguration} from './approved';
import {NeonFailure,requireStageBAuthorization,validateControlPlane,type ReviewedTarget,type ControlPlaneEvidence} from './approval';
import {reviewPlan} from './plans';
import {readCliMetadata,type CliMetadataSource} from './metadata';
import {readApiMetadata} from './railwayMetadata';

const verified = new WeakMap<object,{time:number;operation:string}>();
export function isAttestedTarget(target: ReviewedTarget, operation?:string): boolean {
  const proof=verified.get(target);
  const elapsed=proof ? performance.now()-proof.time : -1;
  return proof!==undefined && proof.operation!=='control-plane-read' && (!operation||proof.operation===operation) && elapsed>=0 && elapsed<=300000;
}
export function releaseAttestation(target: ReviewedTarget): void {verified.delete(target);}

/** The only mint for a remote-target capability. Stage A never reaches filesystem/HTTP.
 * An example JSON or caller-supplied evidence cannot mint this process-local proof.
 */
export async function authorizeConfiguredTarget(operation:string,source:string|CliMetadataSource){
  requireStageBAuthorization();
  const policy=reviewedConfiguration(),plan=await reviewPlan();
  if(!policy.target||!policy.planHash||policy.planHash!==plan.planHash||!policy.operations.includes(operation)||!['control-plane-read','connect-admin','inspect-bootstrap','connect-diagnostics','bootstrap','credentials','migrate','fixtures','cleanup-fixtures'].includes(operation)||!source||(typeof source==='string'&&/[\r\n]/.test(source))||process.env.NODE_TLS_REJECT_UNAUTHORIZED==='0')throw new NeonFailure('STAGE_B_NOT_AUTHORIZED');
  const target=Object.freeze({...policy.target});
  const evidence:ControlPlaneEvidence=typeof source==='string' ? await readApiMetadata(target,source) : await readCliMetadata(target,source);
  validateControlPlane(target,evidence);verified.set(target,{time:performance.now(),operation});
  return {target,evidence,policy,plan};
}
