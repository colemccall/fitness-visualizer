/**
 * analysis/wrapped/details.js
 * The detail cards added in Wrapped v2. Same contract as metrics.js: pure, one function
 * per card, each returns { show, ... } and show=false whenever the honest number would be
 * zero, thin or unflattering. Inputs are adapter-shaped activities for the year, plus
 * optional extras (all activities, Apple daily health, ring summaries, best efforts).
 */
import { haversine } from '../activity/streams.js';
import { ringsRange, ringStreaks } from '../health/rings.js';
import { anthemRoute, dayKey } from './metrics.js';
import { bestEfforts } from '../activity/efforts.js';

const DAY = 86400000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export { MONTHS };
const sum = (xs, f) => xs.reduce((s, x) => s + (f(x) || 0), 0);

// ── Year vs last year ────────────────────────────────────────────────────────
function totals(acts) {
  return { count: acts.length, distM: sum(acts, a => a.distanceM), sec: sum(acts, a => a.durationSec),
    days: new Set(acts.map(a => dayKey(a.start))).size, elevM: sum(acts, a => a.elevGainM) };
}
/**
 * Only the measures that went UP by ≥5% are reported; nothing to report → hidden.
 * Compares a whole previous year against this one, or the same date range when this
 * year is still in progress (otherwise December always "loses").
 */
export function yearOverYear(all, year, now = new Date()) {
  const inProgress = now.getFullYear() === year;
  const cut = d => !inProgress || (d.getMonth() < now.getMonth() || (d.getMonth() === now.getMonth() && d.getDate() <= now.getDate()));
  const cur = all.filter(a => !a.merged_into && a.start.getFullYear() === year && cut(a.start));
  const prev = all.filter(a => !a.merged_into && a.start.getFullYear() === year - 1 && cut(a.start));
  if (prev.length < 10 || !cur.length) return { show: false };
  const a = totals(prev), b = totals(cur);
  const ups = [['distM', 'distance'], ['sec', 'time'], ['days', 'active days'], ['count', 'workouts'], ['elevM', 'climbing']]
    .filter(([k]) => a[k] > 0 && (b[k] - a[k]) / a[k] >= 0.05)
    .map(([k, label]) => ({ key: k, label, before: a[k], after: b[k], pct: (b[k] - a[k]) / a[k] }))
    .sort((x, y) => y.pct - x.pct);
  return { show: ups.length > 0, ups, sameRange: inProgress, prevYear: year - 1 };
}

// ── Month by month ───────────────────────────────────────────────────────────
export function months(acts) {
  const m = MONTHS.map((name, i) => ({ month: i, name, count: 0, distM: 0, sec: 0 }));
  for (const a of acts) { const b = m[a.start.getMonth()]; b.count++; b.distM += a.distanceM; b.sec += a.durationSec; }
  const active = m.filter(x => x.count > 0);
  const best = [...m].sort((x, y) => y.sec - x.sec)[0];
  return { show: active.length >= 3, months: m, best, activeMonths: active.length };
}

// ── Biggest day / week ───────────────────────────────────────────────────────
/** Monday-based week start key. */
const weekKey = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return dayKey(x); };
export function bigDays(acts) {
  const group = keyFn => {
    const g = new Map();
    for (const a of acts) { const k = keyFn(a.start); const b = g.get(k) || { key: k, sec: 0, distM: 0, count: 0, types: new Set() }; b.sec += a.durationSec; b.distM += a.distanceM; b.count++; b.types.add(a.type); g.set(k, b); }
    return [...g.values()].sort((x, y) => y.sec - x.sec)[0] || null;
  };
  const day = group(dayKey), week = group(weekKey);
  const show = !!day && (day.sec >= 3600 || day.distM >= 10000);
  return { show, day: day && { ...day, types: [...day.types] }, week: week && { ...week, types: [...week.types] } };
}

// ── Sport deep dives ─────────────────────────────────────────────────────────
const PACE_TYPES = new Set(['Run', 'Walk', 'Hike']);
export function sportDives(acts, { min = 10, max = 3 } = {}) {
  const by = new Map();
  for (const a of acts) if (a.type !== 'Other') by.set(a.type, [...(by.get(a.type) || []), a]);
  return [...by.entries()].filter(([, xs]) => xs.length >= min)
    .sort((x, y) => sum(y[1], a => a.durationSec) - sum(x[1], a => a.durationSec))
    .slice(0, max)
    .map(([type, xs]) => {
      const distM = sum(xs, a => a.distanceM), sec = sum(xs, a => a.durationSec);
      const moving = xs.filter(a => a.distanceM > 0 && a.durationSec > 0);
      const movDist = sum(moving, a => a.distanceM), movSec = sum(moving, a => a.durationSec);
      const longest = xs.reduce((m, a) => (a.distanceM > (m?.distanceM || 0) ? a : m), null)
        || xs.reduce((m, a) => (a.durationSec > (m?.durationSec || 0) ? a : m), null);
      return {
        show: true, type, count: xs.length, distM, sec, longest,
        paceSecPerM: PACE_TYPES.has(type) && movDist > 1000 ? movSec / movDist : null,
        speedMps: type === 'Ride' && movSec > 0 ? movDist / movSec : null,
        anthem: anthemRoute(xs),
        polylines: xs.filter(a => a.polyline).map(a => a.polyline),
      };
    });
}

// ── Personal bests ───────────────────────────────────────────────────────────
// GPS glitches produce "efforts" at 10 m/s inside a 10:00/mi run. A window can't be much
// faster than the whole activity's own average, and nobody runs a sub-2:35/km 5K by accident.
const EFFORT_CAP = { Run: 6.5, Ride: 20 };
export const SKIP_EFFORTS = new Set(['400m']);    // too short to survive GPS noise
/**
 * Best efforts per key across activities, keeping only plausible windows.
 * items: [{id, type, date, distance_m, moving_s|duration_s, route_points}]
 */
export function plausibleEfforts(items) {
  const best = new Map();
  for (const it of items || []) {
    const pts = it.route_points;
    const sec = it.moving_s || it.duration_s;
    if (!pts || pts.length < 2 || !(it.distance_m > 0) || !(sec > 0)) continue;
    const avg = it.distance_m / sec;
    for (const e of bestEfforts(pts, it.type)) {
      const v = e.dist_m / e.time_s;
      if (SKIP_EFFORTS.has(e.key) || v > EFFORT_CAP[it.type] || v > avg * 1.5) continue;
      const cur = best.get(e.key);
      if (!cur || e.time_s < cur.time_s) best.set(e.key, { ...e, activity_id: it.id, type: it.type, date: it.date ?? null });
    }
  }
  return [...best.values()].sort((a, b) => (a.type === b.type ? a.dist_m - b.dist_m : a.type === 'Run' ? -1 : 1));
}

/**
 * yearBests / priorBests: bestEffortsAcross() output for this year's and earlier routes.
 * A PR = this year's best beats every earlier year (or there was no earlier effort).
 */
// Walking pace logged as a run (slower than 10:00/km) or a ride under 11 km/h is not a "best".
const braggable = e => (e.type === 'Run' ? e.time_s / e.dist_m <= 0.6 : e.type === 'Ride' ? e.dist_m / e.time_s >= 3 : true);
export function bests(yearBests = [], priorBests = []) {
  yearBests = yearBests.filter(braggable);
  const prior = new Map(priorBests.map(e => [e.key, e]));
  const list = yearBests.map(e => ({ ...e, pr: !prior.has(e.key) ? 'first' : e.time_s < prior.get(e.key).time_s ? 'pr' : null,
    beatBy: prior.has(e.key) ? prior.get(e.key).time_s - e.time_s : null,
    allTime: prior.has(e.key) ? { time_s: prior.get(e.key).time_s, date: prior.get(e.key).date || null } : null }));
  const prs = list.filter(e => e.pr === 'pr');
  // The card's list leads with what's new: all-time bests, then first-ever efforts, then the rest.
  const rank = e => (e.pr === 'pr' ? 0 : e.pr === 'first' && priorBests.length ? 1 : 2);
  list.sort((a, b) => rank(a) - rank(b));
  return { show: list.length > 0, list, prs, hasHistory: priorBests.length > 0 };
}

// ── Apple: steps, rings, heart, energy ───────────────────────────────────────
const yearDays = (daily, year) => Object.entries(daily || {}).filter(([d]) => d.startsWith(`${year}-`)).sort(([a], [b]) => (a < b ? -1 : 1));
export const STRIDE_M = 0.75;
export function steps(daily, year) {
  const days = yearDays(daily, year).filter(([, v]) => v.steps > 0);
  const total = sum(days, ([, v]) => v.steps);
  const best = days.reduce((m, d) => (!m || d[1].steps > m[1].steps ? d : m), null);
  const tenK = days.filter(([, v]) => v.steps >= 10000).length;
  return { show: days.length >= 30 && total >= 100000, total, days: days.length, perDay: days.length ? total / days.length : 0,
    best: best && { date: best[0], steps: best[1].steps }, tenK, marathons: (total * STRIDE_M) / 42195 };
}

export function rings(summaries, year) {
  const ys = (summaries || []).filter(s => s.date.startsWith(`${year}-`));
  const days = ringsRange(ys, `${year}-01-01`, `${year}-12-31`);
  const moveClosed = days.filter(d => d.move.closed).length;
  const allClosed = days.filter(d => d.all_closed).length;
  const st = ringStreaks(ys);
  return { show: moveClosed >= 10, moveClosed, allClosed, tracked: days.length, moveStreak: st.moveLongest || 0, allStreak: st.closeAllLongest || 0 };
}

export function heart(daily, year) {
  const days = yearDays(daily, year).filter(([, v]) => v.resting_hr > 25 && v.resting_hr < 140);
  if (days.length < 30) return { show: false };
  const avg = xs => sum(xs, ([, v]) => v.resting_hr) / xs.length;
  const n = Math.max(14, Math.floor(days.length / 6));
  const early = avg(days.slice(0, n)), late = avg(days.slice(-n));
  const lowest = days.reduce((m, d) => (!m || d[1].resting_hr < m[1].resting_hr ? d : m), null);
  return { show: true, avg: avg(days), early, late, drop: early - late, improved: early - late >= 2,
    lowest: { date: lowest[0], bpm: lowest[1].resting_hr } };
}

export const KCAL = { pizza: 2300, donut: 250, burger: 550 };
export function energy(acts, daily, year) {
  const workoutKcal = sum(acts, a => a.kcal);
  const activeKcal = sum(yearDays(daily, year), ([, v]) => v.active_kcal);
  const kcal = Math.max(workoutKcal, activeKcal);
  return { show: kcal >= 5000, kcal, source: activeKcal > workoutKcal ? 'active' : 'workouts',
    pizzas: kcal / KCAL.pizza, donuts: kcal / KCAL.donut };
}

// ── Strava: weather and gear ─────────────────────────────────────────────────
export function weather(acts) {
  const w = acts.filter(a => a.tempC != null);
  if (w.length < 5) return { show: false };
  const hot = w.reduce((m, a) => (a.tempC > m.tempC ? a : m)), cold = w.reduce((m, a) => (a.tempC < m.tempC ? a : m));
  return { show: hot.tempC - cold.tempC >= 15, hottest: hot, coldest: cold, spread: hot.tempC - cold.tempC, count: w.length };
}

export function gear(acts) {
  const by = new Map();
  for (const a of acts) if (a.gear) { const g = by.get(a.gear) || { name: a.gear, distM: 0, count: 0, type: a.type }; g.distM += a.distanceM; g.count++; by.set(a.gear, g); }
  const list = [...by.values()].sort((x, y) => y.distM - x.distM);
  return { show: !!list[0] && list[0].distM >= 50000, top: list[0] || null, list };
}

// ── Firsts ───────────────────────────────────────────────────────────────────
export function firsts(acts, all, year) {
  if (!acts.length) return { show: false };
  const sorted = [...acts].sort((a, b) => a.start - b.start);
  const first = sorted[0];
  const before = new Set(all.filter(a => a.start.getFullYear() < year).map(a => a.subType));
  const hasHistory = all.some(a => a.start.getFullYear() < year);
  const seen = new Set(), newSports = [];
  for (const a of sorted) if (hasHistory && a.subType && !before.has(a.subType) && !seen.has(a.subType)) { seen.add(a.subType); newSports.push({ name: a.subType, date: a.start }); }
  const earlyStart = first.start.getMonth() === 0 && first.start.getDate() <= 7;
  return { show: newSports.length > 0 || earlyStart, first, newSports: newSports.slice(0, 4), earlyStart };
}

// ── Explorer: areas and furthest from home ───────────────────────────────────
/** Starts grouped into ~20 km cells; home = the busiest cell's centre. */
export function areas(acts) {
  const starts = acts.filter(a => a.polyline).map(a => ({ a, p: { lat: a.polyline[0][0], lng: a.polyline[0][1] } }));
  const cells = new Map();
  for (const s of starts) { const k = `${Math.floor(s.p.lat * 5)},${Math.floor(s.p.lng * 5)}`; cells.set(k, [...(cells.get(k) || []), s]); }
  const groups = [...cells.values()].sort((x, y) => y.length - x.length);
  if (!groups.length) return { show: false, clusters: [] };
  const centre = g => ({ lat: sum(g, s => s.p.lat) / g.length, lng: sum(g, s => s.p.lng) / g.length });
  const home = centre(groups[0]);
  const far = starts.reduce((m, s) => { const d = haversine(home, s.p); return d > (m?.d || 0) ? { a: s.a, d } : m; }, null);
  return { show: groups.length >= 3, count: groups.length, home, furthest: far, clusters: groups.slice(0, 4).map(g => ({ centre: centre(g), count: g.length, polylines: g.map(s => s.a.polyline) })) };
}

export { DAY };
