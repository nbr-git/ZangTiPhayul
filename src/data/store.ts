import { useSyncExternalStore } from 'react';
import type { DB, Session, User, View } from './types';

/**
 * Client copy of the shared database. The server (server/index.ts) is the source of truth: the app loads a snapshot,
 * every mutate() is sent as record-level changes, and changes from other browsers arrive over /api/events.
 */
const COLLS = ['users', 'posts', 'stays', 'taxis', 'rides', 'guides', 'activities', 'events', 'goods', 'orders', 'messages', 'places'] as const;
type Coll = (typeof COLLS)[number];
type Rec = { id: string };
type Change = { coll: Coll; id: string; data: Rec | null };
const NEWEST_FIRST = new Set<Coll>(['posts', 'stays', 'taxis', 'rides', 'guides', 'activities', 'events', 'goods', 'orders']);
const VIEW_KEY = 'zangti.view.v2';

const empty = (): DB => ({ version: 0, users: [], posts: [], stays: [], taxis: [], rides: [], guides: [], activities: [], events: [], goods: [], orders: [], messages: [], places: [] });

let db: DB = empty();
let session: Session | null = null;
let rev = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export class ApiError extends Error {
  status: number;
  fields?: Record<string, string>;
  constructor(status: number, msg: string, fields?: Record<string, string>) { super(msg); this.status = status; this.fields = fields; }
}
export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const r = await fetch(path, {
    credentials: 'same-origin', ...rest,
    headers: { ...(json !== undefined ? { 'content-type': 'application/json' } : {}), ...(rest.headers ?? {}) },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  const body = r.headers.get('content-type')?.includes('json') ? await r.json() : null;
  if (!r.ok) throw new ApiError(r.status, body?.error ?? `Request failed (${r.status})`, body?.fields);
  return body as T;
}

const syncErrors = new Set<(msg: string) => void>();
/** Called when the server rejects a change (the local copy is then reloaded from the server). */
export function onSyncError(fn: (msg: string) => void) { syncErrors.add(fn); return () => { syncErrors.delete(fn); }; }
const remote = new Set<(changes: Change[]) => void>();
/** Changes that arrived from other browsers (used for in-app notices). */
export function onRemoteChange(fn: (changes: Change[]) => void) { remote.add(fn); return () => { remote.delete(fn); }; }
const musicListeners = new Set<() => void>();
export function onMusicChange(fn: () => void) { musicListeners.add(fn); return () => { musicListeners.delete(fn); }; }

function storedView(u: User): View {
  try {
    const s = JSON.parse(localStorage.getItem(VIEW_KEY) ?? 'null') as Session | null;
    if (s?.userId === u.id) return s.view;
  } catch { /* ignore */ }
  return u.role;
}

async function loadSnapshot() {
  const snap = await api<{ rev: number; db: DB; me: User | null }>('/api/db');
  db = snap.db; rev = snap.rev;
  session = snap.me ? { userId: snap.me.id, view: storedView(snap.me) } : null;
  emit();
}

let events: EventSource | null = null;
function connect() {
  events?.close();
  events = new EventSource('/api/events');
  events.onmessage = e => {
    const msg = JSON.parse(e.data) as { hello?: boolean; rev: number; changes?: Change[]; reset?: boolean; music?: boolean };
    if (msg.music) musicListeners.forEach(f => f());
    if (msg.reset || (msg.hello && msg.rev !== rev)) { void loadSnapshot(); return; }
    if (!msg.changes?.length) return;
    applyChanges(msg.changes);
    rev = Math.max(rev, msg.rev);
    remote.forEach(f => f(msg.changes!));
  };
}

function applyChanges(changes: Change[]) {
  const next = { ...db } as unknown as Record<Coll, Rec[]>;
  for (const { coll, id, data } of changes) {
    const list = [...next[coll]];
    const i = list.findIndex(r => r.id === id);
    if (!data) { if (i >= 0) list.splice(i, 1); }
    else if (i >= 0) list[i] = data;
    else if (NEWEST_FIRST.has(coll)) list.unshift(data);
    else list.push(data);
    next[coll] = list;
  }
  db = next as unknown as DB;
  emit();
}

/** Loads the shared data and opens the live connection. Resolves once the app can render. */
export async function boot() {
  await loadSnapshot();
  connect();
}

/** After login, signup or logout: orders and messages are per person, so reload and reconnect as the new viewer. */
export async function reloadAs() {
  await loadSnapshot();
  connect();
}

export function useDB(): DB {
  return useSyncExternalStore(subscribe, () => db);
}

export function useSession(): { session: Session | null; me: User | null; view: View | null } {
  const s = useSyncExternalStore(subscribe, () => session);
  const d = useDB();
  const me = s ? d.users.find(u => u.id === s.userId) ?? null : null;
  return { session: me ? s : null, me, view: me && s ? s.view : null };
}

export function getDB() { return db; }
export function getSession() { return session; }

function diff(before: DB, after: DB): Change[] {
  const out: Change[] = [];
  for (const c of COLLS) {
    const a = before[c] as Rec[], b = after[c] as Rec[];
    const old = new Map(a.map(r => [r.id, r]));
    for (const r of b) {
      const prev = old.get(r.id);
      if (!prev || JSON.stringify(prev) !== JSON.stringify(r)) out.push({ coll: c, id: r.id, data: r });
      old.delete(r.id);
    }
    for (const id of old.keys()) out.push({ coll: c, id, data: null });
  }
  return out;
}

let queue: Promise<unknown> = Promise.resolve();
let pending = 0;
/** Settles when every change made so far has been saved by the server. */
export const saved = () => queue;
export const pendingWrites = () => pending;

export function mutate(fn: (d: DB) => void) {
  const before = db;
  const next = structuredClone(db);
  fn(next);
  const changes = diff(before, next);
  db = next;
  emit();
  if (!changes.length) return;
  pending++;
  queue = queue.then(async () => {
    try {
      const r = await api<{ rev: number }>('/api/ops', { method: 'POST', json: { changes } });
      rev = Math.max(rev, r.rev);
    } catch (e) {
      syncErrors.forEach(f => f((e as Error).message));
      await loadSnapshot().catch(() => {});
    } finally { pending--; }
  });
}

export function setSession(s: Session | null) {
  session = s;
  if (s) localStorage.setItem(VIEW_KEY, JSON.stringify(s));
  else localStorage.removeItem(VIEW_KEY);
  emit();
}

export async function resetDemo() {
  await api('/api/reset', { method: 'POST' });
  localStorage.removeItem(VIEW_KEY);
  await reloadAs();
}

export const uid = (p: string) => p + '-' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);

declare global { interface Window { __zangtiSync?: () => { rev: number; pending: number; connected: boolean } } }
window.__zangtiSync = () => ({ rev, pending, connected: events?.readyState === 1 });
