/**
 * analysis/wrapped/tops.js
 * The "Top 5" cards, Spotify-style: top sports (genres), top places (artists),
 * top times (songs) and top routes (on repeat). Pure; place names come from an
 * offline gazetteer passed in (see gazetteer.js), so no coordinate leaves the device.
 * Every function returns { show, items[] } and hides itself when the list would be thin.
 */
import { haversine } from '../activity/streams.js';

const pt = ([lat, lng]) => ({ lat, lng });
const sum = (xs, f) => xs.reduce((s, x) => s + (f(x) || 0), 0);

/** Sport label: the model type, or the Apple/Strava sub-type for "Other" (Yoga, HIIT…). */
export function sportName(a) {
  if (a.type !== 'Other') return a.type;
  const s = String(a.subType || '').replace(/^HKWorkoutActivityType/, '').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
  // Generic labels say nothing ("Workout", "Mixed"): those are "Other".
  return s && !/^(other|workout|mixed|unknown)$/i.test(s) ? s : 'Other';
}

// ── Top sports ───────────────────────────────────────────────────────────────
export function topSports(acts, n = 5) {
  const by = new Map();
  for (const a of acts) {
    const k = sportName(a);
    const b = by.get(k) || { name: k, type: a.type, count: 0, sec: 0, distM: 0 };
    b.count++; b.sec += a.durationSec; b.distM += a.distanceM; by.set(k, b);
  }
  const total = sum(acts, a => a.durationSec) || 1;
  // "Other" names nothing: it never headlines, and drops off when named sports fill the list.
  const ranked = [...by.values()].filter(b => b.count >= 2).sort((a, b) => b.sec - a.sec);
  const named = ranked.filter(b => b.name !== 'Other'), other = ranked.find(b => b.name === 'Other');
  const items = [...named, ...(other && named.length < n ? [other] : [])].slice(0, n).map(b => ({ ...b, share: b.sec / total }));
  return { show: items.length >= 2, items };
}

// ── Top places ───────────────────────────────────────────────────────────────
/**
 * Groups workouts by the town they started in. `nearest(lat,lng)` → {name, region} | null.
 * A place needs 2+ workouts; the card needs 2+ places (one town is the map card's job).
 */
export function topPlaces(acts, nearest, n = 5) {
  if (!nearest) return { show: false, items: [] };
  const by = new Map();
  for (const a of acts) {
    if (!a.polyline?.length) continue;
    const p = nearest(a.polyline[0][0], a.polyline[0][1]);
    if (!p) continue;
    const k = `${p.name}|${p.region}`;
    const b = by.get(k) || { name: p.name, region: p.region, count: 0, sec: 0, distM: 0, first: a.start, types: {} };
    b.count++; b.sec += a.durationSec; b.distM += a.distanceM; b.types[a.type] = (b.types[a.type] || 0) + 1;
    if (a.start < b.first) b.first = a.start;
    by.set(k, b);
  }
  const items = [...by.values()].filter(b => b.count >= 2).sort((a, b) => b.count - a.count || b.sec - a.sec).slice(0, n)
    .map(b => ({ ...b, topType: Object.entries(b.types).sort((x, y) => y[1] - x[1])[0][0] }));
  return { show: items.length >= 2, items, total: by.size };
}

// ── Top times ────────────────────────────────────────────────────────────────
export const PARTS = [
  { id: 'early', label: 'early mornings', from: 4, to: 8 },
  { id: 'morning', label: 'mornings', from: 8, to: 12 },
  { id: 'afternoon', label: 'afternoons', from: 12, to: 17 },
  { id: 'evening', label: 'evenings', from: 17, to: 21 },
  { id: 'night', label: 'nights', from: 21, to: 28 },
];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const partOf = h => PARTS.find(p => (h >= p.from && h < p.to) || (h + 24 >= p.from && h + 24 < p.to));
/** "Saturday mornings", "Tuesday evenings": weekday × part of day, ranked by workouts. */
export function topTimes(acts, n = 5) {
  const by = new Map();
  for (const a of acts) {
    const part = partOf(a.start.getHours());
    // Before 4am belongs to the previous day's night.
    const d = new Date(a.start); if (a.start.getHours() < 4) d.setDate(d.getDate() - 1);
    const k = `${d.getDay()}|${part.id}`;
    const b = by.get(k) || { day: DAYS[d.getDay()], part: part.id, label: `${DAYS[d.getDay()]} ${part.label}`, count: 0, sec: 0 };
    b.count++; b.sec += a.durationSec; by.set(k, b);
  }
  const items = [...by.values()].filter(b => b.count >= 3).sort((a, b) => b.count - a.count || b.sec - a.sec).slice(0, n);
  const hours = new Array(24).fill(0);
  for (const a of acts) hours[a.start.getHours()]++;
  const peak = hours.indexOf(Math.max(...hours));
  return { show: items.length >= 3, items, hours, peakHour: peak };
}

// ── Top routes ───────────────────────────────────────────────────────────────
/** Same-route clusters (start and end within `radius`, distance within ±tol), 2+ runs each. */
export function topRoutes(acts, nearest = null, { radius = 200, tol = 0.10, n = 5 } = {}) {
  const clusters = [];
  for (const a of acts) {
    if (!a.polyline || a.polyline.length < 2 || !(a.distanceM >= 800)) continue;
    const s = pt(a.polyline[0]), e = pt(a.polyline.at(-1));
    const c = clusters.find(c => haversine(c.s, s) <= radius && haversine(c.e, e) <= radius && Math.abs(a.distanceM - c.distanceM) <= tol * c.distanceM);
    if (c) c.members.push(a); else clusters.push({ s, e, distanceM: a.distanceM, members: [a] });
  }
  const items = clusters.filter(c => c.members.length >= 2).sort((a, b) => b.members.length - a.members.length).slice(0, n).map(c => {
    const rep = c.members.reduce((m, a) => (a.polyline.length > m.polyline.length ? a : m));
    const types = {}; for (const a of c.members) types[a.type] = (types[a.type] || 0) + 1;
    // Back where you started: a loop, unless the furthest point is ~half the distance (out and back).
    const far = rep.polyline.reduce((m, q) => Math.max(m, haversine(c.s, pt(q))), 0);
    const loop = haversine(c.s, c.e) <= 300 && far < 0.4 * c.distanceM;
    const outBack = haversine(c.s, c.e) <= 300 && !loop;
    const place = nearest ? nearest(c.s.lat, c.s.lng) : null;
    const best = c.members.reduce((m, a) => (a.durationSec / a.distanceM < m.durationSec / m.distanceM ? a : m));
    return { count: c.members.length, distanceM: c.distanceM, polyline: rep.polyline, loop, outBack, place: place?.name || null,
      type: Object.entries(types).sort((x, y) => y[1] - x[1])[0][0], bestSec: best.durationSec, name: rep.name || null };
  });
  return { show: items.length >= 2 || (items[0]?.count >= 3), items };
}
