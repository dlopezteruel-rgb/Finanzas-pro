import {spawn,execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {isAbsolute} from 'node:path';
import {strictEnvironment,psqlArguments,clientFailure,type LibpqConnection} from '../neon/libpq';
import type {RegistryConnection,RegistryPool,RegistryQueryResult} from './transport';

/** Values never enter psql's command language. Every string byte is an octal
 * escape inside a PostgreSQL escape literal; SQL templates are server-owned. */
export function bindRegistrySql(sql:string,values:unknown[]=[]):string {
 const literals=values.map(value=>{
  if(value===null)return 'NULL';
  if(Buffer.isBuffer(value))return `decode('${value.toString('hex')}','hex')`;
  if(typeof value==='number'){if(!Number.isSafeInteger(value))throw Error('INVALID_PARAMETER');return String(value);}
  if(typeof value==='boolean')return value?'true':'false';
  const text=typeof value==='string'?value:JSON.stringify(value);
  if(typeof text!=='string'||text.includes('\0')||Buffer.byteLength(text)>11*1024*1024)throw Error('INVALID_PARAMETER');
  const bytes=Buffer.from(text),chunks:string[]=[],escapes=Array.from({length:256},(_,b)=>'\\'+b.toString(8).padStart(3,'0'));
  for(let offset=0;offset<bytes.length;offset+=4096)chunks.push(Array.from(bytes.subarray(offset,offset+4096),b=>escapes[b]).join(''));
  return "E'"+chunks.join('')+"'";
 });
 // Only our fixed SQL templates use $n; no dynamic identifiers or client SQL.
 return sql.replace(/\$(\d+)/g,(_match,n)=>{const index=Number(n)-1;if(index<0||index>=literals.length)throw Error('INVALID_PARAMETER');return literals[index];});
}

/** One libpq process per transaction, max four simultaneous transactions.
 * No session is reused across identities. Only branded local/reviewed connections
 * accepted by strictEnvironment can reach spawn; stage B remains closed. */
export function strictRegistryPool(connection:LibpqConnection,caFile:string,executable:string,beforeConnect:()=>Promise<void>=async()=>{}):RegistryPool {
 if(!isAbsolute(executable)||connection.user!=='finanzas_runtime')throw Error('RUNTIME_TRANSPORT_REFUSED');
 const inherited=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|SystemRoot|WINDIR|TEMP|TMP|COMSPEC|PATHEXT|LD_LIBRARY_PATH)$/i.test(k)));
 const env=strictEnvironment(connection,caFile,inherited);
 try{
  const version=execFileSync(executable,['--version'],{env:inherited,encoding:'utf8',timeout:5000,maxBuffer:4096,windowsHide:true,stdio:['ignore','pipe','pipe']});
  if(!/^psql \(PostgreSQL\) 18\./.test(version))throw Error();
 }catch{throw Error('PSQL18_REQUIRED');}
 const active=new Set<RegistryConnection>();let closed=false;
 return {
  async connect(){
   await beforeConnect();
   if(closed||active.size>=4)throw Error('RUNTIME_BUSY');
   const child=spawn(executable,psqlArguments,{env,windowsHide:true,stdio:['pipe','pipe','pipe']});
   let released=false,dead=false,diagnostic='',pending:{marker:string;resolve:(r:RegistryQueryResult)=>void;reject:(e:Error)=>void;timer:ReturnType<typeof setTimeout>}|null=null,output='';
   const failure=()=>{const e=clientFailure(diagnostic);return Object.assign(Error('RUNTIME_QUERY_FAILED'),{code:e.sqlState});};
   const fail=()=>{dead=true;child.kill();if(pending){clearTimeout(pending.timer);pending.reject(failure());pending=null;}};
   const lifetime=setTimeout(fail,30000);
   child.on('error',fail);child.on('close',()=>{clearTimeout(lifetime);fail();});
   child.stdin.on('error',fail);
   child.stderr.on('data',chunk=>{if(diagnostic.length<8192)diagnostic+=chunk.toString('utf8');});
   child.stdout.setEncoding('utf8');
   child.stdout.on('data',chunk=>{
    output+=chunk;if(Buffer.byteLength(output)>32*1024*1024){fail();return;}
    if(!pending)return;
    const marker=pending.marker+'\n',normalized=output.replaceAll('\r\n','\n');
    if(!normalized.endsWith(marker))return;
    const payload=normalized.slice(0,-marker.length).trim(),current=pending;pending=null;output='';clearTimeout(current.timer);
    try{
     const rows=payload?JSON.parse(payload):[];
     if(!Array.isArray(rows))throw Error();
     for(const row of rows)if(typeof row.fingerprint==='string'&&/^\\x[0-9a-f]{64}$/.test(row.fingerprint))row.fingerprint=Buffer.from(row.fingerprint.slice(2),'hex');
     current.resolve({rows,rowCount:rows.length});
    }catch{current.reject(Error('RUNTIME_RESULT_INVALID'));fail();}
   });
   const client:RegistryConnection={
    query(sql,values){
     if(dead||released||pending)return Promise.reject(Error('RUNTIME_CONNECTION_UNAVAILABLE'));
     let bound:string;try{bound=bindRegistrySql(sql,values);}catch{return Promise.reject(Error('RUNTIME_PARAMETER_INVALID'));}
     const control=/^(BEGIN ISOLATION LEVEL SERIALIZABLE|COMMIT|ROLLBACK|SET LOCAL statement_timeout='5s'; SET LOCAL lock_timeout='3s')$/.test(bound);
     if(!control&&!/^(SELECT|INSERT|UPDATE)\b/.test(bound))return Promise.reject(Error('RUNTIME_STATEMENT_REFUSED'));
     if(/^(INSERT|UPDATE)\b/.test(sql)&&! /\bRETURNING\b/i.test(sql))bound+=' RETURNING 1 AS affected';
     const statement=control?bound:`WITH registry_result AS (${bound}) SELECT coalesce(json_agg(registry_result),'[]'::json)::text FROM registry_result`;
     const marker='registry_'+randomUUID().replaceAll('-','');
     return new Promise((resolve,reject)=>{
      diagnostic='';pending={marker,resolve,reject,timer:setTimeout(fail,10000)};
      child.stdin.write(statement+';\n\\echo '+marker+'\n');
     });
    },
    release(){if(released)return;released=true;clearTimeout(lifetime);fail();active.delete(client);}
   };
   active.add(client);return client;
  },
  async end(){closed=true;for(const c of [...active])c.release();}
 };
}
