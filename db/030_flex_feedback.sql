-- Apply only after checking the production schema and existing migration state.
begin;
set local lock_timeout='3s';
set local statement_timeout='30s';
-- Enable only after Coolify has replaced the last worker that treats every job as text.
create table linebot_private.flex_release_settings (
 singleton boolean primary key check (singleton),
 accept_new_cards boolean not null default false
);
insert into linebot_private.flex_release_settings(singleton) values(true);
alter table linebot_private.integration_jobs add column payload_kind text not null default 'text' check (payload_kind in ('text','flex'));
create table linebot_private.feedback_credentials (
 integration_id uuid primary key references linebot_private.integrations(id),
 account_id uuid not null,
 key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
 created_at timestamptz not null default now()
);
create table linebot_private.feedback_tokens (
 token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
 account_id uuid not null, bot_id uuid not null, recipient_id uuid not null,
 integration_id uuid not null, integration_revision integer not null,
 notification_id uuid not null, source_reference text not null check (char_length(source_reference) between 1 and 128),
 choice text not null check (choice ~ '^[A-Za-z0-9._:-]{1,40}$'),
 expires_at timestamptz not null,
 created_at timestamptz not null default now()
);
create table linebot_private.feedback_events (
 id uuid primary key default gen_random_uuid(),
 integration_id uuid not null, account_id uuid not null, notification_id uuid not null,
 line_event_id text not null check (char_length(line_event_id) between 1 and 100),
 source_reference text not null, choice text not null,
 occurred_at timestamptz not null, created_at timestamptz not null default now(), acknowledged_at timestamptz,
 unique (account_id, line_event_id)
);
create index feedback_pending_idx on linebot_private.feedback_events(integration_id,created_at,id) where acknowledged_at is null;
revoke all on linebot_private.feedback_credentials,linebot_private.feedback_tokens,linebot_private.feedback_events from public,anon,authenticated,linebot_reviewer,linebot_admin_auth,linebot_enroller;
revoke all on linebot_private.flex_release_settings from public,anon,authenticated,linebot_reviewer,linebot_admin_auth,linebot_enroller,linebot_runtime;
grant select on linebot_private.flex_release_settings to linebot_runtime;
grant select,insert,update,delete on linebot_private.feedback_credentials to linebot_runtime;
grant select,insert on linebot_private.feedback_tokens to linebot_runtime;
grant select,insert,update on linebot_private.feedback_events to linebot_runtime;
commit;
