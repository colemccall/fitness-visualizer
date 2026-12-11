/**
 * analysis/wrapped/adapter.js
 * Model v2 activity → the flat shape the Wrapped metrics use. Pure, no DOM.
 *   { id, source, type, start, durationSec, distanceM, elevGainM, avgHR, polyline }
 * `start` is a Date; every calendar question (weekday, hour, day key) is asked in the
 * viewer's local time zone, which is where the workouts were done for nearly everyone.
 */
import { haversine } from '../activity/streams.js';

export const WRAPPED_TYPES = ['Run', 'Ride', 'Walk', 'Hike', 'Swim', 'Strength', 'Other'];

const STRENGTH = /strength|weight|crossfit|core|hiit|functional|lift/i;

/** Model types are already Run/Ride/Walk/Hike/Swim/Other; Strength comes from the sub-type. */
export function wrappedType(act) {
  if (WRAPPED_TYPES.includes(act.type) && act.type !== 'Other') return act.type;
  return STRENGTH.test(act.sub_type || act.name || '') ? 'Strength' : 'Other';
}

export function toWrapped(act, points = null) {
  const start = act.date instanceof Date ? act.date : new Date(act.date);
  const poly = (points || act.route_points || [])
    .filter(p => Number.isFinite(p?.lat) && Number.isFinite(p?.lng))
    .map(p => [p.lat, p.lng]);
  return {
    id: act.id,
    source: (act.sources && act.sources.length > 1) ? 'both' : act.source,
    type: wrappedType(act),
    start,
    durationSec: act.moving_s || act.duration_s || 0,
    distanceM: act.distance_m || 0,
    elevGainM: act.elevation_gain_m || 0,
    avgHR: act.avg_heart_rate || null,
    polyline: poly.length >= 2 ? poly : null,
    // Extras for the detail cards (all nullable).
    name: act.name || '',
    subType: act.sub_type || act.type || null,
    kcal: act.calories_kcal || null,
    tempC: Number.isFinite(act.weather?.temp_c) ? act.weather.temp_c : null,
    gear: act.gear || null,
  };
}

/** Activities whose local start is in `year`, skipping merged secondaries. */
export function inYear(acts, year) {
  return acts.filter(a => !a.merged_into && a.start instanceof Date && !isNaN(a.start) && a.start.getFullYear() === year);
}

export function yearsWithData(acts) {
  return [...new Set(acts.filter(a => a.start instanceof Date && !isNaN(a.start)).map(a => a.start.getFullYear()))].sort((a, b) => b - a);
}

/** Default: the current year if it has data, else the newest year that does. */
export function defaultYear(acts, now = new Date()) {
  const ys = yearsWithData(acts);
  return ys.includes(now.getFullYear()) ? now.getFullYear() : (ys[0] ?? now.getFullYear());
}

const ll = ([lat, lng]) => ({ lat, lng });

/**
 * Privacy trim: drop the first and last `m` metres of a polyline so a shared image
 * doesn't point at a front door. Returns null when nothing would be left.
 */
export function trimEnds(poly, m = 300) {
  if (!poly || poly.length < 2 || !(m > 0)) return poly;
  const cum = [0];
  for (let i = 1; i < poly.length; i++) cum.push(cum[i - 1] + haversine(ll(poly[i - 1]), ll(poly[i])));
  const total = cum.at(-1);
  if (total <= 2 * m) return null;
  return poly.filter((_, i) => cum[i] >= m && cum[i] <= total - m);
}
