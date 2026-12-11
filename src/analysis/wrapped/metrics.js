/**
 * analysis/wrapped/metrics.js
 * One pure function per Wrapped card. Input: adapter-shaped activities for ONE year
 * (see adapter.js inYear). Every function returns { show, ... }: show=false means the
 * card has nothing worth saying (a zero, an empty map, a slower pace) and the player
 * skips it or the caller substitutes. No DOM, no units: copy.js formats.
 */
import { haversine } from '../activity/streams.js';
import { closestCityPair, timeComparison, EVEREST_M } from './comparisons.js';
import { pickPersona } from './personas.js';

export const THIN_DATA = 20;
const DAY = 86400000;
const pt = ([lat, lng]) => ({ lat, lng });

export const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayIndex = (d, year) => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(year, 0, 1)) / DAY);
const daysInYear = y => Math.round((new Date(y + 1, 0, 1) - new Date(y, 0, 1)) / DAY);

/** Days covered so far: the whole year, or up to `now` while the year is in progress. */
export function daysCovered(year, now = new Date()) {
  if (now.getFullYear() !== year) return daysInYear(year);
  return dayIndex(now, year) + 1;
}

// ── 1 Intro ──────────────────────────────────────────────────────────────────
export function intro(acts, year, now = new Date()) {
  const perDay = new Array(daysInYear(year)).fill(0);
  for (const a of acts) { const i = dayIndex(a.start, year); if (i >= 0 && i < perDay.length) perDay[i] += a.durationSec / 60; }
  const activeDays = perDay.filter(m => m > 0).length;
  const days = daysCovered(year, now);
  return { show: activeDays > 0, activeDays, days, inProgress: days < perDay.length, perDay, count: acts.length };
}

// ── 2 Distance ───────────────────────────────────────────────────────────────
export function distance(acts) {
  const totalM = acts.reduce((s, a) => s + a.distanceM, 0);
  return { show: totalM >= 5000, totalM, comparison: closestCityPair(totalM / 1000) };
}

// ── 3 Time ───────────────────────────────────────────────────────────────────
export function time(acts) {
  const totalSec = acts.reduce((s, a) => s + a.durationSec, 0);
  const hours = totalSec / 3600;
  return { show: hours >= 1, totalSec, hours, comparison: timeComparison(hours) };
}

// ── 4 Sport mix ──────────────────────────────────────────────────────────────
export const GENRES = {
  Run: 'Long-Distance Runner', Ride: 'Road Rider', Walk: 'Neighborhood Wanderer', Hike: 'Trail Seeker',
  Swim: 'Lane Lover', Strength: 'Iron Worker', Other: 'Free Spirit',
};
export function mix(acts) {
  const by = new Map();
  for (const a of acts) {
    const b = by.get(a.type) || { type: a.type, count: 0, sec: 0, distM: 0 };
    b.count++; b.sec += a.durationSec; b.distM += a.distanceM; by.set(a.type, b);
  }
  const totalSec = acts.reduce((s, a) => s + a.durationSec, 0) || 1;
  const types = [...by.values()]
    .map(b => ({ ...b, shareCount: b.count / acts.length, shareTime: b.sec / totalSec }))
    .sort((a, b) => b.shareTime - a.shareTime || b.count - a.count);
  // "52% Other" says nothing: headline the biggest named sport when there is one.
  const top = types.find(t => t.type !== 'Other') || types[0] || null;
  return { show: acts.length >= 2 && !!top, types, top, genre: top ? GENRES[top.type] : null };
}

// ── 5 Map + anthem route ─────────────────────────────────────────────────────
/**
 * Clusters routes whose start AND end are within `radius` m of the cluster's first
 * route and whose distance is within ±tol. Anthem = biggest cluster (≥ minCount).
 */
export function anthemRoute(acts, { radius = 200, tol = 0.10, minCount = 3 } = {}) {
  const clusters = [];
  for (const a of acts) {
    if (!a.polyline || !(a.distanceM > 0)) continue;
    const s = pt(a.polyline[0]), e = pt(a.polyline.at(-1));
    const c = clusters.find(c => haversine(c.s, s) <= radius && haversine(c.e, e) <= radius
      && Math.abs(a.distanceM - c.distanceM) <= tol * c.distanceM);
    if (c) c.members.push(a); else clusters.push({ s, e, distanceM: a.distanceM, members: [a] });
  }
  clusters.sort((a, b) => b.members.length - a.members.length);
  const best = clusters[0];
  if (!best || best.members.length < minCount) return null;
  const rep = best.members.reduce((m, a) => (a.polyline.length > m.polyline.length ? a : m));
  const types = best.members.map(a => a.type);
  return { count: best.members.length, distanceM: best.distanceM, polyline: rep.polyline,
    type: types.sort((x, y) => types.filter(t => t === y).length - types.filter(t => t === x).length)[0] };
}
/**
 * The routes worth framing together: those starting within `km` of the densest 0.2° cell.
 * Fitting every route would open on a continent for anyone who travelled.
 */
export function focusRoutes(routes, km = 15) {
  if (!routes.length) return [];
  const cells = new Map();
  for (const r of routes) {
    const k = `${Math.floor(r.polyline[0][0] * 5)},${Math.floor(r.polyline[0][1] * 5)}`;
    cells.set(k, [...(cells.get(k) || []), r]);
  }
  const dense = [...cells.values()].sort((a, b) => b.length - a.length)[0];
  const c = { lat: dense.reduce((s, r) => s + r.polyline[0][0], 0) / dense.length, lng: dense.reduce((s, r) => s + r.polyline[0][1], 0) / dense.length };
  return routes.filter(r => haversine(c, pt(r.polyline[0])) <= km * 1000);
}
export function map(acts) {
  const routes = acts.filter(a => a.polyline).map(a => ({ type: a.type, polyline: a.polyline }));
  return { show: routes.length >= 1, routes, focus: focusRoutes(routes), anthem: anthemRoute(acts) };
}

// ── 6 Peaks ──────────────────────────────────────────────────────────────────
export function peaks(acts) {
  const longest = acts.reduce((m, a) => (!m || a.durationSec > m.durationSec ? a : m), null);
  const runs = acts.filter(a => a.type === 'Run' && a.distanceM >= 3000 && a.durationSec > 0);
  const fastest = runs.reduce((m, a) => (!m || a.durationSec / a.distanceM < m.durationSec / m.distanceM ? a : m), null);
  const climb = acts.reduce((m, a) => (a.elevGainM > (m?.elevGainM || 0) ? a : m), null);
  const totalElevM = acts.reduce((s, a) => s + a.elevGainM, 0);
  const out = {
    longest: longest && longest.durationSec >= 600 ? longest : null,
    fastest: fastest ? { activity: fastest, secPerM: fastest.durationSec / fastest.distanceM } : null,
    biggestClimb: climb && climb.elevGainM >= 30 ? climb : null,
    totalElevM,
    everests: totalElevM / EVEREST_M,
  };
  out.show = !!(out.longest || out.fastest || out.biggestClimb);
  return out;
}

// ── 7 Habits ─────────────────────────────────────────────────────────────────
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export function hourBucket(h) {
  if (h >= 4 && h < 7) return 'dawn';
  if (h >= 7 && h < 11) return 'morning';
  if (h >= 11 && h < 15) return 'midday';
  if (h >= 15 && h < 20) return 'evening';
  return 'night';
}
export function longestStreak(acts) {
  const days = [...new Set(acts.map(a => dayKey(a.start)))].sort();
  let best = 0, run = 0, prev = null;
  for (const k of days) {
    const d = new Date(`${k}T12:00:00`);
    run = prev && Math.round((d - prev) / DAY) === 1 ? run + 1 : 1;
    if (run > best) best = run;
    prev = d;
  }
  return best;
}
const argmax = counts => Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
export function habits(acts) {
  const wd = {}, hb = {};
  for (const a of acts) {
    const w = WEEKDAYS[a.start.getDay()]; wd[w] = (wd[w] || 0) + 1;
    const b = hourBucket(a.start.getHours()); hb[b] = (hb[b] || 0) + 1;
  }
  const [weekday, weekdayCount] = argmax(wd) || [];
  const [bucket, bucketCount] = argmax(hb) || [];
  const streak = longestStreak(acts);
  return { show: acts.length >= 5, weekday, weekdayCount, bucket, bucketShare: acts.length ? bucketCount / acts.length : 0,
    weekdayCounts: WEEKDAYS.map(w => wd[w] || 0), streak };
}

// ── 8 Progress (falls back to consistency) ───────────────────────────────────
const ENDURANCE = ['Run', 'Ride', 'Walk', 'Hike', 'Swim'];
const median = xs => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export function weeksActive(acts, year, now = new Date()) {
  const weeks = new Set(acts.map(a => Math.floor(dayIndex(a.start, year) / 7)));
  return { active: weeks.size, total: Math.ceil(daysCovered(year, now) / 7) };
}

export function progress(acts, year, now = new Date(), { minEach = 3, minChange = 0.03 } = {}) {
  const counts = {};
  for (const a of acts) if (ENDURANCE.includes(a.type) && a.distanceM > 0) counts[a.type] = (counts[a.type] || 0) + 1;
  const sport = argmax(counts)?.[0];
  let pace = null;
  if (sport) {
    let pool = acts.filter(a => a.type === sport && a.distanceM >= 1000 && a.durationSec > 0);
    let early = pool.filter(a => a.start.getMonth() <= 1);
    let late = pool.filter(a => a.start.getMonth() >= 10);
    let byHR = false;
    // Similar effort: keep the workouts near the median HR of both windows, when enough have HR.
    const hrE = early.filter(a => a.avgHR), hrL = late.filter(a => a.avgHR);
    if (hrE.length >= minEach && hrL.length >= minEach) {
      const mid = median([...hrE, ...hrL].map(a => a.avgHR));
      const e2 = hrE.filter(a => Math.abs(a.avgHR - mid) <= 8), l2 = hrL.filter(a => Math.abs(a.avgHR - mid) <= 8);
      if (e2.length >= minEach && l2.length >= minEach) { early = e2; late = l2; byHR = true; }
    }
    if (early.length >= minEach && late.length >= minEach) {
      const p = xs => xs.reduce((s, a) => s + a.durationSec, 0) / xs.reduce((s, a) => s + a.distanceM, 0);
      const before = p(early), after = p(late);
      const change = (before - after) / before; // >0 = faster
      if (change >= minChange) pace = { sport, before, after, change, byHR };
    }
  }
  const w = weeksActive(acts, year, now);
  const consistency = w.active >= 4 && w.active / Math.max(1, w.total) >= 0.5 ? { weeksActive: w.active, weeksTotal: w.total, share: w.active / w.total } : null;
  return { show: !!(pace || consistency), kind: pace ? 'pace' : 'consistency', pace, consistency };
}

// ── 9 Persona ────────────────────────────────────────────────────────────────
export function personaStats(acts, year, now = new Date()) {
  const m = mix(acts), h = habits(acts), i = intro(acts, year, now), w = weeksActive(acts, year, now);
  const weekend = acts.filter(a => [0, 6].includes(a.start.getDay())).length;
  const weeks = Math.max(1, i.days / 7);
  return {
    count: acts.length,
    perWeek: acts.length / weeks,
    kmPerWeek: acts.reduce((s, a) => s + a.distanceM, 0) / 1000 / weeks,
    hoursPerWeek: acts.reduce((s, a) => s + a.durationSec, 0) / 3600 / weeks,
    weeksActiveShare: w.active / Math.max(1, w.total),
    streak: h.streak,
    typesUsed: m.types.filter(t => t.shareCount >= 0.08).length,
    topShare: m.top ? m.top.shareTime : 0,
    dawnShare: acts.filter(a => ['dawn', 'morning'].includes(hourBucket(a.start.getHours())) && a.start.getHours() < 8).length / Math.max(1, acts.length),
    nightShare: acts.filter(a => hourBucket(a.start.getHours()) === 'night').length / Math.max(1, acts.length),
    weekendShare: weekend / Math.max(1, acts.length),
    uniqueAreas: new Set(acts.filter(a => a.polyline).map(a => `${a.polyline[0][0].toFixed(1)},${a.polyline[0][1].toFixed(1)}`)).size,
  };
}
export function persona(acts, year, now = new Date()) {
  if (acts.length < THIN_DATA) return { show: false };
  const stats = personaStats(acts, year, now);
  return { show: true, stats, ...pickPersona(stats) };
}

// ── 10 Summary + the whole deck ──────────────────────────────────────────────
export function wrappedDeck(acts, year, now = new Date()) {
  const cards = {
    intro: intro(acts, year, now), distance: distance(acts), time: time(acts), mix: mix(acts), map: map(acts),
    peaks: peaks(acts), habits: habits(acts), progress: progress(acts, year, now), persona: persona(acts, year, now),
  };
  const top = [];
  if (cards.distance.show) top.push({ key: 'distance', value: cards.distance.totalM });
  if (cards.time.show) top.push({ key: 'hours', value: cards.time.hours });
  if (cards.intro.show) top.push({ key: 'activeDays', value: cards.intro.activeDays });
  if (cards.peaks.totalElevM >= 100) top.push({ key: 'elevation', value: cards.peaks.totalElevM });
  if (cards.habits.streak >= 2) top.push({ key: 'streak', value: cards.habits.streak });
  if (top.length < 5 && acts.length) top.push({ key: 'count', value: acts.length });
  if (top.length < 5 && cards.mix.top) top.push({ key: 'topType', value: cards.mix.top.type });
  cards.summary = { show: acts.length > 0, top: top.slice(0, 5), thumb: cards.map.anthem?.polyline || null, routes: cards.map.routes };
  return { year, count: acts.length, thin: acts.length < THIN_DATA, cards };
}
