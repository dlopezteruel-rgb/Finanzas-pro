import {runtimeTarget} from '../neon/runtimeTarget';
import type {ReviewedTarget} from '../neon/approval';
import {existsSync,readFileSync} from 'node:fs';
// After interruption, another process cannot reuse an unfinished source window.
// The original process creates this exclusive journal before credential reads.
const unusedAtStartup=!existsSync(new URL('../../ci-artifacts/neon/profile-activation-current.json.journal.jsonl',import.meta.url));
function supervisorAlive(){try{
 const claim=JSON.parse(readFileSync(new URL('../../../neon-readonly-review/profile-activation-window.lock',import.meta.url),'utf8'));
 if(claim.operatorPid!==process.ppid||!claim.operatorStartedUtc)return false;process.kill(process.ppid,0);return true;
}catch{return false;}}
export interface ActivationApproval {
 operation:'activate-profile'|'reconcile-profile';target:ReviewedTarget;expiresAtMs:number;
 activationHash:string;recoveryHash:string;implementationHash:string;identityFingerprint:string;sessionReference:string;
 readHashes:string[];closedApprovalHash:string;schemaHash:string;transportHash:string;
}
/** A reviewed, expiring operator source window is required. No environment flag,
 * HTTP input, or example JSON opens this gate. The general stage-B gate stays closed. */
export function reviewedProfileActivation():ActivationApproval|null{return null;}
export function requireProfileActivationApproval(){
 const p=reviewedProfileActivation();
 if(!supervisorAlive()||!p||(!unusedAtStartup&&p.operation!=='reconcile-profile')||!['activate-profile','reconcile-profile'].includes(p.operation)||JSON.stringify(p.target)!==JSON.stringify(runtimeTarget)||!Number.isSafeInteger(p.expiresAtMs)||p.expiresAtMs<=Date.now()||p.expiresAtMs>Date.now()+900000||!Array.isArray(p.readHashes)||p.readHashes.length!==4||![p.activationHash,p.recoveryHash,p.implementationHash,p.identityFingerprint,p.closedApprovalHash,p.schemaHash,p.transportHash,...p.readHashes].every(h=>/^[a-f0-9]{64}$/.test(h))||!p.sessionReference)throw Error('PROFILE_ACTIVATION_NOT_AUTHORIZED');
 return p;
}
