import test from 'node:test';
import assert from 'node:assert/strict';
import { toWrapped, wrappedType, inYear, defaultYear, trimEnds } from '../../../src/analysis/wrapped/adapter.js';
import { closestCityPair, timeComparison } from '../../../src/analysis/wrapped/comparisons.js';
import * as M from '../../../src/analysis/wrapped/metrics.js';
import { pickPersona, PERSONAS } from '../../../src/analysis/wrapped/personas.js';
import { cardCopy, summaryLines } from '../../../src/analysis/wrapped/copy.js';

const D = 1 / 111320; // degrees latitude per metre
const line = (lat0, lng0, metres, n = 50) => Array.from({ length: n + 1 }, (_, i) => [lat0 + (metres * i / n) * D, lng0]);
let seq = 0;
const w = (start, type = 'Run', distanceM = 5000, durationSec = 1800, extra = {}) =>
  ({ id: `w${++seq}`, source: 'strava', type, start, durationSec, distanceM, elevGainM: 0, avgHR: null, polyline: null, ...extra });

test('adapter maps model v2 and Strength from sub-type', () => {
  const a = toWrapped({ id: 1, source: 'apple', type: 'Other', sub_type: 'Functional Strength Training', date: '2026-03-01T10:00:00Z',
    distance_m: 0, duration_s: 3000, moving_s: 2700, elevation_gain_m: null, avg_heart_rate: 130, route_points: null });
  assert.equal(a.type, 'Strength'); assert.equal(a.durationSec, 2700); assert.ok(a.start instanceof Date); assert.equal(a.polyline, null);
  assert.equal(wrappedType({ type: 'Ride' }), 'Ride');
  assert.equal(wrappedType({ type: 'Other', sub_type: 'Yoga' }), 'Other');
  const both = toWrapped({ id: 2, source: 'strava', sources: ['strava', 'apple'], type: 'Run', date: new Date(), route_points: [{ lat: 1, lng: 1 }, { lat: 1.01, lng: 1 }] });
  assert.equal(both.source, 'both'); assert.equal(both.polyline.length, 2);
});

test('inYear / defaultYear', () => {
  const acts = [w(new Date(2025, 5, 1)), w(new Date(2024, 1, 1)), { ...w(new Date(2025, 1, 1)), merged_into: 'x' }];
  assert.equal(inYear(acts, 2025).length, 1);
  assert.equal(defaultYear(acts, new Date(2026, 5, 1)), 2025);
  assert.equal(defaultYear([w(new Date(2026, 0, 2))], new Date(2026, 5, 1)), 2026);
});

test('trimEnds drops 300 m at each end, null when too short', () => {
  const p = line(40, -84, 2000, 100); // 20 m spacing
  const t = trimEnds(p, 300);
  assert.ok(Math.abs(t.length - 71) <= 2);
  assert.ok((t[0][0] - 40) / D >= 299);
  assert.equal(trimEnds(line(40, -84, 500), 300), null);
});

test('closestCityPair and timeComparison', () => {
  const c = closestCityPair(344);
  assert.ok(c && c.error < 0.05);
  const cbus = closestCityPair(172 * 4);
  assert.ok(cbus.times <= 4);
  assert.equal(closestCityPair(2), null);
  assert.deepEqual(timeComparison(50), { kind: 'days', value: 2 });
  assert.deepEqual(timeComparison(5), { kind: 'movies', value: 2 });
  assert.equal(timeComparison(0), null);
});

test('intro: active days and per-day strip', () => {
  const acts = [w(new Date(2025, 0, 1, 8)), w(new Date(2025, 0, 1, 18)), w(new Date(2025, 11, 31, 9))];
  const r = M.intro(acts, 2025, new Date(2026, 1, 1));
  assert.equal(r.activeDays, 2); assert.equal(r.days, 365); assert.equal(r.perDay.length, 365);
  assert.equal(r.perDay[0], 60); assert.equal(r.perDay[364], 30); assert.equal(r.inProgress, false);
  const p = M.intro(acts.slice(0, 1), 2025, new Date(2025, 0, 10));
  assert.equal(p.days, 10); assert.equal(p.inProgress, true);
  assert.equal(M.intro([], 2025).show, false);
});

test('distance and time hide tiny totals', () => {
  assert.equal(M.distance([w(new Date(2025, 0, 1), 'Run', 3000)]).show, false);
  const d = M.distance([w(new Date(2025, 0, 1), 'Run', 344000)]);
  assert.ok(d.show && d.comparison);
  assert.equal(M.time([w(new Date(2025, 0, 1), 'Run', 0, 1200)]).show, false);
  assert.equal(M.time([w(new Date(2025, 0, 1), 'Run', 0, 7200)]).hours, 2);
});

test('mix: shares by time and genre', () => {
  const r = M.mix([w(new Date(2025, 0, 1), 'Run', 5000, 3000), w(new Date(2025, 0, 2), 'Ride', 20000, 1000), w(new Date(2025, 0, 3), 'Run', 5000, 0)]);
  assert.equal(r.top.type, 'Run'); assert.equal(r.top.shareTime, 0.75); assert.equal(r.genre, M.GENRES.Run);
  assert.equal(M.mix([w(new Date())]).show, false);
});

test('anthem route clusters by start/end and ±10% distance', () => {
  const outBack = d => { const l = line(39.1, -84.5, d / 2); return [...l, ...l.slice().reverse()]; };
  const loop = d => w(new Date(2025, 2, 1), 'Run', d, 1800, { polyline: outBack(d) });
  const acts = [loop(5000), loop(5200), loop(4700), loop(9000), w(new Date(2025, 2, 1), 'Run', 5000, 1800, { polyline: line(39.2, -84.5, 5000) })];
  const a = M.anthemRoute(acts);
  assert.equal(a.count, 3); assert.equal(a.distanceM, 5000);
  assert.equal(M.anthemRoute(acts.slice(3)), null);
  const m = M.map(acts); assert.equal(m.routes.length, 5); assert.ok(m.show); assert.equal(m.focus.length, 4);   // the 39.2° route starts 11 km away
  const trip = { type: 'Run', polyline: line(48.85, 2.35, 5000) };   // one run in Paris
  assert.equal(M.focusRoutes([...m.routes, trip]).length, 4);
});

test('peaks: fastest run needs ≥3 km, everests', () => {
  const acts = [w(new Date(2025, 0, 1), 'Run', 2000, 400), w(new Date(2025, 0, 2), 'Run', 5000, 1500, { elevGainM: 4424.5 }),
    w(new Date(2025, 0, 3), 'Ride', 50000, 7200, { elevGainM: 4424.5 })];
  const p = M.peaks(acts);
  assert.equal(p.fastest.activity.distanceM, 5000); assert.equal(p.longest.type, 'Ride'); assert.equal(p.everests, 1);
  assert.equal(M.peaks([w(new Date(), 'Swim', 0, 60)]).show, false);
});

test('habits: weekday, hour bucket, streak', () => {
  assert.equal(M.hourBucket(5), 'dawn'); assert.equal(M.hourBucket(8), 'morning'); assert.equal(M.hourBucket(12), 'midday');
  assert.equal(M.hourBucket(18), 'evening'); assert.equal(M.hourBucket(23), 'night'); assert.equal(M.hourBucket(2), 'night');
  // Mon 2025-03-03..Fri 03-07 + Mon 03-10
  const acts = [3, 4, 5, 6, 7, 10].map(d => w(new Date(2025, 2, d, 6)));
  const h = M.habits(acts);
  assert.equal(h.streak, 5); assert.equal(h.weekday, 'Monday'); assert.equal(h.bucket, 'dawn'); assert.equal(h.show, true);
  assert.equal(M.longestStreak([w(new Date(2025, 2, 30, 23)), w(new Date(2025, 2, 31, 1))]), 2); // across DST
});

test('progress: pace improvement, HR banding, and consistency fallback', () => {
  const runs = [];
  for (let i = 0; i < 4; i++) runs.push(w(new Date(2025, 0, 5 + i * 7), 'Run', 5000, 1800));
  for (let i = 0; i < 4; i++) runs.push(w(new Date(2025, 10, 2 + i * 7), 'Run', 5000, 1620));
  const p = M.progress(runs, 2025, new Date(2026, 0, 2));
  assert.equal(p.kind, 'pace'); assert.ok(Math.abs(p.pace.change - 0.1) < 1e-9); assert.equal(p.pace.byHR, false);
  // Slower late in the year → no pace brag, consistency instead.
  const slower = runs.map((a, i) => ({ ...a, durationSec: i < 4 ? 1620 : 1800 }));
  assert.equal(M.progress(slower, 2025, new Date(2026, 0, 2)).show, false);       // 8 of 53 weeks: nothing to brag about
  const weekly = [...slower, ...Array.from({ length: 40 }, (_, k) => w(new Date(2025, 0, 5 + k * 7), 'Walk', 2000, 1200))];
  const s = M.progress(weekly, 2025, new Date(2026, 0, 2));
  assert.equal(s.kind, 'consistency'); assert.ok(s.consistency.share >= 0.5);
  const hr = runs.map(a => ({ ...a, avgHR: 150 }));
  assert.equal(M.progress(hr, 2025, new Date(2026, 0, 2)).pace.byHR, true);
  assert.equal(M.progress(runs.slice(0, 2), 2025, new Date(2026, 0, 2)).show, false);
});

test('personas: first matching rule wins, fallback always matches', () => {
  const base = { count: 50, perWeek: 2, kmPerWeek: 10, hoursPerWeek: 3, weeksActiveShare: 0.7, streak: 3, typesUsed: 1,
    topShare: 0.9, dawnShare: 0.1, nightShare: 0.1, weekendShare: 0.3, uniqueAreas: 1, longestHours: 1, secondHalfRatio: 1 };
  assert.equal(pickPersona(base).id, 'steady-eddie');
  assert.equal(pickPersona({ ...base, streak: 20, dawnShare: 0.9 }).id, 'streak-keeper');
  assert.equal(pickPersona({ ...base, dawnShare: 0.5 }).id, 'dawn-patroller');
  assert.equal(pickPersona({ ...base, kmPerWeek: 50 }).id, 'mileage-monk');
  assert.equal(pickPersona({ ...base, weekendShare: 0.6 }).id, 'weekend-warrior');
  assert.equal(pickPersona({ ...base, typesUsed: 4 }).id, 'all-rounder');
  assert.equal(pickPersona({ ...base, secondHalfRatio: 2 }).id, 'comeback-kid');
  assert.equal(pickPersona({ ...base, longestHours: 4, hoursPerWeek: 5 }).id, 'long-hauler');
  assert.ok(PERSONAS.length >= 6 && PERSONAS.length <= 10);
});

test('deck: thin data hides persona, copy never shows a zero', () => {
  const few = [1, 2, 3].map(d => w(new Date(2025, 0, d, 7), 'Walk', 3000, 1800));
  const deck = M.wrappedDeck(few, 2025, new Date(2026, 0, 1));
  assert.equal(deck.thin, true); assert.equal(deck.cards.persona.show, false);
  const cards = cardCopy(deck);
  assert.ok(!cards.some(c => c.key === 'persona'));
  for (const c of cards) { assert.ok(c.big && c.big !== '0', `${c.key}: ${c.big}`); assert.ok(c.lines.length <= 2); }
  assert.ok(cards.some(c => c.key === 'distance')); // 9 km total still earns the card
});

test('deck: full year tells the story in order, with Top 5 lists and a summary', () => {
  const acts = [];
  for (let d = 0; d < 300; d += 3) {
    const start = new Date(2025, 0, 1 + d, 6);
    acts.push(w(start, d % 9 ? 'Run' : 'Ride', d % 9 ? 8000 : 30000, d % 9 ? 2400 - d : 3600,
      { elevGainM: 120, polyline: line(39.1, -84.5, d % 9 ? 8000 : 30000) }));
  }
  const deck = M.wrappedDeck(acts, 2025, new Date(2026, 0, 2));
  const cards = cardCopy(deck, 'metric');
  const keys = cards.map(c => c.key);
  assert.deepEqual(keys, ['intro', 'distance', 'time', 'topSports', 'dive-Run', 'map', 'routines', 'topTimes', 'topMonths', 'topDays', 'topWorkouts', 'rec-0', 'rec-1', 'peaks', 'progress', 'persona', 'summary']);
  assert.equal(summaryLines(deck).length, 5);
  assert.equal(cards.find(c => c.key === 'distance').lead, 'You covered'); // rides carry most of the distance, so no sport verb
  const sports = cards.find(c => c.key === 'topSports');
  assert.equal(sports.kind, 'list'); assert.deepEqual(sports.items.map(i => i.name), ['Running', 'Cycling']);
  assert.match(cards.find(c => c.key === 'topTimes').items[0].name, /early mornings$/);
});

test('card palettes: text passes WCAG AA (4.5:1) on every card background', async () => {
  const { CARD_COLORS } = await import('../../../src/analysis/wrapped/copy.js');
  const lum = hex => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const [key, c] of Object.entries(CARD_COLORS)) assert.ok(ratio(c.fg, c.bg) >= 4.5, `${key}: ${ratio(c.fg, c.bg).toFixed(2)}`);
});

test('mix headlines a named sport over Other; weak consistency is not bragged about', () => {
  const r = M.mix([w(new Date(2025, 0, 1), 'Other', 0, 5000), w(new Date(2025, 0, 2), 'Run', 5000, 1000)]);
  assert.equal(r.top.type, 'Run');
  const sparse = [0, 1, 2, 3, 4].map(k => w(new Date(2025, k * 2, 3)));   // 5 of 52 weeks
  assert.equal(M.progress(sparse, 2025, new Date(2026, 0, 2)).show, false);
});
