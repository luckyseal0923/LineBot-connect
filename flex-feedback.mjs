import { createHash, createHmac, randomBytes } from 'node:crypto';
import { recipientHash } from './notifications.mjs';
import { sendLineReply } from './line-client.mjs';
const tokenPattern=/^lbc1:([A-Za-z0-9_-]{43})$/;
const choicePattern=/^[A-Za-z0-9._:-]{1,40}$/;
const digest=s=>createHash('sha256').update(s).digest('hex');
export function validateFeedback(feedback) {
  return feedback && typeof feedback==='object' && !Array.isArray(feedback)
    && Object.keys(feedback).every(k=>['reference','choices'].includes(k))
    && typeof feedback.reference==='string' && /^[A-Za-z0-9._:-]{1,128}$/.test(feedback.reference)
    && Array.isArray(feedback.choices) && feedback.choices.length>=1 && feedback.choices.length<=2
    && feedback.choices.every(c=>c && typeof c==='object' && !Array.isArray(c)
      && Object.keys(c).every(k=>['id','label'].includes(k)) && typeof c.id==='string' && choicePattern.test(c.id)
      && typeof c.label==='string' && c.label.trim().length>0 && c.label.length<=20)
    && new Set(feedback.choices.map(c=>c.id)).size===feedback.choices.length;
}
export function createFlexFeedback({db,key,tokenVault,fetchImpl=fetch}) {
  if(!db?.query || !Buffer.isBuffer(key) || key.length!==32) throw Error('Missing feedback dependencies');
  async function issue(accountId,integrationId, suppliedCredential) {
    const credential=suppliedCredential ?? 'fbk_'+randomBytes(32).toString('base64url');
    if(!/^fbk_[A-Za-z0-9_-]{43}$/.test(credential)) throw Error('Invalid feedback credential');
    const {rowCount}=await db.query(`insert into linebot_private.feedback_credentials(integration_id,account_id,key_hash)
      select i.id,i.account_id,$3 from linebot_private.integrations i join linebot_private.accounts a on a.id=i.account_id
      where i.id=$1 and i.account_id=$2 and i.enabled and i.deleted_at is null and i.key_hash is not null and a.status='active'
      on conflict(integration_id) do update set key_hash=excluded.key_hash,created_at=now() where linebot_private.feedback_credentials.account_id=excluded.account_id`,[integrationId,accountId,digest(credential)]);
    return rowCount ? {credential} : {error:'unavailable'};
  }
  async function revoke(accountId,integrationId) {
    const {rowCount}=await db.query('delete from linebot_private.feedback_credentials where integration_id=$1 and account_id=$2',[integrationId,accountId]);
    return rowCount ? {revoked:true} : {error:'unavailable'};
  }
  async function authenticate(credential) {
    if(!/^fbk_[A-Za-z0-9_-]{43}$/.test(credential||'')) return null;
    const hash=digest(credential);
    const {rows}=await db.query(`select i.id,i.account_id as "accountId",i.enabled,a.status,f.key_hash as "feedbackHash"
      from linebot_private.feedback_credentials f join linebot_private.integrations i on i.id=f.integration_id and i.account_id=f.account_id
      join linebot_private.accounts a on a.id=i.account_id where f.key_hash=$1 and i.deleted_at is null`,[hash]);
    return rows[0]||null;
  }
  async function prepare(job,feedback) {
    if(!validateFeedback(feedback)) throw Error('Invalid feedback');
    const out=[];
    for(const choice of feedback.choices) {
      const opaque=createHmac('sha256',key).update(`flex-feedback:v1:${job.notification_id}:${choice.id}`).digest('base64url');
      const data='lbc1:'+opaque;
      await db.query(`insert into linebot_private.feedback_tokens(token_hash,account_id,bot_id,recipient_id,integration_id,integration_revision,notification_id,source_reference,choice,expires_at)
       values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::timestamptz+interval '30 days') on conflict(token_hash) do nothing`,
       [digest(data),job.account_id,job.bot_id,job.recipient_id,job.integration_id,job.integration_revision,job.notification_id,feedback.reference,choice.id,job.created_at]);
      out.push({label:choice.label,data});
    }
    return out;
  }
  async function receive(accountId,botId,events) {
    let replyFailed=false;
    for(const e of events) {
      if(e?.type!=='postback' || !tokenPattern.test(e.postback?.data||'')) continue;
      const lineId=e.source?.userId;
      if(e.source?.type!=='user' || !/^U[0-9a-f]{32}$/.test(lineId||'') || typeof e.webhookEventId!=='string' || !/^[A-Za-z0-9_-]{1,100}$/.test(e.webhookEventId) || !Number.isSafeInteger(e.timestamp) || e.timestamp<0) continue;
      const {rows}=await db.query(`with permitted as (
       select t.account_id,t.integration_id,t.notification_id,t.source_reference,t.choice,b.encrypted_access_token
       from linebot_private.feedback_tokens t
       join linebot_private.recipients r on r.id=t.recipient_id and r.account_id=t.account_id and r.bot_id=t.bot_id
       join linebot_private.bot_credentials b on b.id=t.bot_id and b.account_id=t.account_id
       join linebot_private.integrations i on i.id=t.integration_id and i.account_id=t.account_id
       left join linebot_private.platform_services p on p.id=i.platform_id and p.account_id=i.account_id
       left join linebot_private.recipients original on original.id=i.recipient_id and original.account_id=i.account_id
       join linebot_private.accounts a on a.id=t.account_id
       where t.token_hash=$1 and t.account_id=$2 and t.bot_id=$3 and t.expires_at>now()
       and r.line_hash=$6 and r.active and b.enabled and i.enabled and i.key_hash is not null
       and r.id=any(array_remove(array_prepend(i.recipient_id,i.extra_recipient_ids),null))
       and t.bot_id=case when i.platform_id is null then original.bot_id else p.bot_id end
       and i.revision=t.integration_revision and i.deleted_at is null and a.status='active'
      ), saved as (
       insert into linebot_private.feedback_events(account_id,integration_id,notification_id,line_event_id,source_reference,choice,occurred_at)
       select account_id,integration_id,notification_id,$4,source_reference,choice,to_timestamp($5::double precision/1000) from permitted
       on conflict(account_id,line_event_id) do nothing returning id
      ) select p.encrypted_access_token from permitted p where exists(select 1 from saved)
       or ($7::boolean and exists(select 1 from linebot_private.feedback_events f where f.account_id=p.account_id
          and f.line_event_id=$4 and f.integration_id=p.integration_id and f.notification_id=p.notification_id and f.choice=p.choice))`,
       [digest(e.postback.data),accountId,botId,e.webhookEventId,e.timestamp,recipientHash(key,botId,lineId),e.deliveryContext?.isRedelivery===true]);
      if (rows.length && tokenVault && typeof e.replyToken==='string' && e.replyToken.length>0 && e.mode!=='standby') {
        try {
          await sendLineReply({accessToken:tokenVault.open(accountId,rows[0].encrypted_access_token),
            replyToken:e.replyToken,message:{type:'text',text:'已收到並記錄你的回報，謝謝！'},fetchImpl});
        } catch { replyFailed=true; }
      }
    }
    if (replyFailed) throw Error('LINE feedback reply unavailable');
  }
  async function list(access) {
    const {rows}=await db.query(`select e.id,e.source_reference as reference,e.choice,e.occurred_at as "occurredAt",e.created_at as "createdAt",e.notification_id as "messageId"
      from linebot_private.feedback_events e join linebot_private.integrations i on i.id=e.integration_id and i.account_id=e.account_id
      join linebot_private.feedback_credentials f on f.integration_id=e.integration_id and f.account_id=e.account_id
      join linebot_private.accounts a on a.id=e.account_id
      where e.integration_id=$1 and e.account_id=$2 and f.key_hash=$3 and i.enabled and i.key_hash is not null and i.deleted_at is null and a.status='active' and e.acknowledged_at is null
      order by e.created_at,e.id limit 100`,[access.id,access.accountId,access.feedbackHash]);
    return rows;
  }
  async function acknowledge(access,id) {
    const {rowCount}=await db.query(`update linebot_private.feedback_events e set acknowledged_at=coalesce(e.acknowledged_at,now())
      from linebot_private.integrations i,linebot_private.accounts a,linebot_private.feedback_credentials f
      where e.id=$4 and e.integration_id=$1 and e.account_id=$2 and i.id=e.integration_id and i.account_id=e.account_id
      and f.integration_id=e.integration_id and f.account_id=e.account_id and f.key_hash=$3 and i.key_hash is not null and i.enabled and i.deleted_at is null and a.id=e.account_id and a.status='active'`,[access.id,access.accountId,access.feedbackHash,id]);
    return rowCount===1;
  }
  return {issue,revoke,authenticate,prepare,receive,list,acknowledge};
}
