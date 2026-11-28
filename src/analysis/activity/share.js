/**
 * analysis/activity/share.js
 * The data behind a share card, with no DOM: which numbers go on it and where a
 * route's points land inside a box. components/share-card.js does the drawing.
 */

import { availableYears, yearlyStats } from './yearly.js';

/**
 * Fit lat/lng points into a box (equirectangular, x scaled by cos(latitude) so a
 * square block stays square), centred, aspect preserved. Long tracks are
 * thinned to about maxPts so drawing stays cheap.
 * @returns {{x:number,y:number}[]}
 */
export function projectRoute(points, { x = 0, y = 0, w, h, maxPts = 2000 } = {}) {
  const pts = (points || []).filter(p => Number.isFinite(p?.lat) && Number.isFinite(p?.lng));
  if (pts.length < 2 || !(w > 0) || !(h > 0)) return [];
  const step = Math.max(1, Math.ceil(pts.length / maxPts));
  const thin = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const p of thin) {
    if (p.lat < minLat) minLat = p.lat; if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng; if (p.lng > maxLng) maxLng = p.lng;
  }
  const k = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
  const spanX = Math.max((maxLng - minLng) * k, 1e-9);
  const spanY = Math.max(maxLat - minLat, 1e-9);
  const s = Math.min(w / spanX, h / spanY);
  const ox = x + (w - spanX * s) / 2;
  const oy = y + (h - spanY * s) / 2;
  return thin.map(p => ({ x: ox + (p.lng - minLng) * k * s, y: oy + (maxLat - p.lat) * s }));
}

/**
 * The numbers for a year card. year undefined = latest year with data.
 * @returns {null | {year, count, distance_m, moving_s, elevation_m, active_days, types:{type,count,distance_m,share}[]}}
 */
export function yearCardData(acts, year) {
  const years = availableYears(acts);
  if (!years.length) return null;
  const y = year == null || !years.includes(year) ? years[0] : year;
  const s = yearlyStats(acts, y);
  const types = Object.entries(s.by_type)
    .map(([type, b]) => ({ type, count: b.count, distance_m: b.distance_m, share: s.count ? b.count / s.count : 0 }))
    .sort((a, b) => b.count - a.count || b.distance_m - a.distance_m);
  return { year: y, count: s.count, distance_m: s.distance_m, moving_s: s.moving_s, elevation_m: s.elevation_m, active_days: s.active_days, types };
}
