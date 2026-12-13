/**
 * analysis/wrapped/metrics.js
 * One pure function per Wrapped card. Input: adapter-shaped activities for ONE year
 * (see adapter.js inYear). Every function returns { show, ... }: show=false means the
 * card has nothing worth saying (a zero, an empty map, a slower pace) and the player
 * skips it or the caller substitutes. No DOM, no units: copy.js formats.
 */
import { haversine } from '../activity/streams.js';
import { closestCityPair, timeComparison, EVEREST_M } from './comparisons.js';
import { pickPersona, rankPersonas } from './personas.js';
import * as X from './details.js';
import * as T from './tops.js';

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
export const EARTH_KM = 40075;
const CINCY = { lat: 39.1, lng: -84.51 };
export function distance(acts, home = null) {
  const totalM = acts.reduce((s, a) => s + a.distanceM, 0);
  const nearCincy = !!home && haversine(home, CINCY) <= 150000;
  return { show: totalM >= 5000, totalM, comparison: closestCityPair(totalM / 1000, { prefer: nearCincy ? 'Cincinnati' : null }),
    earthPct: totalM / 1000 >= 2000 ? (totalM / 1000) / EARTH_KM : null };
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
 * The routes worth framing together: those starting within `km` of the busiest start
 * (the start with the most other starts within `km`). Fitting every route would open on a
 * continent for anyone who travelled, or on specks for short routes spread over towns.
 */
export function focusRoutes(routes, km = 8) {
  if (routes.length < 3) return routes;
  const starts = routes.map(r => pt(r.polyline[0]));
  const sample = starts.length > 400 ? starts.filter((_, i) => i % Math.ceil(starts.length / 400) === 0) : starts;
  let best = sample[0], bestN = -1;
  for (const c of sample) {
    let n = 0;
    for (const s of starts) if (haversine(c, s) <= km * 1000) n++;
    if (n > bestN) { bestN = n; best = c; }
  }
  return routes.filter((r, i) => haversine(best, starts[i]) <= km * 1000);
}
export function map(acts) {
  const routes = acts.filter(a => a.polyline).map(a => ({ type: a.type, polyline: a.polyline, start: a.start }));
  const focus = focusRoutes(routes);
  const ar = X.areas(acts);
  // Mostly away from one place: small multiples of the busiest areas read better than specks.
  const multiples = ar.clusters && ar.clusters.length >= 2 && focus.length < routes.length * 0.6 ? ar.clusters.filter(c => c.count >= 2).slice(0, 4) : null;
  return { show: routes.length >= 1, routes, focus, multiples: multiples && multiples.length >= 2 ? multiples : null, anthem: anthemRoute(acts), home: ar.home || null };
}

// ── 6 Peaks ──────────────────────────────────────────────────────────────────
export function peaks(acts) {
  const longest = acts.reduce((m, a) => (!m || a.durationSec > m.durationSec ? a : m), null);
  // Slower than 10:00/km (0.6 s/m) is a walk logged as a run, not a "fastest" anything.
  const runs = acts.filter(a => a.type === 'Run' && a.distanceM >= 3000 && a.durationSec > 0 && a.durationSec / a.distanceM <= 0.6);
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
    longestHours: acts.reduce((m, a) => Math.max(m, a.durationSec), 0) / 3600,
    secondHalfRatio: (() => { const h1 = acts.filter(a => a.start.getMonth() < 6).length, h2 = acts.length - h1; return h1 >= 3 ? h2 / h1 : 0; })(),
    uniqueAreas: new Set(acts.filter(a => a.polyline).map(a => `${a.polyline[0][0].toFixed(1)},${a.polyline[0][1].toFixed(1)}`)).size,
  };
}
export function persona(acts, year, now = new Date()) {
  if (acts.length < THIN_DATA) return { show: false };
  const stats = personaStats(acts, year, now);
  const ranked = rankPersonas(stats);
  return { show: true, stats, ...ranked[0], runnerUp: ranked[1] || null };
}

// ── 10 Summary + the whole deck ──────────────────────────────────────────────
/**
 * The whole recap. extras: { all (every adapter activity, for year-over-year and firsts),
 * daily (Apple daily_by_day), summaries (Apple ring summaries), efforts: {year, prior} }.
 */
export function wrappedDeck(acts, year, now = new Date(), extras = {}) {
  const { all = acts, daily = null, summaries = null, efforts = null, nearest = null } = extras;
  const mapCard = map(acts);
  const cards = {
    intro: intro(acts, year, now), distance: distance(acts, mapCard.home), time: time(acts), mix: mix(acts), map: mapCard,
    peaks: peaks(acts), habits: habits(acts), progress: progress(acts, year, now), persona: persona(acts, year, now),
    yoy: X.yearOverYear(all, year, now), months: X.months(acts), bigDays: X.bigDays(acts),
    dives: X.sportDives(acts), bests: X.bests(efforts?.year, efforts?.prior),
    steps: X.steps(daily, year), rings: X.rings(summaries, year), heart: X.heart(daily, year),
    energy: X.energy(acts, daily, year), weather: X.weather(acts), gear: X.gear(acts),
    firsts: X.firsts(acts, all, year), areas: X.areas(acts),
    topSports: T.topSports(acts, 10), topPlaces: T.topPlaces(acts, nearest, 10), topTimes: T.topTimes(acts), topRoutes: T.topRoutes(acts, nearest), routines: T.routines(acts, nearest),
    topDays: T.topDays(acts), records: T.sportRecords(acts, all, year), topWorkouts: T.topWorkouts(acts), topMonths: T.topMonths(acts),
  };
  cards.anthem = { show: !!mapCard.anthem, ...(mapCard.anthem || {}) };
  const top = [];
  if (cards.distance.show) top.push({ key: 'distance', value: cards.distance.totalM });
  if (cards.time.show) top.push({ key: 'hours', value: cards.time.hours });
  if (cards.intro.show) top.push({ key: 'activeDays', value: cards.intro.activeDays });
  if (cards.peaks.totalElevM >= 100) top.push({ key: 'elevation', value: cards.peaks.totalElevM });
  if (cards.habits.streak >= 2) top.push({ key: 'streak', value: cards.habits.streak });
  if (top.length < 5 && cards.bests.prs?.length) top.push({ key: 'prs', value: cards.bests.prs.length });
  if (top.length < 5 && cards.steps.show) top.push({ key: 'steps', value: cards.steps.total });
  if (top.length < 5 && acts.length) top.push({ key: 'count', value: acts.length });
  if (top.length < 5 && cards.mix.top) top.push({ key: 'topType', value: cards.mix.top.type });
  cards.summary = { show: acts.length > 0, top: top.slice(0, 5), sports: cards.topSports.items.slice(0, 5), places: cards.topPlaces.items.slice(0, 5), thumb: mapCard.anthem?.polyline || null, routes: mapCard.routes };
  return { year, count: acts.length, thin: acts.length < THIN_DATA, cards };
}
