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

// ── Routines: your repeat outings, grouped by where they take you ────────────
const DIRS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
const bearing = (a, b) => {
  const y = Math.sin((b.lng - a.lng) * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180);
  const x = Math.cos(a.lat * Math.PI / 180) * Math.sin(b.lat * Math.PI / 180) - Math.sin(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.cos((b.lng - a.lng) * Math.PI / 180);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
};
/**
 * Ten slightly different laps of the block are one habit, not ten songs. In each town,
 * outings are grouped by how far they reach: around the block (<350 m out), around the
 * neighbourhood (<900 m), else by the farthest point they reach (clusters of 600 m). A
 * destination in another town reads "Over to Cincinnati". Returns towns by workouts,
 * each with its routines (2+ outings), biggest first.
 */
export function routines(acts, nearest = null, { block = 350, hood = 900, dest = 600 } = {}) {
  const towns = new Map();
  for (const a of acts) {
    if (!a.polyline || a.polyline.length < 2) continue;
    const s = pt(a.polyline[0]);
    let far = s, farD = 0;
    for (const q of a.polyline) { const p = pt(q), d = haversine(s, p); if (d > farD) { farD = d; far = p; } }
    const home = nearest ? nearest(s.lat, s.lng) : null;
    const key = home ? `${home.name}|${home.region}` : `${s.lat.toFixed(1)},${s.lng.toFixed(1)}`;
    const t = towns.get(key) || { name: home?.name || null, region: home?.region || null, count: 0, outings: [] };
    t.count++; t.outings.push({ a, s, far, farD }); towns.set(key, t);
  }
  const out = [];
  for (const t of towns.values()) {
    const groups = [];
    const add = (g, o) => { g.members.push(o); };
    for (const o of t.outings) {
      let g;
      if (o.farD < block) g = groups.find(x => x.kind === 'block') || (groups.push({ kind: 'block', members: [] }), groups.at(-1));
      else if (o.farD < hood) g = groups.find(x => x.kind === 'hood') || (groups.push({ kind: 'hood', members: [] }), groups.at(-1));
      else {
        g = groups.find(x => x.kind === 'dest' && haversine(x.far, o.far) <= dest);
        if (!g) { g = { kind: 'dest', far: o.far, members: [] }; groups.push(g); }
      }
      add(g, o);
    }
    const items = groups.filter(g => g.members.length >= 2).map(g => {
      const m = g.members, types = {};
      for (const o of m) types[o.a.type] = (types[o.a.type] || 0) + 1;
      const rep = m.reduce((x, o) => (o.a.polyline.length > x.a.polyline.length ? o : x));
      const avgFar = m.reduce((s, o) => s + o.farD, 0) / m.length;
      let label = g.kind === 'block' ? 'Around the block' : g.kind === 'hood' ? 'Around the neighbourhood' : null, place = null;
      if (g.kind === 'dest') {
        const there = nearest ? nearest(g.far.lat, g.far.lng) : null;
        place = there && there.name !== t.name ? there.name : null;
        label = place ? `Over to ${place}` : `Out to the ${DIRS[Math.round(bearing(rep.s, g.far) / 45) % 8]}`;
      }
      return { kind: g.kind, label, place, count: m.length, avgFarM: avgFar, distM: m.reduce((s, o) => s + o.a.distanceM, 0),
        sec: m.reduce((s, o) => s + o.a.durationSec, 0), polyline: rep.a.polyline,
        type: Object.entries(types).sort((x, y) => y[1] - x[1])[0][0] };
    }).sort((x, y) => y.count - x.count);
    if (items.length) out.push({ name: t.name, region: t.region, count: t.count, items });
  }
  out.sort((x, y) => y.count - x.count);
  const home = out[0];
  return { show: !!home && home.items.length >= 2 && home.items.reduce((s, i) => s + i.count, 0) >= 6, home, towns: out };
}

// ── More Top 10s ─────────────────────────────────────────────────────────────
const dk = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Biggest days by time moving; each a memory: date, hours, workouts, sports. */
export function topDays(acts, n = 10) {
  const by = new Map();
  for (const a of acts) {
    const k = dk(a.start);
    const b = by.get(k) || { key: k, date: new Date(a.start.getFullYear(), a.start.getMonth(), a.start.getDate()), sec: 0, distM: 0, count: 0, types: {} };
    b.sec += a.durationSec; b.distM += a.distanceM; b.count++; b.types[sportName(a)] = (b.types[sportName(a)] || 0) + a.durationSec; by.set(k, b);
  }
  const items = [...by.values()].filter(b => b.sec >= 1800).sort((a, b) => b.sec - a.sec).slice(0, n)
    .map(b => ({ ...b, top: Object.entries(b.types).sort((x, y) => y[1] - x[1])[0][0] }));
  return { show: items.length >= 5, items };
}
/** Longest single workouts by time. */
export function topWorkouts(acts, n = 10) {
  const items = acts.filter(a => a.durationSec >= 1800).sort((a, b) => b.durationSec - a.durationSec).slice(0, n)
    .map(a => ({ date: a.start, sec: a.durationSec, distM: a.distanceM, sport: sportName(a), type: a.type, name: a.name || null }));
  return { show: items.length >= 5, items };
}
/** Months ranked by time; only months with workouts. */
export function topMonths(acts, n = 10) {
  const m = Array.from({ length: 12 }, (_, i) => ({ month: i, sec: 0, count: 0, distM: 0, days: new Set() }));
  for (const a of acts) { const b = m[a.start.getMonth()]; b.sec += a.durationSec; b.count++; b.distM += a.distanceM; b.days.add(a.start.getDate()); }
  const items = m.filter(b => b.count > 0).sort((a, b) => b.sec - a.sec).slice(0, n).map(b => ({ ...b, days: b.days.size }));
  return { show: items.length >= 4, items };
}

// ── Records for the sports you do often ──────────────────────────────────────
const DIST_SPORTS = new Set(['Run', 'Ride', 'Walk', 'Hike', 'Swim']);
const PACE_FLOOR = { Walk: 0.45, Hike: 0.45, Run: 0.17, Swim: 0.5 };   // s/m: 12:04/mi, 4:34/mi, 50 s/100 m
const mondayKey = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return dk(x); };
const median = xs => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };

/** One sport's records over a set of activities: {kind → {value, date, act}}. Higher is better except pace. */
function recordsOf(xs, type) {
  const out = {};
  const best = (kind, val, a, lower = false) => {
    if (!(val > 0) || !Number.isFinite(val)) return;
    const cur = out[kind];
    if (!cur || (lower ? val < cur.value : val > cur.value)) out[kind] = { kind, value: val, date: a.start };
  };
  const distSport = DIST_SPORTS.has(type);
  // Pace only over a real outing (half the usual distance, ≥1 km), so a 200 m GPS blip can't win.
  const minPaceDist = Math.max(1000, 0.5 * median(xs.filter(a => a.distanceM > 0).map(a => a.distanceM)));
  const weeks = new Map();
  for (const a of xs) {
    if (distSport) best('distance', a.distanceM, a);
    best('time', a.durationSec, a);
    if (distSport && a.distanceM >= minPaceDist && a.durationSec > 0) {
      const pace = a.durationSec / a.distanceM;
      if (type === 'Ride') { if (a.distanceM / a.durationSec <= 20) best('speed', a.distanceM / a.durationSec, a); }
      // Faster than these is a run logged as a walk, or GPS noise, not a record.
      else if (pace >= (PACE_FLOOR[type] ?? 0)) best('pace', pace, a, true);
    }
    if (a.elevGainM >= 30) best('climb', a.elevGainM, a);
    const wk = mondayKey(a.start), w = weeks.get(wk) || { start: new Date(`${wk}T12:00:00`), distM: 0, sec: 0 };
    w.distM += a.distanceM; w.sec += a.durationSec; weeks.set(wk, w);
  }
  for (const w of weeks.values()) best('week', distSport ? w.distM : w.sec, { start: w.start });
  return out;
}

/**
 * Records for each sport done ≥ `min` times this year (top `max` by count), each compared with every
 * earlier year: isRecord = all-time record set this year; first = no earlier history for this sport.
 * Rows: longest (distance), longest (time), fastest pace/speed, biggest climb, biggest week.
 */
export function sportRecords(acts, all = [], year, { min = 10, max = 2 } = {}) {
  const by = new Map();
  for (const a of acts) { const k = sportName(a); if (k === 'Other') continue; by.set(k, [...(by.get(k) || []), a]); }
  const earlier = all.filter(a => !a.merged_into && a.start.getFullYear() < year);
  return [...by.entries()].filter(([, xs]) => xs.length >= min).sort((x, y) => y[1].length - x[1].length).slice(0, max).map(([name, xs]) => {
    const type = xs[0].type;
    const prevXs = earlier.filter(a => sportName(a) === name);
    const now = recordsOf(xs, type), prev = prevXs.length >= 3 ? recordsOf(prevXs, type) : {};
    const order = ['distance', 'pace', 'speed', 'time', 'climb', 'week'];
    const rows = order.filter(k => now[k]).map(k => {
      const p = prev[k], lower = k === 'pace';
      const isRecord = !!p && (lower ? now[k].value < p.value : now[k].value > p.value);
      return { ...now[k], prior: p ? { value: p.value, year: p.date.getFullYear() } : null, isRecord };
    });
    return { name, type, count: xs.length, hasHistory: prevXs.length >= 3, rows, records: rows.filter(r => r.isRecord).length };
  }).filter(s => s.rows.length >= 3);
}
