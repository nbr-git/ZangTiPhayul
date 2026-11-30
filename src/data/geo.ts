export const VILLAGES: Record<string, { lat: number; lng: number; alt: number; note: string }> = {
  'Reckong Peo': { lat: 31.538, lng: 78.272, alt: 2290, note: 'District HQ above the Sutlej' },
  Kalpa: { lat: 31.537, lng: 78.255, alt: 2960, note: 'Facing the Kinner Kailash range' },
  Roghi: { lat: 31.531, lng: 78.243, alt: 3000, note: 'Cliff-edge village past Kalpa' },
  Sangla: { lat: 31.423, lng: 78.262, alt: 2680, note: 'Heart of the Baspa valley' },
  Kamru: { lat: 31.43, lng: 78.267, alt: 2900, note: 'Five-storey Kamru fort' },
  Batseri: { lat: 31.405, lng: 78.296, alt: 2770, note: 'Deodar-carved Badri Narayan temple' },
  Rakchham: { lat: 31.389, lng: 78.356, alt: 3050, note: 'Boulders, meadows and the Baspa' },
  Chitkul: { lat: 31.351, lng: 78.437, alt: 3450, note: 'Last inhabited village on the old Tibet road' },
  Karcham: { lat: 31.502, lng: 78.183, alt: 1900, note: 'Where the Baspa meets the Sutlej' },
  Tapri: { lat: 31.508, lng: 78.083, alt: 1870, note: 'Gateway into Kinnaur on NH-5' },
  Kothi: { lat: 31.526, lng: 78.264, alt: 2700, note: 'Chandika Devi temple' },
  Ribba: { lat: 31.58, lng: 78.36, alt: 2745, note: 'Vineyards and Angoori brew' },
  Moorang: { lat: 31.603, lng: 78.45, alt: 2591, note: 'Apricot orchards, old fort' },
  Pooh: { lat: 31.765, lng: 78.594, alt: 2837, note: 'Upper Kinnaur, desert begins' },
  Khab: { lat: 31.8, lng: 78.64, alt: 2600, note: 'Sutlej–Spiti confluence' },
  Nako: { lat: 31.881, lng: 78.627, alt: 3662, note: 'Sacred lake below Reo Purgyil' },
  Sapni: { lat: 31.45, lng: 78.23, alt: 2400, note: 'Wooden tower temples' },
};

export const VILLAGE_NAMES = Object.keys(VILLAGES);

export function roadKm(a: string, b: string): number {
  const A = VILLAGES[a], B = VILLAGES[b];
  if (!A || !B) return 0;
  const R = 6371, toR = Math.PI / 180;
  const dLat = (B.lat - A.lat) * toR, dLng = (B.lng - A.lng) * toR;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(A.lat * toR) * Math.cos(B.lat * toR) * Math.sin(dLng / 2) ** 2;
  const km = 2 * R * Math.asin(Math.sqrt(h));
  return Math.max(1, Math.round(km * 1.6));
}
