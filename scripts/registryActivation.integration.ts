import assert from 'node:assert/strict';
import {startLab} from './postgres/lab';
import {fixtureClients} from './neon/localClient';
import {sqlFile,migrationPlan} from '../server/neon/plans';
import {financialMigrationPlan} from '../server/registry/migration';
import {prepareProfileActivation,developmentIssuer} from '../server/registry/activation';
const identity={issuer:developmentIssuer,subject:'auth0|FICTIONAL_ACTIVATION',emailVerified:true,expiresAtMs:Date.now()+60000};
for(const patch of [{issuer:'https://other.invalid/'},{emailVerified:false},{expiresAtMs:0},{subject:"auth0|';DROP"}])assert.throws(()=>prepareProfileActivation({...identity,...patch}));
const plan=prepareProfileActivation(identity),other=prepareProfileActivation(identity),lab=await startLab();
try{
 const {query}=await fixtureClients(lab),admin=query('admin');await admin(await sqlFile('bootstrap'));
 await admin(`ALTER ROLE finanzas_migrator LOGIN PASSWORD '${lab.config.connections.migrator.password}';ALTER ROLE finanzas_runtime LOGIN PASSWORD '${lab.config.connections.runtime.password}';`);
 const migrator=query('migrator');await migrator(await migrationPlan());await migrator(await financialMigrationPlan());
 await migrator(plan.sql);await migrator(plan.sql);await assert.rejects(migrator(other.sql));
 assert.equal((await migrator('SELECT count(*) FROM finanzas.app_user;')).trim(),'1');assert.equal((await migrator('SELECT count(*) FROM finanzas.financial_document;')).trim(),'0');
 await migrator(plan.recovery);await migrator(plan.recovery);
 assert.equal((await migrator(`SELECT status='disabled' AND authorization_epoch=1 FROM finanzas.app_user WHERE id='${plan.userId}';`)).trim(),'t');
 assert.equal((await migrator(`SELECT status='blocked' AND revision=1 FROM finanzas.profile WHERE id='${plan.profileId}';`)).trim(),'t');
 await assert.rejects(migrator(plan.sql));
 console.log(JSON.stringify({passed:true,checks:['verified issuer email and freshness required','idempotent explicit activation','conflicting identity never relinked','no financial import','recovery disables access and revokes sessions','recovery idempotent','disabled activation not silently revived'],remoteOperations:0}));
}finally{await lab.stop();}
