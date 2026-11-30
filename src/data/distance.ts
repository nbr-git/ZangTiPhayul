import { useEffect, useState } from 'react';
import { VILLAGES } from './geo';
import { graphKm, pointToVillageKm } from './roads';

export type Point = { lat: number; lng: number; accuracy?: number };
export type Origin = string | Point;
export type DistanceSource = 'osrm' | 'road-network';

const cache = new Map<string, { source: DistanceSource; km: Record<string, number> }>();
const keyOf = (o: Origin) => (typeof o === 'string' ? o : `${o.lat.toFixed(3)},${o.lng.toFixed(3)}`);
const local = (o: Origin, targets: string[]) =>
  Object.fromEntries(targets.map(v => [v, typeof o === 'string' ? graphKm(o, v) : pointToVillageKm(o, v)]));

/**
 * Road km from a village or a GPS fix to each target village. Starts with the offline road network, then switches to
 * OSRM road routing from the server when it answers.
 */
export function useRoadKm(origin: Origin, targets: string[]): { km: Record<string, number>; source: DistanceSource } {
  const uniq = [...new Set(targets)].filter(v => VILLAGES[v]).sort();
  const key = keyOf(origin) + '→' + uniq.join('|');
  const [res, setRes] = useState(() => cache.get(key) ?? { source: 'road-network' as DistanceSource, km: local(origin, uniq) });
  useEffect(() => {
    const hit = cache.get(key);
    if (hit) { setRes(hit); return; }
    setRes({ source: 'road-network', km: local(origin, uniq) });
    if (!uniq.length) return;
    let live = true;
    fetch(`/api/distances?from=${encodeURIComponent(keyOf(origin))}&to=${encodeURIComponent(uniq.join('|'))}`)
      .then(r => (r.ok ? r.json() : null))
      .then((j: { source: DistanceSource; km: Record<string, number> } | null) => { if (j && live) { cache.set(key, j); setRes(j); } })
      .catch(() => {});
    return () => { live = false; };
  }, [key]);
  return res;
}

/** Closest village to a GPS fix (for labelling and as the pickup point of a booking). */
export function nearestVillage(p: Point): { village: string; km: number } {
  let best = { village: 'Reckong Peo', km: Infinity };
  for (const [v, c] of Object.entries(VILLAGES)) {
    const d = Math.hypot((c.lat - p.lat) * 111, (c.lng - p.lng) * 111 * Math.cos((p.lat * Math.PI) / 180));
    if (d < best.km) best = { village: v, km: Math.round(d) };
  }
  return best;
}

export type GpsState = 'off' | 'asking' | 'on' | 'denied' | 'unavailable';

/** Device location for "nearby" — only requested after the user asks, and only kept in memory. */
export function useGps() {
  const [state, setState] = useState<GpsState>('off');
  const [point, setPoint] = useState<Point | null>(null);
  const request = () => {
    if (!('geolocation' in navigator)) { setState('unavailable'); return; }
    setState('asking');
    navigator.geolocation.getCurrentPosition(
      p => { setPoint({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }); setState('on'); },
      e => setState(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  };
  const stop = () => { setState('off'); setPoint(null); };
  return { state, point, request, stop };
}
