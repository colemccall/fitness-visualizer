/**
 * analysis/wrapped/gazetteer.js
 * Offline town names for Wrapped's "Top places": vendor/geo/cities.txt (GeoNames towns of
 * 15k+ people, CC BY 4.0) parsed into a 1° grid. nearest(lat,lng) → {name, region} for the
 * closest town within maxKm, else null. Runs entirely on the device.
 */
import { haversine } from '../activity/streams.js';

export function parseGazetteer(text, { maxKm = 30 } = {}) {
  const grid = new Map();
  for (const line of text.split('\n')) {
    if (!line) continue;
    const [name, region, la, ln] = line.split('|');
    const lat = la / 100, lng = ln / 100, k = `${Math.floor(lat)},${Math.floor(lng)}`;
    (grid.get(k) || grid.set(k, []).get(k)).push({ name, region, lat, lng });
  }
  const cache = new Map();
  return function nearest(lat, lng) {
    const ck = `${lat.toFixed(2)},${lng.toFixed(2)}`;
    if (cache.has(ck)) return cache.get(ck);
    let best = null, bestD = maxKm * 1000;
    const fy = Math.floor(lat), fx = Math.floor(lng);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      for (const c of grid.get(`${fy + dy},${fx + dx}`) || []) {
        const d = haversine({ lat, lng }, c);
        if (d < bestD) { bestD = d; best = c; }
      }
    }
    const out = best ? { name: best.name, region: best.region } : null;
    cache.set(ck, out);
    return out;
  };
}

let loading = null;
/** Browser: fetch once (same origin, allowed by the CSP). Resolves to nearest() or null. */
export function loadGazetteer(url = 'vendor/geo/cities.txt') {
  loading ||= fetch(url).then(r => (r.ok ? r.text() : Promise.reject(new Error(r.status)))).then(t => parseGazetteer(t)).catch(() => { loading = null; return null; });
  return loading;
}
