import test from 'node:test';
import assert from 'node:assert/strict';
import * as X from '../../../src/analysis/wrapped/details.js';
import { wrappedDeck } from '../../../src/analysis/wrapped/metrics.js';
import { cardCopy, order, MAX_CARDS } from '../../../src/analysis/wrapped/copy.js';

let seq = 0;
const w = (start, type = 'Run', distanceM = 5000, durationSec = 1800, extra = {}) =>
  ({ id: `d${++seq}`, source: 'strava', type, subType: type, start, durationSec, distanceM, elevGainM: 0, avgHR: null, polyline: null, kcal: null, tempC: null, gear: null, ...extra });
const D = 1 / 111320;
const line = (lat, lng, m) => Array.from({ length: 11 }, (_, i) => [lat + (m * i / 10) * D, lng]);

test('yearOverYear reports only measures that went up ≥5%, same dates while in progress', () => {
  const prev = Array.from({ length: 12 }, (_, i) => w(new Date(2024, i, 10), 'Run', 5000, 1800));
  const cur = Array.from({ length: 12 }, (_, i) => w(new Date(2025, i, 10), 'Run', 6000, 1700));
  const r = X.yearOverYear([...prev, ...cur], 2025, new Date(2026, 0, 5));
  assert.equal(r.show, true); assert.deepEqual(r.ups.map(u => u.key), ['distM']); assert.ok(Math.abs(r.ups[0].pct - 0.2) < 1e-9);
  assert.equal(X.yearOverYear([...prev, ...cur.map(a => ({ ...a, distanceM: 4000 }))], 2025, new Date(2026, 0, 5)).show, false);
  // In progress (June): only Jan–Jun of 2024 counts.
  const prev2 = Array.from({ length: 24 }, (_, i) => w(new Date(2024, i % 12, 5), 'Run', 5000, 1800));
  const r2 = X.yearOverYear([...prev2, ...cur.slice(0, 6), ...cur.slice(0, 6)], 2025, new Date(2025, 5, 15));
  assert.equal(r2.sameRange, true); assert.equal(r2.show, true);   // 12 Jan–Jun 2025 runs of 6 km vs 12 of 5 km; Jul–Dec 2024 ignored
  assert.equal(X.yearOverYear(cur, 2025).show, false);
});

test('months and bigDays', () => {
  const acts = [w(new Date(2025, 0, 3), 'Run', 5000, 1800), w(new Date(2025, 4, 3, 7), 'Ride', 40000, 5400), w(new Date(2025, 4, 3, 18), 'Run', 5000, 1800), w(new Date(2025, 8, 1))];
  const m = X.months(acts);
  assert.equal(m.best.name, 'May'); assert.equal(m.activeMonths, 3); assert.equal(m.show, true);
  const b = X.bigDays(acts);
  assert.equal(b.day.key, '2025-05-03'); assert.equal(b.day.count, 2); assert.equal(b.show, true);
  assert.equal(X.bigDays([w(new Date(2025, 0, 1), 'Walk', 2000, 1200)]).show, false);
});

test('sportDives: sports with ≥10 activities, pace for runs, speed for rides, top 3', () => {
  const acts = [
    ...Array.from({ length: 10 }, (_, i) => w(new Date(2025, 0, 1 + i), 'Run', 5000, 1500 + i)),
    ...Array.from({ length: 12 }, (_, i) => w(new Date(2025, 1, 1 + i), 'Ride', 30000, 3600)),
    ...Array.from({ length: 4 }, (_, i) => w(new Date(2025, 2, 1 + i), 'Swim', 1000, 1800)),
    ...Array.from({ length: 20 }, (_, i) => w(new Date(2025, 3, 1 + i), 'Other', 0, 3600)),
  ];
  const d = X.sportDives(acts);
  assert.deepEqual(d.map(x => x.type), ['Ride', 'Run']);
  assert.ok(Math.abs(d[0].speedMps - 30000 / 3600) < 1e-9); assert.equal(d[0].paceSecPerM, null);
  assert.ok(d[1].paceSecPerM > 0.3 && d[1].paceSecPerM < 0.31);
});

test('bests: PR only when this year beats every earlier year', () => {
  const y = [{ key: '5k', label: '5 km', time_s: 1400, dist_m: 5000, type: 'Run' }, { key: '10k', label: '10 km', time_s: 3100, dist_m: 10000, type: 'Run' },
    { key: '1k', label: '1 km', time_s: 250, dist_m: 1000, type: 'Run' }, { key: '1mi', label: '1 mile', time_s: 1000, dist_m: 1609, type: 'Run' }];  // 1 mile at walking pace: dropped
  const p = [{ key: '5k', time_s: 1450 }, { key: '10k', time_s: 3000 }];
  const r = X.bests(y, p);
  assert.deepEqual(r.list.map(e => e.pr), ['pr', 'first', null]);   // PRs first, then first-ever efforts assert.equal(r.prs.length, 1); assert.equal(r.prs[0].beatBy, 50);
  assert.equal(X.bests([], []).show, false);
});

test('steps, heart, energy from Apple daily data', () => {
  const daily = {};
  for (let i = 0; i < 60; i++) {
    const d = new Date(2025, 0, 1 + i); const k = `2025-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    daily[k] = { steps: 8000 + (i === 10 ? 12000 : 0), active_kcal: 500, resting_hr: i < 30 ? 60 : 55 };
  }
  daily['2024-12-31'] = { steps: 99999, active_kcal: 9999, resting_hr: 40 };
  const s = X.steps(daily, 2025);
  assert.equal(s.total, 60 * 8000 + 12000); assert.equal(s.best.steps, 20000); assert.equal(s.tenK, 1); assert.equal(s.show, true);
  assert.ok(Math.abs(s.marathons - s.total * 0.75 / 42195) < 1e-9);
  const h = X.heart(daily, 2025);
  assert.equal(h.improved, true); assert.equal(h.drop, 5); assert.equal(h.lowest.bpm, 55);
  const e = X.energy([w(new Date(2025, 0, 1), 'Run', 5000, 1800, { kcal: 400 })], daily, 2025);
  assert.equal(e.kcal, 30000); assert.equal(e.source, 'active');
  assert.equal(X.steps({}, 2025).show, false); assert.equal(X.heart({}, 2025).show, false);
});

test('rings: Move closed days and streak within the year', () => {
  const sums = Array.from({ length: 20 }, (_, i) => ({ date: `2025-03-${String(i + 1).padStart(2, '0')}`, move_kcal: i < 12 ? 600 : 100, move_goal: 500, exercise_min: 40, exercise_goal: 30, stand_hours: 12, stand_goal: 12 }));
  const r = X.rings([...sums, { date: '2024-03-01', move_kcal: 900, move_goal: 500 }], 2025);
  assert.equal(r.moveClosed, 12); assert.equal(r.allClosed, 12); assert.equal(r.moveStreak, 12); assert.equal(r.show, true);
  assert.equal(X.rings([], 2025).show, false);
});

test('weather, gear, firsts, areas', () => {
  const temps = [-5, 2, 10, 20, 31].map((t, i) => w(new Date(2025, i, 1), 'Run', 5000, 1800, { tempC: t }));
  const wx = X.weather(temps); assert.equal(wx.hottest.tempC, 31); assert.equal(wx.coldest.tempC, -5); assert.equal(wx.show, true);
  assert.equal(X.weather(temps.slice(0, 4).map(a => ({ ...a, tempC: 10 }))).show, false);
  const g = X.gear([w(new Date(), 'Run', 30000, 1, { gear: 'Pegasus' }), w(new Date(), 'Run', 30000, 1, { gear: 'Pegasus' }), w(new Date(), 'Run', 9000, 1, { gear: 'Old' })]);
  assert.equal(g.top.name, 'Pegasus'); assert.equal(g.show, true);
  const all = [w(new Date(2024, 5, 1), 'Run'), w(new Date(2025, 0, 2), 'Run'), w(new Date(2025, 3, 2), 'Other', 0, 3600, { subType: 'Pickleball' })];
  const f = X.firsts(all.slice(1), all, 2025);
  assert.equal(f.earlyStart, true); assert.deepEqual(f.newSports.map(x => x.name), ['Pickleball']);
  const away = [[39.1, -84.5], [39.1, -84.5], [39.1, -84.5], [40.0, -83.0], [41.5, -81.7]].map(([la, ln]) => w(new Date(2025, 0, 1), 'Run', 5000, 1800, { polyline: line(la, ln, 2000) }));
  const ar = X.areas(away); assert.equal(ar.count, 3); assert.equal(ar.show, true); assert.ok(ar.furthest.d > 300000);
});

test('order: story order and the MAX_CARDS cap drops the least essential first', () => {
  const keys = ['summary', 'peaks', 'intro', 'dive-Run', 'topPlaces', 'distance'];
  assert.deepEqual(order(keys.map(key => ({ key }))).map(c => c.key), ['intro', 'distance', 'dive-Run', 'topPlaces', 'peaks', 'summary']);
  assert.deepEqual(order(keys.map(key => ({ key })), 4).map(c => c.key), ['intro', 'distance', 'topPlaces', 'summary']);
  assert.ok(MAX_CARDS >= 12);
});

test('never a zero, empty or NaN on any card, in thin, empty, single-sport and Apple-only years', () => {
  const daily = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`2025-02-${String((i % 28) + 1).padStart(2, '0')}`, { steps: 9000, active_kcal: 300, resting_hr: 58 }]));
  const scenarios = {
    empty: [], one: [w(new Date(2025, 0, 1), 'Walk', 800, 600)],
    singleSport: Array.from({ length: 30 }, (_, i) => w(new Date(2025, i % 12, 1 + i), 'Ride', 20000, 3600)),
    appleOnly: Array.from({ length: 25 }, (_, i) => w(new Date(2025, i % 12, 2), 'Other', 0, 2400, { source: 'apple', subType: 'Yoga', kcal: 150 })),
  };
  for (const [name, acts] of Object.entries(scenarios)) for (const u of ['imperial', 'metric']) {
    const deck = wrappedDeck(acts, 2025, new Date(2026, 0, 2), { all: acts, daily, summaries: [] });
    for (const c of cardCopy(deck, u)) {
      const text = [c.big, c.unit, ...c.lines].join(' ');
      assert.ok(c.big && !/^[−+-]?0(\.0)?%?$/.test(c.big), `${name}/${c.key}: big "${c.big}"`);
      assert.ok(!/NaN|undefined|null|Infinity/.test(text), `${name}/${c.key}: "${text}"`);
      assert.ok(c.lines.length <= 2);
    }
  }
});

test('plausibleEfforts drops GPS-glitch windows and the 400 m effort', async () => {
  const { buildRoute } = await import('../_helpers.js');
  // Steady 5 km at 3 m/s, plus a 1 km teleport segment at 12 m/s glued on.
  const steady = buildRoute([{ dist: 5000, speed: 3 }]);
  const glitch = buildRoute([{ dist: 4000, speed: 3 }, { dist: 1000, speed: 12 }]);
  const item = (id, pts) => ({ id, type: 'Run', date: new Date(2025, 0, 1), distance_m: 5000, moving_s: (pts.at(-1).time - pts[0].time) / 1000, route_points: pts });
  const out = X.plausibleEfforts([item('ok', steady), item('bad', glitch)]);
  assert.ok(!out.some(e => e.key === '400m'));
  const k1 = out.find(e => e.key === '1k');
  assert.equal(k1.activity_id, 'ok'); assert.ok(Math.abs(k1.time_s - 1000 / 3) < 1);
});

test('copy: sport cards use natural words, big year-over-year jumps read as a multiple', () => {
  const runs = Array.from({ length: 12 }, (_, i) => w(new Date(2025, i, 3), 'Walk', 6000, 4000));
  const prev = Array.from({ length: 10 }, (_, i) => w(new Date(2024, i, 3), 'Walk', 1000, 600));
  const deck = wrappedDeck(runs, 2025, new Date(2026, 0, 2), { all: [...prev, ...runs] });
  const cards = cardCopy(deck);
  const dive = cards.find(c => c.key === 'dive-Walk');
  assert.equal(dive.unit, 'walks'); assert.equal(dive.big, '12'); assert.match(dive.lines[0], /^Average pace /);
  assert.match(cards.find(c => c.key === 'yoy').big, /×$/);
});
