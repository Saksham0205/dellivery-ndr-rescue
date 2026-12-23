// The lock stops two cold starts from creating the tables at the same moment.
export const SCHEMA = `
select pg_advisory_xact_lock(74210);
create table if not exists tenants (
  id text primary key, key_enc text not null, created_at timestamptz not null default now()
);
create table if not exists ndrs (
  tenant text not null, awb text not null, ndr_id text not null, brand text, reason_code text,
  status text not null default 'open', attempted_at timestamptz, data jsonb not null,
  created_at timestamptz not null default now(), primary key (tenant, awb)
);
create index if not exists ndrs_queue on ndrs (tenant, status, attempted_at desc);
create table if not exists conversations (
  id text primary key, token text not null unique, tenant text not null, awb text not null,
  source text not null, lang text not null, status text not null, mode text not null default 'agent',
  outcome text, state jsonb not null default '{}', llm_usd double precision not null default 0,
  messages_sent int not null default 0,
  created_at timestamptz not null default now(), first_contact_at timestamptz,
  last_agent_at timestamptz, last_customer_at timestamptz, reminded_at timestamptz,
  resolved_at timestamptz, updated_at timestamptz not null default now(), locked_until bigint not null default 0
);
create unique index if not exists one_live_conversation on conversations (tenant, awb)
  where status in ('active', 'needs_human');
create index if not exists conversations_recent on conversations (tenant, updated_at desc);
create table if not exists events (
  id bigserial primary key, tenant text not null, awb text not null, conversation_id text,
  at timestamptz not null default now(), type text not null, actor text not null, detail jsonb not null default '{}'
);
create index if not exists events_by_awb on events (tenant, awb, id);
create table if not exists writes (
  id text primary key, seq bigserial, tenant text not null, awb text not null, conversation_id text not null,
  action text not null, body jsonb not null, idempotency_key text not null unique,
  status text not null default 'pending', attempts int not null default 0, error text,
  created_at timestamptz not null default now(), done_at timestamptz
);
create index if not exists writes_by_awb on writes (tenant, awb, seq);
create table if not exists rate_limits (
  key_hash text primary key, calls bigint[] not null default '{}', blocked_until bigint not null default 0
);
create table if not exists opt_outs (id text primary key, at timestamptz not null default now());
create table if not exists kv (key text primary key, value jsonb not null);
create table if not exists sign_in_failures (address text primary key, times bigint[] not null);
alter table ndrs add column if not exists erased_at timestamptz;
-- Supabase also serves tables over a public web API. With no policies, that API sees nothing;
-- this server owns the tables, so it is not affected.
alter table tenants enable row level security;
alter table ndrs enable row level security;
alter table conversations enable row level security;
alter table events enable row level security;
alter table writes enable row level security;
alter table rate_limits enable row level security;
alter table opt_outs enable row level security;
alter table kv enable row level security;
alter table sign_in_failures enable row level security;
`;
