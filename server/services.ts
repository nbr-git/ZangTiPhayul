import * as webpush from 'web-push';
import { meta, sql } from './db.ts';
import { VILLAGES, VILLAGE_NAMES } from '../src/data/geo.ts';
import { graphKm, pointToVillageKm } from '../src/data/roads.ts';
import { daysFromOpenMeteo, rankForecasts, rankedForecasts, summarize, type ForecastSource, type VillageForecast } from '../src/data/weather.ts';

const cacheGet = <T>(key: string, maxAge: number): T | null => {
  const r = sql.prepare('SELECT value, at FROM cache WHERE key = ?').get(key) as { value: string; at: number } | undefined;
  return r && Date.now() - r.at < maxAge ? (JSON.parse(r.value) as T) : null;
};
const cacheSet = (key: string, v: unknown) => {
  sql.prepare('INSERT INTO cache (key, value, at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, at = excluded.at').run(key, JSON.stringify(v), Date.now());
};
async function getJSON<T>(url: string, ms: number): Promise<T> {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(url + ' → ' + r.status);
  return r.json() as Promise<T>;
}

// ---------- road distances ----------
/** OSRM server for road routing (env OSRM_URL; ROUTING=off forces the offline road network). */
const OSRM = process.env.OSRM_URL ?? 'https://router.project-osrm.org';
export type Origin = { village: string } | { lat: number; lng: number };

export async function distances(from: Origin, to: string[]): Promise<{ source: 'osrm' | 'road-network'; km: Record<string, number> }> {
  const targets = to.filter(v => VILLAGES[v]);
  const o = 'village' in from ? VILLAGES[from.village] : from;
  const fallback = () => ({
    source: 'road-network' as const,
    km: Object.fromEntries(targets.map(v => [v, 'village' in from ? graphKm(from.village, v) : pointToVillageKm(from, v)])),
  });
  if (!o || !targets.length || process.env.ROUTING === 'off') return fallback();
  const key = `osrm:${o.lat.toFixed(3)},${o.lng.toFixed(3)}:${targets.join('|')}`;
  const hit = cacheGet<Record<string, number>>(key, 7 * 86400_000);
  if (hit) return { source: 'osrm', km: hit };
  try {
    const coords = [o, ...targets.map(v => VILLAGES[v])].map(p => `${p.lng},${p.lat}`).join(';');
    const j = await getJSON<{ code: string; distances?: (number | null)[][] }>(`${OSRM}/table/v1/driving/${coords}?sources=0&annotations=distance`, 5000);
    const row = j.distances?.[0];
    if (j.code !== 'Ok' || !row) return fallback();
    const fb = fallback().km;
    const km = Object.fromEntries(targets.map((v, i) => [v, row[i + 1] == null ? fb[v] : Math.round(row[i + 1]! / 1000)]));
    cacheSet(key, km);
    return { source: 'osrm', km };
  } catch { return fallback(); }
}

// ---------- snow forecast ----------
/** Open-Meteo needs no key. OPEN_METEO_API_KEY (commercial plan) switches to the customer endpoint; OPEN_METEO_URL overrides the host. */
const METEO = process.env.OPEN_METEO_URL ?? (process.env.OPEN_METEO_API_KEY ? 'https://customer-api.open-meteo.com' : 'https://api.open-meteo.com');

export async function forecasts(): Promise<{ source: ForecastSource; fetchedAt: number; forecasts: VillageForecast[]; note?: string }> {
  if (process.env.WEATHER === 'off') return { source: 'model', fetchedAt: Date.now(), forecasts: rankedForecasts(), note: 'Live forecast disabled (WEATHER=off).' };
  const hit = cacheGet<{ fetchedAt: number; forecasts: VillageForecast[] }>('weather', 3600_000);
  if (hit) return { source: 'open-meteo', ...hit };
  try {
    const v = VILLAGE_NAMES.map(n => VILLAGES[n]);
    const q = new URLSearchParams({
      latitude: v.map(x => x.lat).join(','), longitude: v.map(x => x.lng).join(','), elevation: v.map(x => x.alt).join(','),
      daily: 'snowfall_sum,precipitation_probability_max,temperature_2m_min,temperature_2m_max,weather_code',
      timezone: 'Asia/Kolkata', forecast_days: '7',
    });
    if (process.env.OPEN_METEO_API_KEY) q.set('apikey', process.env.OPEN_METEO_API_KEY);
    const j = await getJSON<{ daily: Parameters<typeof daysFromOpenMeteo>[0] }[]>(`${METEO}/v1/forecast?${q}`, 8000);
    const list = rankForecasts(VILLAGE_NAMES.map((n, i) => summarize(n, daysFromOpenMeteo(j[i].daily))));
    const out = { fetchedAt: Date.now(), forecasts: list };
    cacheSet('weather', out);
    return { source: 'open-meteo', ...out };
  } catch (e) {
    return { source: 'model', fetchedAt: Date.now(), forecasts: rankedForecasts(), note: 'Live forecast unreachable: ' + (e as Error).message };
  }
}

// ---------- web push ----------
function vapid() {
  let pub = process.env.VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) {
    pub = meta.get('vapid.public'); priv = meta.get('vapid.private');
    if (!pub || !priv) { const k = webpush.generateVAPIDKeys(); pub = k.publicKey; priv = k.privateKey; meta.set('vapid.public', pub); meta.set('vapid.private', priv); }
  }
  webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? 'mailto:admin@zangti.in', pub, priv);
  return pub;
}
export const vapidPublicKey = () => vapid();

export function saveSubscription(userId: string, sub: { endpoint: string }) {
  sql.prepare('INSERT INTO push_subs (endpoint, user_id, sub, at) VALUES (?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, sub = excluded.sub')
    .run(sub.endpoint, userId, JSON.stringify(sub), Date.now());
}
export function dropSubscription(endpoint: string) { sql.prepare('DELETE FROM push_subs WHERE endpoint = ?').run(endpoint); }

export const pushLog: { userId: string; title: string; body: string; status: number | string; at: number }[] = [];

export async function notify(userId: string, n: { title: string; body: string; url: string; tag: string }) {
  vapid();
  const subs = sql.prepare('SELECT endpoint, sub FROM push_subs WHERE user_id = ?').all(userId) as { endpoint: string; sub: string }[];
  await Promise.all(subs.map(async s => {
    try {
      const r = await webpush.sendNotification(JSON.parse(s.sub), JSON.stringify(n), { TTL: 3600 });
      pushLog.push({ userId, title: n.title, body: n.body, status: r.statusCode, at: Date.now() });
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      pushLog.push({ userId, title: n.title, body: n.body, status: code ?? String(e), at: Date.now() });
      if (code === 404 || code === 410) dropSubscription(s.endpoint);
    }
  }));
  if (pushLog.length > 200) pushLog.splice(0, pushLog.length - 200);
}
