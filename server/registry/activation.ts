import {randomUUID,createHash} from 'node:crypto';
import {bindRegistrySql} from './libpq';
import {financialChecksum} from './migration';

export const developmentIssuer='https://dev-irvclpwjfkwujlel.us.auth0.com/';
export interface VerifiedDevelopmentIdentity {issuer:string;subject:string;emailVerified:boolean;expiresAtMs:number}
/** Operator-only preparation, deliberately absent from every HTTP route.
 * Identity must come from the verified server session. This function does not
 * connect, attest a target, grant access, or import a financial document. */
export function prepareProfileActivation(identity:VerifiedDevelopmentIdentity){
 if(identity.issuer!==developmentIssuer||identity.emailVerified!==true||!/^auth0\|[a-zA-Z0-9_-]{1,128}$/.test(identity.subject)||!Number.isSafeInteger(identity.expiresAtMs)||identity.expiresAtMs<=Date.now())throw Error('VERIFIED_DEVELOPMENT_IDENTITY_REQUIRED');
 const userId=randomUUID(),profileId=randomUUID(),operationId=randomUUID();
 const context=`BEGIN ISOLATION LEVEL SERIALIZABLE;
SET LOCAL lock_timeout='5s';SET LOCAL statement_timeout='10s';
SELECT pg_advisory_xact_lock(78234199421);
DO $context$ BEGIN
 IF current_user<>'finanzas_migrator' OR session_user<>'finanzas_migrator' OR current_database()<>'neondb' THEN RAISE EXCEPTION 'ACTIVATION_CONTEXT_REFUSED';END IF;
 IF NOT EXISTS(SELECT 1 FROM finanzas.schema_migrations WHERE version='002_financial_document.sql' AND sha256='${financialChecksum}') THEN RAISE EXCEPTION 'ACTIVATION_SCHEMA_REFUSED';END IF;
END $context$;
`;
 const identityCheck=bindRegistrySql("EXISTS(SELECT 1 FROM finanzas.external_identity WHERE issuer=$1 AND subject=$2 AND user_id=$3)",[identity.issuer,identity.subject,userId]);
 const sql=context+bindRegistrySql(`DO $activate$ BEGIN
 IF clock_timestamp()>=to_timestamp($6::double precision/1000.0) THEN RAISE EXCEPTION 'ACTIVATION_IDENTITY_EXPIRED' USING ERRCODE='PFA01';END IF;
 IF NOT EXISTS(SELECT 1 FROM finanzas.external_identity WHERE issuer=$1 AND subject=$2) THEN
  INSERT INTO finanzas.app_user(id) VALUES($3);
  INSERT INTO finanzas.external_identity(issuer,subject,user_id) VALUES($1,$2,$3);
  INSERT INTO finanzas.profile(id,label) VALUES($4,'Perfil de desarrollo');
  INSERT INTO finanzas.profile_owner(profile_id,user_id) VALUES($4,$3);
  INSERT INTO finanzas.authorization_event(operation_id,actor_id,profile_id,action,outcome) VALUES($5,$3,$4,'write','confirmed');
 END IF;
 IF NOT (${identityCheck}) OR NOT EXISTS(SELECT 1 FROM finanzas.app_user WHERE id=$3 AND status='active') OR NOT EXISTS(SELECT 1 FROM finanzas.profile p JOIN finanzas.profile_owner o ON o.profile_id=p.id WHERE p.id=$4 AND p.status='active' AND o.user_id=$3) THEN RAISE EXCEPTION 'ACTIVATION_IDENTITY_CONFLICT' USING ERRCODE='PFA02';END IF;
END $activate$;
COMMIT;`,[identity.issuer,identity.subject,userId,profileId,operationId,identity.expiresAtMs]);
 const recovery=context+bindRegistrySql(`DO $recover$ BEGIN
 IF NOT (${identityCheck}) OR NOT EXISTS(SELECT 1 FROM finanzas.profile_owner WHERE profile_id=$1 AND user_id=$2) THEN RAISE EXCEPTION 'ACTIVATION_IDENTITY_CONFLICT' USING ERRCODE='PFA02';END IF;
 IF (SELECT count(*) FROM finanzas.profile_owner WHERE user_id=$2)<>1 OR (SELECT count(*) FROM finanzas.external_identity WHERE user_id=$2)<>1 THEN RAISE EXCEPTION 'ACTIVATION_RECOVERY_SCOPE_CHANGED' USING ERRCODE='PFA03';END IF;
 UPDATE finanzas.app_user SET status='disabled',authorization_epoch=authorization_epoch+1,revision=revision+1 WHERE id=$2 AND status='active';
 UPDATE finanzas.profile SET status='blocked',revision=revision+1 WHERE id=$1 AND status='active';
END $recover$;
COMMIT;`,[profileId,userId]);
 return {userId,profileId,operationId,sql,recovery,sha256:createHash('sha256').update(sql).digest('hex'),recoverySha256:createHash('sha256').update(recovery).digest('hex')};
}
