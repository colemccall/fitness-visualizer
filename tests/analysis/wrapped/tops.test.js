import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../../../src/analysis/wrapped/tops.js';
import { parseGazetteer } from '../../../src/analysis/wrapped/gazetteer.js';

let seq = 0;
const D = 1 / 111320;
const w = (start, type = 'Run', distanceM = 5000, durationSec = 1800, extra = {}) =>
  ({ id: `t${++seq}`, type, subType: type, start, durationSec, distanceM, polyline: null, ...extra });
const loop = (lat, lng, m) => Array.from({ length: 21 }, (_, i) => { const a = i / 20 * Math.PI * 2; const r = m / (2 * Math.PI) * D; return [lat + r * Math.sin(a), lng + r * (1 - Math.cos(a))]; });

test('sportName splits Other by its sub-type', () => {
  assert.equal(T.sportName({ type: 'Run' }), 'Run');
  assert.equal(T.sportName({ type: 'Other', subType: 'HKWorkoutActivityTypeTraditionalStrengthTraining' }), 'Traditional Strength Training');
  assert.equal(T.sportName({ type: 'Other', subType: 'Yoga' }), 'Yoga');
  assert.equal(T.sportName({ type: 'Other', subType: null }), 'Other');
});

test('topSports ranks by time, needs 2 sports with 2+ workouts each', () => {
  const acts = [...Array(5)].map((_, i) => w(new Date(2025, 0, i + 1), 'Walk', 3000, 3000))
    .concat([...Array(3)].map((_, i) => w(new Date(2025, 1, i + 1), 'Other', 0, 3600, { subType: 'Yoga' })), [w(new Date(2025, 2, 1), 'Swim')]);
  const r = T.topSports(acts);
  assert.equal(r.show, true); assert.deepEqual(r.items.map(i => i.name), ['Walk', 'Yoga']);
  assert.equal(T.topSports(acts.slice(0, 5)).show, false);
});

test('topTimes groups weekday × part of day; late night counts toward the previous day', () => {
  const sat = d => new Date(2025, 0, 4 + 7 * d, 9);    // Saturdays 9am
  const acts = [0, 1, 2, 3].map(d => w(sat(d))).concat([0, 1, 2].map(d => w(new Date(2025, 0, 7 + 7 * d, 18))), [0, 1, 2].map(d => w(new Date(2025, 0, 5 + 7 * d, 1))));
  const r = T.topTimes(acts);
  assert.equal(r.show, true);
  assert.equal(r.items[0].label, 'Saturday mornings');
  assert.deepEqual(r.items.slice(1).map(i => i.label).sort(), ['Saturday nights', 'Tuesday evenings']);
});

test('topPlaces names towns via the gazetteer; topRoutes clusters repeats', () => {
  const nearest = parseGazetteer('Mason|OH|3936|-8431\nCincinnati|OH|3913|-8451\n');
  assert.equal(nearest(39.37, -84.3).name, 'Mason');
  assert.equal(nearest(10, 10), null);
  const mason = [...Array(4)].map((_, i) => w(new Date(2025, 0, i + 1), 'Walk', 3000, 2000 - i * 10, { polyline: loop(39.36, -84.31, 3000) }));
  const cincy = [...Array(2)].map((_, i) => w(new Date(2025, 1, i + 1), 'Run', 8000, 2400, { polyline: loop(39.13, -84.51, 8000) }));
  const p = T.topPlaces([...mason, ...cincy], nearest);
  assert.equal(p.show, true); assert.deepEqual(p.items.map(i => i.name), ['Mason', 'Cincinnati']); assert.equal(p.items[0].topType, 'Walk');
  assert.equal(T.topPlaces(mason, null).show, false);
  const r = T.topRoutes([...mason, ...cincy], nearest);
  assert.equal(r.show, true); assert.equal(r.items[0].count, 4); assert.equal(r.items[0].loop, true); assert.equal(r.items[0].place, 'Mason');
  assert.equal(r.items[0].bestSec, 1970);
});

test('topSports never headlines Other', () => {
  const acts = [...Array(6)].map((_, i) => w(new Date(2025, 0, i + 1), 'Other', 0, 7200, { subType: 'Workout' }))
    .concat([...Array(3)].map((_, i) => w(new Date(2025, 1, i + 1), 'Hike', 5000, 3600)), [...Array(2)].map((_, i) => w(new Date(2025, 2, i + 1), 'Walk')));
  assert.deepEqual(T.topSports(acts).items.map(i => i.name), ['Hike', 'Walk', 'Other']);
});

test('routines fold many laps into block / neighbourhood / destinations, and name a trip to another town', () => {
  const nearest = parseGazetteer('Newport|KY|3909|-8450\nCincinnati|OH|3911|-8451\n', { maxKm: 30 });
  const out = (lat, lng, northM) => [[lat, lng], [lat + northM * D, lng], [lat, lng]];
  const H0 = [39.09, -84.50];
  const acts = [
    ...[100, 200, 250, 300].map(m => w(new Date(2025, 0, 1), 'Walk', 2 * m, 600, { polyline: out(...H0, m) })),          // block
    ...[500, 700, 800].map(m => w(new Date(2025, 0, 2), 'Walk', 2 * m, 900, { polyline: out(...H0, m) })),               // neighbourhood
    ...[2000, 2100].map(m => w(new Date(2025, 0, 3), 'Walk', 2 * m, 2400, { polyline: out(...H0, m) })),                 // over the river
  ];
  const r = T.routines(acts, nearest);
  assert.equal(r.show, true); assert.equal(r.home.name, 'Newport');
  assert.deepEqual(r.home.items.map(i => [i.label, i.count]), [['Around the block', 4], ['Around the neighbourhood', 3], ['Over to Cincinnati', 2]]);
});

test('topDays, topWorkouts, topMonths rank by time and hide when thin', () => {
  const acts = [...Array(12)].map((_, i) => w(new Date(2025, i, 5, 8), 'Walk', 3000, 1800 + i * 600));
  acts.push(w(new Date(2025, 11, 5, 18), 'Run', 5000, 3600));   // Dec 5 gets a second workout
  const d = T.topDays(acts);
  assert.equal(d.show, true); assert.equal(d.items.length, 10); assert.equal(d.items[0].count, 2); assert.equal(d.items[0].key, '2025-12-05');
  const wk = T.topWorkouts(acts); assert.equal(wk.items[0].sec, 1800 + 11 * 600);
  const m = T.topMonths(acts); assert.equal(m.items.length, 10); assert.equal(m.items[0].month, 11);
  assert.equal(T.topDays(acts.slice(0, 3)).show, false);
});
