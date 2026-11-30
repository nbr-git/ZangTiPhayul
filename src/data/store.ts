import { useSyncExternalStore } from 'react';
import type { DB, Session, User, View } from './types';
import { buildSeed } from './seed';

const DB_KEY = 'zangti.db.v1';
const SESSION_KEY = 'zangti.session.v1';

function loadDB(): DB {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const stored = JSON.parse(raw) as DB;
      if ((stored.version ?? 1) < 2) {
        stored.places = buildSeed().places;
        stored.version = 2;
        localStorage.setItem(DB_KEY, JSON.stringify(stored));
      }
      return stored;
    }
  } catch { /* corrupted storage falls through to reseed */ }
  const seed = buildSeed();
  localStorage.setItem(DB_KEY, JSON.stringify(seed));
  return seed;
}

function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch { return null; }
}

let db: DB = loadDB();
let session: Session | null = loadSession();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

window.addEventListener('storage', e => {
  if (e.key === DB_KEY) { db = loadDB(); emit(); }
  if (e.key === SESSION_KEY) { session = loadSession(); emit(); }
});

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

export function mutate(fn: (d: DB) => void) {
  const next = structuredClone(db);
  fn(next);
  db = next;
  localStorage.setItem(DB_KEY, JSON.stringify(db));
  emit();
}

export function setSession(s: Session | null) {
  session = s;
  if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  else localStorage.removeItem(SESSION_KEY);
  emit();
}

export function resetDemo() {
  db = buildSeed();
  localStorage.setItem(DB_KEY, JSON.stringify(db));
  setSession(null);
}

export const uid = (p: string) => p + '-' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
