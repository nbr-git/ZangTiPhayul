import { useEffect, useSyncExternalStore } from 'react';
import { rankedForecasts, type ForecastSource, type VillageForecast } from './weather';

/** Snow outlook from the server: Open-Meteo when reachable, otherwise the labelled model. */
export type Forecast = { source: ForecastSource; fetchedAt: number; forecasts: VillageForecast[]; note?: string; loading?: boolean };

let current: Forecast | null = null;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();
const fallback: Forecast = { source: 'model', fetchedAt: Date.now(), forecasts: rankedForecasts(), loading: true };

function load() {
  if (current && Date.now() - current.fetchedAt < 30 * 60_000) return;
  inflight ??= fetch('/api/weather')
    .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((f: Forecast) => { current = f; })
    .catch(() => { current = { ...fallback, loading: false, note: 'Forecast server unreachable.' }; })
    .finally(() => { inflight = null; listeners.forEach(l => l()); });
}

export function useForecast(): Forecast {
  useEffect(load, []);
  return useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l); }; }, () => current ?? fallback);
}
