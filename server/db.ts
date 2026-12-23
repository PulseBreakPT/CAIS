// PostgreSQL quando há DATABASE_URL (Render, Supabase, Neon…); sem ela, uma base local na pasta `data`.
import pg from 'pg';

export type Row = Record<string,unknown>;
export interface Db { query<T = Row>(sql: string, values?: unknown[]): Promise<T[]>; tx<T>(run: (q: Db['query']) => Promise<T>): Promise<T>; close(): Promise<void> }
const SCHEMA = [
  `create table if not exists orgs(id text primary key, name text not null, created_at timestamptz not null default now())`,
  `create table if not exists users(id text primary key, org_id text not null references orgs(id) on delete cascade, name text not null, email text not null unique, password text not null, role text not null)`,
  `create table if not exists sessions(token text primary key, user_id text not null references users(id) on delete cascade, expires_at timestamptz not null)`,
  `create table if not exists invites(code text primary key, org_id text not null references orgs(id) on delete cascade, expires_at timestamptz not null)`,
  `create table if not exists api_keys(id text primary key, org_id text not null references orgs(id) on delete cascade, name text not null, hint text not null, hash text not null unique, used_at timestamptz)`,
  `create sequence if not exists record_seq`,
  `create table if not exists records(org_id text not null references orgs(id) on delete cascade, kind text not null, id text not null, data jsonb, version integer not null, seq bigint not null, primary key(org_id,kind,id))`,
  `create index if not exists records_seq on records(org_id,seq)`,
  `create table if not exists photos(org_id text not null references orgs(id) on delete cascade, id text not null, load_id text not null, url text not null, created_at timestamptz not null default now(), primary key(org_id,id))`,
  `alter table users add column if not exists driver_id text`,
  `alter table invites add column if not exists role text not null default 'member'`,
  `alter table invites add column if not exists driver_id text`,
  `create table if not exists roads(key text primary key, km double precision, min double precision, at timestamptz not null default now())`,
  `create table if not exists links(org_id text primary key references orgs(id) on delete cascade, url text not null, secret text not null, error text not null default '', last_at timestamptz)`,
  `create table if not exists outbox(org_id text not null references orgs(id) on delete cascade, id text not null, payload jsonb not null, state text not null default 'wait', tries integer not null default 0, reason text not null default '', at timestamptz not null default now(), next_at timestamptz not null default now(), primary key(org_id,id))`,
  `create index if not exists outbox_wait on outbox(next_at) where state='wait'`,
  `create table if not exists meta(key text primary key, value text not null)`,
  `create table if not exists positions(org_id text not null references orgs(id) on delete cascade, load_id text not null, lat double precision not null, lon double precision not null, acc double precision, at timestamptz not null default now(), primary key(org_id,load_id))`,
  `create table if not exists pushes(endpoint text primary key, org_id text not null references orgs(id) on delete cascade, user_id text not null references users(id) on delete cascade, p256dh text not null, auth text not null, at timestamptz not null default now())`,
  `create table if not exists alerts(org_id text not null references orgs(id) on delete cascade, id text not null, user_id text not null references users(id) on delete cascade, title text not null, body text not null, url text not null, send_at timestamptz not null default now(), sent_at timestamptz, primary key(org_id,id,user_id))`,
  `create table if not exists backups(org_id text not null references orgs(id) on delete cascade, id text not null, why text not null, at timestamptz not null default now(), counts jsonb not null, sum text not null, data text not null, primary key(org_id,id))`,
  `alter table links add column if not exists expires_at timestamptz`,
  `alter table links add column if not exists runs_sum text`,
  `alter table links add column if not exists runs_at timestamptz`,
  `alter table links add column if not exists checked_at timestamptz`
];
// Ligação cifrada e verificada, salvo em redes internas (nome sem domínio) ou quando se pede o contrário.
const secure = (url: string) => {
  const host = new URL(url).hostname, mode = process.env.DATABASE_SSL;
  if (mode === 'off' || !mode && (!host.includes('.') || host === '127.0.0.1')) return undefined;
  return {rejectUnauthorized:mode !== 'no-verify',ca:process.env.DATABASE_CA};
};
export async function openDb(url = process.env.DATABASE_URL, folder = process.env.DATA_DIR ?? './data'): Promise<Db> {
  let db: Db;
  if (url) {
    const pool = new pg.Pool({connectionString:url,max:8,ssl:secure(url)});
    db = {
      query:async (sql,values) => (await pool.query(sql,values)).rows as never,
      tx:async run => { const c = await pool.connect(); try { await c.query('begin'); const out = await run(async (sql,values) => (await c.query(sql,values)).rows as never); await c.query('commit'); return out; } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); } },
      close:() => pool.end()
    };
  } else {
    const {PGlite} = await import('@electric-sql/pglite'), lite = await PGlite.create(folder === 'memory' ? undefined : folder);
    db = {query:async (sql,values) => (await lite.query(sql,values)).rows as never,tx:run => lite.transaction(t => run(async (sql,values) => (await t.query(sql,values)).rows as never)) as never,close:() => lite.close()};
  }
  for (const sql of SCHEMA) await db.query(sql);
  return db;
}
