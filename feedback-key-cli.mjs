// Privileged operator tool: never print the generated credential or database URL.
import pg from 'pg';
import {randomBytes} from 'node:crypto';
import {open,stat} from 'node:fs/promises';
import {dirname,isAbsolute} from 'node:path';
import {createVerifiedDatabaseConfig,requireEncryptedDatabaseConnection} from './db-tls-config.mjs';
import {checkDatabaseRole} from './db-role-preflight.mjs';
import {createFlexFeedback} from './flex-feedback.mjs';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const [action,accountId,integrationId,output]=process.argv.slice(2);
if(!['issue','revoke'].includes(action) || !uuid.test(accountId||'') || !uuid.test(integrationId||'') ||
   (action==='issue' && (!output || !isAbsolute(output))) || (action==='revoke' && output)) throw Error('Usage: issue ACCOUNT_ID INTEGRATION_ID /absolute/private/path OR revoke ACCOUNT_ID INTEGRATION_ID');
if(process.platform==='win32') throw Error('Run this tool on the Linux service host with a private directory.');
const {LINEBOT_DATABASE_URL,LINEBOT_DB_CA_CERT_BASE64,LINEBOT_ENCRYPTION_KEY}=process.env;
if(!LINEBOT_DATABASE_URL || !/^[A-Za-z0-9+/]{43}=$/.test(LINEBOT_ENCRYPTION_KEY||'')) throw Error('LineBOT configuration is incomplete');
const db=new pg.Pool(createVerifiedDatabaseConfig(LINEBOT_DATABASE_URL,LINEBOT_DB_CA_CERT_BASE64,{max:1,connectionTimeoutMillis:5000,statement_timeout:5000,application_name:'linebot_feedback_admin'}));
try {
 await requireEncryptedDatabaseConnection(db);
 if(!(await checkDatabaseRole(db,'linebot_runtime')).safe) throw Error('Database role failed isolation checks');
 const feedback=createFlexFeedback({db,key:Buffer.from(LINEBOT_ENCRYPTION_KEY,'base64')});
 if(action==='issue') {
  const parent=await stat(dirname(output));
  if(!parent.isDirectory() || (parent.mode & 0o077)!==0 || parent.uid!==process.getuid()) throw Error('Output parent must be owned by the current user and private (0700).');
  const token='fbk_'+randomBytes(32).toString('base64url');
  const file=await open(output,'wx',0o600);
  try {await file.writeFile(token+'\n','utf8');await file.sync();} finally {await file.close();}
  const result=await feedback.issue(accountId,integrationId,token);
  if(result.error) throw Error('Credential was not activated; remove the newly written private file after checking it.');
  console.log('Feedback credential activated and saved to the requested private file.');
 } else {
  const result=await feedback.revoke(accountId,integrationId);
  if(result.error) throw Error('No matching feedback credential found.');
  console.log('Feedback credential revoked; the send-only webhook is unchanged.');
 }
} catch {
 console.error('Feedback credential operation failed or is uncertain. Check the private output file and integration state; no secret was printed.');
 process.exitCode=1;
} finally {await db.end();}
