/**
 * scripts/apple-stress.mjs — confirms the Apple parser streams.
 *
 *   node scripts/apple-stress.mjs gen <out.zip> [MB=200]   write a synthetic export.zip (export.xml ≈ MB)
 *   node --max-old-space-size=160 scripts/apple-stress.mjs parse <out.zip>
 *
 * The parse step runs with a heap far smaller than the XML: if the parser ever held the
 * whole document as a string it would die with "heap out of memory". It prints peak heap.
 * Output goes wherever you point it (use a scratch folder); nothing here is committed.
 */
import '../tests/parsers/fixtures.js';
import { readFileSync, writeFileSync } from 'node:fs';
import JSZip from 'jszip';

const [, , cmd, path, mbArg] = process.argv;
const pad = n => String(n).padStart(2, '0');
const stamp = (d, h) => `2025-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(h)}:00:00 -0500`;

if (cmd === 'gen') {
  const target = (Number(mbArg) || 200) * 1024 * 1024;
  const chunks = ['<?xml version="1.0" encoding="UTF-8"?>\n<HealthData locale="en_US">\n<Me HKCharacteristicTypeIdentifierDateOfBirth="1990-01-01" HKCharacteristicTypeIdentifierBiologicalSex="HKBiologicalSexFemale"/>\n'];
  let size = chunks[0].length, i = 0, workouts = 0;
  while (size < target) {
    const d = new Date(2025, 0, 1 + (i % 365));
    const h = i % 24;
    let s = `<Record type="HKQuantityTypeIdentifierStepCount" sourceName="iPhone" unit="count" creationDate="${stamp(d, h)}" startDate="${stamp(d, h)}" endDate="${stamp(d, h)}" value="${100 + (i % 900)}"/>\n`
      + `<Record type="HKQuantityTypeIdentifierHeartRate" sourceName="Watch" unit="count/min" creationDate="${stamp(d, h)}" startDate="${stamp(d, h)}" endDate="${stamp(d, h)}" value="${60 + (i % 80)}"><MetadataEntry key="HKMetadataKeyHeartRateMotionContext" value="0"/></Record>\n`;
    if (i % 400 === 0) {
      workouts++;
      s += `<Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="30" durationUnit="min" sourceName="Watch" sourceVersion="1" creationDate="${stamp(d, 7)}" startDate="${stamp(d, 7)}" endDate="${stamp(d, 7).replace('07:00:00', '07:30:00')}">\n <WorkoutStatistics type="HKQuantityTypeIdentifierDistanceWalkingRunning" startDate="${stamp(d, 7)}" endDate="${stamp(d, 7)}" sum="5" unit="km"/>\n</Workout>\n`;
    }
    chunks.push(s); size += s.length; i++;
  }
  chunks.push('</HealthData>\n');
  const zip = new JSZip();
  zip.file('apple_health_export/export.xml', Buffer.from(chunks.join('')));
  writeFileSync(path, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', streamFiles: true }));
  console.log(`export.xml ${(size / 1048576).toFixed(0)} MB, ${workouts} workouts → ${path}`);
} else if (cmd === 'parse') {
  const { parseAppleExport } = await import('../src/parsers/apple.js');
  const file = Object.assign(readFileSync(path), { name: 'export.zip' });
  let peak = 0;
  const timer = setInterval(() => { peak = Math.max(peak, process.memoryUsage().heapUsed); }, 50);
  const t0 = Date.now();
  const out = await parseAppleExport(file);
  clearInterval(timer);
  peak = Math.max(peak, process.memoryUsage().heapUsed);
  const days = Object.keys(out.health.daily_by_day).length;
  console.log(`${out.activities.length} workouts, ${days} days of steps, ${(Date.now() - t0) / 1000}s, peak heap ${(peak / 1048576).toFixed(0)} MB`);
} else {
  console.log('usage: apple-stress.mjs gen <zip> [MB] | parse <zip>');
}
