import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createCredentialVault} from './line-webhook.mjs';
import {createExternalIntegrations} from './external-integrations.mjs';
import {createFlexFeedback} from './flex-feedback.mjs';

test('additive migration preserves a pre-existing queued text job and unrelated data',async()=>{
 const db=new PGlite();
 try {
  await db.exec(`create role anon;create role authenticated;create role linebot_runtime;create role linebot_reviewer;create role linebot_admin_auth;create role linebot_enroller;create schema other_platform;create table other_platform.records(v text);insert into other_platform.records values('unchanged');set linebot.isolated_test='yes'`);
  for(const f of ['005_independent_accounts.sql','006_runtime_grants.sql','007_review_retention.sql','011_multiple_bots.sql','012_notifications.sql','013_admin_monitoring.sql','014_line_quota.sql','015_external_integrations.sql','017_platform_services.sql','018_line_setup_details.sql','020_delete_integration.sql','021_event_recipients.sql','022_webhook_number.sql','024_delete_platform.sql']) await db.exec(await readFile(new URL('./db/'+f,import.meta.url),'utf8'));
  const key=randomBytes(32),account=randomUUID(),bot=randomUUID(),recipient=randomUUID(),user='U'+'a'.repeat(32);
  const recipientVault=createCredentialVault(key,{context:'line-recipient'}),tokenVault=createCredentialVault(key,{context:'channel-access-token'}),messageVault=createCredentialVault(key,{context:'integration-message',maxBytes:8000});
  await db.query(`insert into linebot_private.accounts(id,username,display_name,password_salt,password_hash,status) values($1,'upgrade','Upgrade','salt','hash','active')`,[account]);
  await db.query(`insert into linebot_private.bot_credentials(id,account_id,bot_user_id,bot_name,encrypted_secret,encrypted_access_token,enabled) values($1,$2,$3,'Bot','{}',$4,true)`,[bot,account,'U'+'c'.repeat(32),JSON.stringify(tokenVault.seal(account,'token'))]);
  await db.query(`insert into linebot_private.recipients(id,account_id,bot_id,line_hash,encrypted_line_id,label) values($1,$2,$3,'test',$4,'Test')`,[recipient,account,bot,JSON.stringify(recipientVault.seal(account,user))]);
  await db.exec('set role linebot_runtime');
  const sent=[],options={db,key,messageVault,recipientVault,tokenVault,allow:async()=>true,fetchImpl:async(url,options)=>{sent.push(JSON.parse(options.body));return new Response('{}',{status:200});}};
  const legacy=createExternalIntegrations(options),integration=await legacy.create(account,{name:'舊事件',recipientId:recipient},bot),access=await legacy.authenticate(integration.apiKey);
  const before=await legacy.enqueue(access,'pre-upgrade-event','原本的文字通知');
  assert.equal(before.status,'queued');
  await db.exec('reset role');
  await db.exec(await readFile(new URL('./db/030_flex_feedback.sql',import.meta.url),'utf8'));
  assert.equal((await db.query('select payload_kind from linebot_private.integration_jobs where notification_id=$1',[before.messageId])).rows[0].payload_kind,'text');
  assert.equal((await db.query('select v from other_platform.records')).rows[0].v,'unchanged');
  await db.exec('set role linebot_runtime');
  const upgraded=createExternalIntegrations({...options,feedback:createFlexFeedback({db,key})});
  assert.equal(await upgraded.runNext(),true);
  assert.deepEqual(sent[0].messages,[{type:'text',text:'原本的文字通知'}]);
  assert.equal((await upgraded.status(access,before.messageId)).status,'accepted');
 } finally {await db.close();}
});
