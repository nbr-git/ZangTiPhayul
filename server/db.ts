import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { buildSeed } from '../src/data/seed.ts';
import { hashPassword, isPasswordHash } from '../src/data/password.ts';
import type { DB, User } from '../src/data/types.ts';

export const COLLS = ['users', 'posts', 'stays', 'taxis', 'rides', 'guides', 'activities', 'events', 'goods', 'orders', 'messages', 'places'] as const;
export type Coll = (typeof COLLS)[number];
/** Collections the app lists newest first (it prepends new items); the rest are appended. */
export const NEWEST_FIRST = new Set<Coll>(['posts', 'stays', 'taxis', 'rides', 'guides', 'activities', 'events', 'goods', 'orders']);
export const DATA_VERSION = 4;

export type Rec = { id: string } & Record<string, unknown>;

const file = process.env.ZANGTI_DB ?? 'data/zangti.db';
if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
export const sql = new DatabaseSync(file);
sql.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS records (coll TEXT NOT NULL, id TEXT NOT NULL, seq INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (coll, id));
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS uploads (id TEXT PRIMARY KEY, mime TEXT NOT NULL, bytes BLOB NOT NULL, owner TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, user_id TEXT NOT NULL, sub TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS payments (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, data TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, at INTEGER NOT NULL);
`);

export const meta = {
  get: (k: string) => (sql.prepare('SELECT value FROM meta WHERE key = ?').get(k) as { value: string } | undefined)?.value,
  set: (k: string, v: string | number) => { sql.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, String(v)); },
};

export const rev = () => Number(meta.get('rev') ?? 0);
export function bumpRev() { const r = rev() + 1; meta.set('rev', r); return r; }
function nextSeq() { const s = Number(meta.get('seq') ?? 0) + 1; meta.set('seq', s); return s; }

export function getRec<T = Rec>(coll: Coll, id: string): T | undefined {
  const row = sql.prepare('SELECT data FROM records WHERE coll = ? AND id = ?').get(coll, id) as { data: string } | undefined;
  return row ? (JSON.parse(row.data) as T) : undefined;
}
export function putRec(coll: Coll, rec: Rec) {
  const upd = sql.prepare('UPDATE records SET data = ? WHERE coll = ? AND id = ?').run(JSON.stringify(rec), coll, rec.id);
  if (!upd.changes) sql.prepare('INSERT INTO records (coll, id, seq, data) VALUES (?, ?, ?, ?)').run(coll, rec.id, nextSeq(), JSON.stringify(rec));
}
export function delRec(coll: Coll, id: string) { sql.prepare('DELETE FROM records WHERE coll = ? AND id = ?').run(coll, id); }
export function allOf<T = Rec>(coll: Coll): T[] {
  const order = NEWEST_FIRST.has(coll) ? 'DESC' : 'ASC';
  return (sql.prepare(`SELECT data FROM records WHERE coll = ? ORDER BY seq ${order}`).all(coll) as { data: string }[]).map(r => JSON.parse(r.data) as T);
}
export function findUser(pred: (u: User) => boolean) { return allOf<User>('users').find(pred); }

export function tx<T>(fn: () => T): T {
  sql.exec('BEGIN IMMEDIATE');
  try { const out = fn(); sql.exec('COMMIT'); return out; } catch (e) { sql.exec('ROLLBACK'); throw e; }
}

/** Replace everything with the seed data (first start, and the admin's "Reset demo data"). */
export function seed() {
  const s = buildSeed() as unknown as Record<Coll, Rec[]>;
  tx(() => {
    sql.exec('DELETE FROM records; DELETE FROM sessions; DELETE FROM payments; DELETE FROM uploads; DELETE FROM push_subs;');
    for (const c of COLLS) {
      const list = NEWEST_FIRST.has(c) ? [...s[c]].reverse() : s[c];
      for (const r of list) putRec(c, r);
    }
    meta.set('version', DATA_VERSION);
    bumpRev();
  });
}

/** Any account without a proper hash (e.g. imported plain-text data) gets one; the plain field is dropped. */
export async function ensureHashes() {
  for (const u of allOf<User & { password?: string }>('users')) {
    if (isPasswordHash(u.passwordHash) && !('password' in u)) continue;
    const next = { ...u, passwordHash: isPasswordHash(u.passwordHash) ? u.passwordHash : u.password ? await hashPassword(u.password) : '' };
    delete next.password;
    putRec('users', next as unknown as Rec);
  }
}

export function snapshot(filter: (coll: Coll, r: Rec) => Rec | null): DB {
  const out: Record<string, unknown> = { version: DATA_VERSION };
  for (const c of COLLS) out[c] = allOf(c).map(r => filter(c, r)).filter(Boolean);
  return out as unknown as DB;
}

export const isEmpty = () => !(sql.prepare('SELECT 1 FROM records LIMIT 1').get());
