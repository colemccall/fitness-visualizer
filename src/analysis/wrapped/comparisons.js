/**
 * analysis/wrapped/comparisons.js
 * Real-world yardsticks for big numbers. Road-ish distances in km, rounded.
 */
export const CITY_PAIRS = [
  ['Cincinnati', 'Dayton', 87], ['Cincinnati', 'Lexington', 135], ['Cincinnati', 'Louisville', 160],
  ['Cincinnati', 'Columbus', 172], ['Cincinnati', 'Indianapolis', 180], ['Cincinnati', 'Cleveland', 400],
  ['Cincinnati', 'Pittsburgh', 465], ['Cincinnati', 'Nashville', 440], ['Cincinnati', 'Chicago', 470],
  ['Cincinnati', 'Detroit', 420], ['Cincinnati', 'St. Louis', 560], ['Cincinnati', 'Atlanta', 740],
  ['Cincinnati', 'Washington, D.C.', 830], ['Cincinnati', 'New York', 1010], ['Cincinnati', 'Denver', 1920],
  ['Cincinnati', 'Los Angeles', 3500],
  ['Brooklyn', 'Manhattan', 10], ['Oakland', 'San Francisco', 20], ['Baltimore', 'Washington, D.C.', 64],
  ['Philadelphia', 'New York', 150], ['Boston', 'Providence', 80], ['Seattle', 'Portland', 280],
  ['Los Angeles', 'San Diego', 195], ['Los Angeles', 'Las Vegas', 435], ['San Francisco', 'Los Angeles', 615],
  ['Boston', 'New York', 345], ['Chicago', 'Minneapolis', 655], ['Dallas', 'Houston', 385],
  ['London', 'Paris', 460], ['New York', 'Miami', 2050], ['New York', 'Los Angeles', 4490],
];

/**
 * Best phrasing of `km` as one city pair travelled whole times, one-way or there-and-back.
 * Picks the pair whose multiple of the distance lands closest, preferring small counts.
 * @returns {{a,b,pairKm,times,roundTrip:boolean,error:number}|null}
 */
export function closestCityPair(km, { prefer = null } = {}) {
  if (!(km >= 5)) return null;
  let best = null;
  for (const [a, b, pairKm] of CITY_PAIRS) {
    // A pair from the user's own city reads better: other pairs pay a small penalty.
    const bias = prefer && a !== prefer && b !== prefer ? 0.06 : 0;
    for (const roundTrip of [false, true]) {
      const unit = roundTrip ? pairKm * 2 : pairKm;
      const times = Math.max(1, Math.round(km / unit));
      if (times > 10) continue;
      const error = Math.abs(km - unit * times) / km + (times - 1) * 0.01 + bias;
      if (!best || error < best.error) best = { a, b, pairKm, times, roundTrip, error };
    }
  }
  return best && best.error < 0.4 ? best : null;
}

export function timeComparison(hours) {
  if (!(hours > 0)) return null;
  const days = hours / 24;
  if (days >= 1) return { kind: 'days', value: Math.floor(days) };
  const movies = hours / 2;
  if (movies >= 1) return { kind: 'movies', value: Math.floor(movies) };
  return null;
}

export const EVEREST_M = 8849;
