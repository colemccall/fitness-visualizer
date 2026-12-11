import './fixtures.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { csv, gzip, makeZip, STRAVA_HEADERS, stravaRow } from './fixtures.js';
import { parseTCX } from '../../src/parsers/tcx.js';
import { parse } from '../../src/parsers/strava.js';

// Strava's TCX really does start with whitespace before the declaration.
const TCX = `          <?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns:ns3="http://www.garmin.com/xmlschemas/ActivityExtension/v2">
 <Activities><Activity Sport="Running"><Lap><Track>
  <Trackpoint><Time>2026-04-22T03:14:03Z</Time><Position><LatitudeDegrees>39.1</LatitudeDegrees><LongitudeDegrees>-84.5</LongitudeDegrees></Position>
   <AltitudeMeters>150.5</AltitudeMeters><HeartRateBpm><Value>140</Value></HeartRateBpm><Cadence>85</Cadence>
   <Extensions><ns3:TPX><ns3:Watts>210</ns3:Watts></ns3:TPX></Extensions></Trackpoint>
  <Trackpoint><Time>2026-04-22T03:14:04Z</Time><HeartRateBpm><Value>141</Value></HeartRateBpm></Trackpoint>
  <Trackpoint><Time>2026-04-22T03:14:05Z</Time><Position><LatitudeDegrees>39.1001</LatitudeDegrees><LongitudeDegrees>-84.5</LongitudeDegrees></Position></Trackpoint>
 </Track></Lap></Activity></Activities></TrainingCenterDatabase>`;

test('parseTCX: positions, sensors, skips points without a fix', () => {
  const pts = parseTCX(TCX);
  assert.equal(pts.length, 2);
  assert.deepEqual({ ...pts[0], time: pts[0].time.toISOString() },
    { lat: 39.1, lng: -84.5, ele: 150.5, time: '2026-04-22T03:14:03.000Z', hr: 140, cad: 85, watts: 210 });
  assert.equal(pts[1].hr, null);
  assert.deepEqual(parseTCX('not xml'), []);
});

test('Strava ZIP: .tcx and .tcx.gz routes load', async () => {
  const rows = [
    stravaRow({ id: 1, date: 'Apr 22, 2026, 3:14:03 AM', filename: 'activities/a.tcx' }),
    stravaRow({ id: 2, date: 'Apr 23, 2026, 3:14:03 AM', filename: 'activities/b.tcx.gz' }),
  ];
  const zip = await makeZip({ 'activities.csv': csv(STRAVA_HEADERS, rows), 'activities/a.tcx': TCX, 'activities/b.tcx.gz': gzip(TCX) });
  const acts = await parse(zip);
  for (const a of acts) { assert.equal(a.has_route, true); assert.equal((await a._gpxLoader()).length, 2); }
});
