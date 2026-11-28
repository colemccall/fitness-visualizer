import test from 'node:test';
import assert from 'node:assert/strict';
import { projectRoute, yearCardData } from '../../../src/analysis/activity/share.js';

test('projectRoute fits inside the box and keeps aspect', () => {
  const pts = [{ lat: 0, lng: 0 }, { lat: 0.01, lng: 0.02 }, { lat: null, lng: 5 }];
  const out = projectRoute(pts, { x: 10, y: 20, w: 100, h: 100 });
  assert.equal(out.length, 2);
  for (const p of out) { assert.ok(p.x >= 10 - 1e-9 && p.x <= 110 + 1e-9); assert.ok(p.y >= 20 - 1e-9 && p.y <= 120 + 1e-9); }
  // Wider than tall: spans the full width, centred vertically; north is up.
  assert.ok(Math.abs(out[1].x - out[0].x - 100) < 1e-6);
  assert.ok(out[1].y < out[0].y);
  assert.ok(Math.abs((out[0].y + out[1].y) / 2 - 70) < 1e-6);
});

test('projectRoute thins long tracks and keeps the last point', () => {
  const pts = Array.from({ length: 10001 }, (_, i) => ({ lat: i * 1e-5, lng: 0 }));
  const out = projectRoute(pts, { w: 10, h: 10, maxPts: 1000 });
  assert.ok(out.length <= 1002);
  assert.ok(Math.abs(out.at(-1).y - 0) < 1e-6);
});

test('projectRoute returns nothing for too few points', () => {
  assert.deepEqual(projectRoute([{ lat: 1, lng: 1 }], { w: 10, h: 10 }), []);
});

test('yearCardData picks the latest year and ranks types', () => {
  const act = (y, type, d) => ({ date: new Date(y, 5, 1), type, distance_m: d, moving_s: 600 });
  const acts = [act(2025, 'Run', 5000), act(2025, 'Run', 5000), act(2025, 'Ride', 20000), act(2024, 'Walk', 1000)];
  const c = yearCardData(acts);
  assert.equal(c.year, 2025);
  assert.equal(c.count, 3);
  assert.equal(c.distance_m, 30000);
  assert.deepEqual(c.types.map(t => t.type), ['Run', 'Ride']);
  assert.equal(yearCardData(acts, 2024).count, 1);
  assert.equal(yearCardData([]), null);
});
