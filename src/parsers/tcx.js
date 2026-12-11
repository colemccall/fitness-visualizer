/**
 * parsers/tcx.js
 * Garmin Training Center XML (.tcx / .tcx.gz), as found in Strava bulk exports.
 * Regex over <Trackpoint> blocks rather than DOMParser: Strava's TCX files often start
 * with whitespace before the XML declaration, which strict XML parsers reject.
 * Returns the same trackpoint shape as gpx.js / fit.js.
 */
import { gunzipToText } from './gpx.js';

const TP = /<Trackpoint\b[^>]*>([\s\S]*?)<\/Trackpoint>/g;
const tag = (xml, name) => {
  const m = new RegExp(`<(?:\\w+:)?${name}\\b[^>]*>\\s*([^<]*?)\\s*</(?:\\w+:)?${name}>`).exec(xml);
  return m ? m[1] : null;
};
const num = v => (v == null || v === '' ? null : (Number.isFinite(+v) ? +v : null));

export function parseTCX(text) {
  const out = [];
  let m;
  TP.lastIndex = 0;
  while ((m = TP.exec(text))) {
    const b = m[1];
    const lat = num(tag(b, 'LatitudeDegrees')), lng = num(tag(b, 'LongitudeDegrees'));
    if (lat == null || lng == null) continue;
    const hrBlock = /<HeartRateBpm\b[^>]*>([\s\S]*?)<\/HeartRateBpm>/.exec(b);
    const t = tag(b, 'Time');
    out.push({
      lat, lng,
      ele: num(tag(b, 'AltitudeMeters')),
      time: t ? new Date(t) : null,
      hr: hrBlock ? num(tag(hrBlock[1], 'Value')) : null,
      cad: num(tag(b, 'Cadence')) ?? num(tag(b, 'RunCadence')),
      watts: num(tag(b, 'Watts')),
    });
  }
  return out;
}

export async function loadTcxEntry(zipEntry) {
  const bytes = await zipEntry.async('uint8array');
  const gz = bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  return parseTCX(gz ? await gunzipToText(bytes) : new TextDecoder('utf-8').decode(bytes));
}
