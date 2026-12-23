// One tiny query function over Postgres. Production uses DATABASE_URL; local
// development and tests use PGlite, which is real Postgres running in-process.
import { mkdirSync } from 'node:fs';
import { config } from './config.js';

// The lock stops two cold starts from creating the tables at the same moment.
const SCHEMA = `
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
`;

let ready;

async function connect() {
  if (config.databaseUrl) {
    const { default: pg } = await import('pg');
    const local = /localhost|127\.0\.0\.1/.test(config.databaseUrl);
    const pool = new pg.Pool({
      connectionString: config.databaseUrl.replace(/[?&]sslmode=[^&]+/, ''),
      max: config.databasePool,
      ssl: local ? false : { rejectUnauthorized: config.databaseSslVerify },
    });
    await pool.query(SCHEMA);
    return (sql, params) => pool.query(sql, params).then((r) => r.rows);
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const memory = config.localDbPath === 'memory';
  if (!memory) mkdirSync(config.localDbPath, { recursive: true });
  const lite = memory ? new PGlite() : new PGlite(config.localDbPath);
  await lite.exec(SCHEMA);
  return (sql, params) => lite.query(sql, params).then((r) => r.rows);
}

export async function query(sql, params = []) {
  ready ??= connect().catch((error) => {
    ready = undefined; // let the next request try again
    throw error;
  });
  return (await ready)(sql, params);
}

export const one = async (sql, params) => (await query(sql, params))[0];

export async function getKv(key) {
  return (await one('select value from kv where key = $1', [key]))?.value;
}
export async function setKv(key, value) {
  await query(
    'insert into kv (key, value) values ($1, $2::jsonb) on conflict (key) do update set value = excluded.value',
    [key, JSON.stringify(value)],
  );
}

export async function addEvent({ tenant, awb, conversationId = null, type, actor, detail = {} }) {
  await query(
    'insert into events (tenant, awb, conversation_id, type, actor, detail) values ($1,$2,$3,$4,$5,$6::jsonb)',
    [tenant, awb, conversationId, type, actor, JSON.stringify(detail)],
  );
}
