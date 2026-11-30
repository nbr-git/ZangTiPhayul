import { VILLAGES } from './geo';

/**
 * Approximate road network of Kinnaur (km along the road): NH-5 up the Sutlej, the Sangla–Chitkul road up the Baspa,
 * and the link roads to Kalpa, Roghi, Kothi, Kamru, Batseri and Moorang. Powari and Jangi are junctions, not villages.
 * Used when live routing is unreachable, and on the client for instant estimates.
 */
const JUNCTIONS: Record<string, { lat: number; lng: number }> = {
  Powari: { lat: 31.528, lng: 78.24 },
  Jangi: { lat: 31.605, lng: 78.43 },
};
const EDGES: [string, string, number][] = [
  ['Tapri', 'Karcham', 8], ['Karcham', 'Sapni', 10], ['Sapni', 'Sangla', 9], ['Sangla', 'Kamru', 2], ['Sangla', 'Batseri', 5],
  ['Sangla', 'Rakchham', 14], ['Rakchham', 'Chitkul', 11], ['Karcham', 'Powari', 15], ['Powari', 'Reckong Peo', 8],
  ['Reckong Peo', 'Kothi', 3], ['Reckong Peo', 'Kalpa', 7], ['Kalpa', 'Roghi', 6], ['Powari', 'Ribba', 20],
  ['Ribba', 'Jangi', 12], ['Jangi', 'Moorang', 6], ['Jangi', 'Pooh', 22], ['Pooh', 'Khab', 14], ['Khab', 'Nako', 24],
];

const graph = new Map<string, [string, number][]>();
for (const [a, b, km] of EDGES) {
  graph.set(a, [...(graph.get(a) ?? []), [b, km]]);
  graph.set(b, [...(graph.get(b) ?? []), [a, km]]);
}

function dijkstra(from: string): Map<string, number> {
  const dist = new Map<string, number>([[from, 0]]);
  const todo = new Set<string>([from]);
  while (todo.size) {
    let cur = '', best = Infinity;
    for (const n of todo) if ((dist.get(n) ?? Infinity) < best) { best = dist.get(n)!; cur = n; }
    todo.delete(cur);
    for (const [n, km] of graph.get(cur) ?? []) {
      if (best + km < (dist.get(n) ?? Infinity)) { dist.set(n, best + km); todo.add(n); }
    }
  }
  return dist;
}
const cache = new Map<string, Map<string, number>>();
const fromNode = (n: string) => cache.get(n) ?? (cache.set(n, dijkstra(n)), cache.get(n)!);

export function crowKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, toR = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toR, dLng = (b.lng - a.lng) * toR;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Built lazily: geo.ts re-exports from this module, so VILLAGES is not ready at import time.
let nodes: Record<string, { lat: number; lng: number }> | null = null;
const NODES = () => (nodes ??= { ...JUNCTIONS, ...VILLAGES });

/** Road km between two villages over the network above. */
export function graphKm(a: string, b: string): number {
  if (a === b) return 0;
  const d = fromNode(a).get(b);
  return d === undefined ? 0 : d;
}

export function nearestNode(p: { lat: number; lng: number }): { node: string; km: number } {
  let node = 'Reckong Peo', km = Infinity;
  for (const [n, c] of Object.entries(NODES())) { const d = crowKm(p, c); if (d < km) { km = d; node = n; } }
  return { node, km };
}

/** Road km from any point (e.g. a phone's GPS fix) to a village: winding approach to the nearest road node, then the network. */
export function pointToVillageKm(p: { lat: number; lng: number }, village: string): number {
  const { node, km } = nearestNode(p);
  return Math.round(km * 1.4 + graphKm(node, village));
}
