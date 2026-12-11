/**
 * analysis/wrapped/copy.js
 * Deck → the words on each card: { key, big, unit, lines[≤2], bg }. Pure; units passed in.
 * Second person, playful; `thin` (few activities) swaps in gentler lines.
 */
import { WEEKDAYS } from './metrics.js';
import { MONTHS } from './details.js';

const MI = 1609.344, FT = 0.3048;
const n0 = x => Math.round(x).toLocaleString('en-US');
const n1 = x => (x >= 10 ? n0(x) : (Math.round(x * 10) / 10).toLocaleString('en-US'));
const times = t => ({ 1: '', 2: ' Twice.', 3: ' Three times.' }[t] ?? ` ${t} times.`);
const plural = (n, w) => `${n0(n)} ${w}${Math.round(n) === 1 ? '' : 's'}`;

export function units(u) {
  const imp = u !== 'metric';
  return {
    dist: m => ({ value: m / (imp ? MI : 1000), unit: imp ? 'miles' : 'km' }),
    elev: m => ({ value: m / (imp ? FT : 1), unit: imp ? 'ft' : 'm' }),
    speed: mps => `${(Math.round(mps * (imp ? 2.236936 : 3.6) * 10) / 10).toFixed(1)} ${imp ? 'mph' : 'km/h'}`,
    temp: c => (imp ? `${Math.round(c * 9 / 5 + 32)}°F` : `${Math.round(c)}°C`),
    pace: secPerM => { const s = secPerM * (imp ? MI : 1000); return `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')} /${imp ? 'mi' : 'km'}`; },
  };
}

const VERB = { Run: 'ran', Ride: 'rode', Walk: 'walked', Hike: 'hiked', Swim: 'swam', Strength: 'went', Other: 'went' };
const GERUND = { Run: 'running', Ride: 'riding', Walk: 'walking', Hike: 'hiking', Swim: 'swimming', Strength: 'strength' };
const NOUN = { Run: 'run', Ride: 'ride', Walk: 'walk', Hike: 'hike', Swim: 'swim', Strength: 'session' };
const BUCKET = { dawn: 'before the sun', morning: 'in the morning', midday: 'around lunch', evening: 'after work', night: 'after dark' };

// One bold background per card; text colour picked for AA (checked by scripts/check-contrast.mjs).
export const CARD_COLORS = {
  intro: { bg: '#1B1464', fg: '#FFFFFF', accent: '#FFD23F' },
  distance: { bg: '#FF5E3A', fg: '#14080A', accent: '#14080A' },
  time: { bg: '#00A878', fg: '#04140E', accent: '#04140E' },
  mix: { bg: '#F7F052', fg: '#1A1A1A', accent: '#1A1A1A' },
  map: { bg: '#0B0F1A', fg: '#FFFFFF', accent: '#5EE6FF' },
  peaks: { bg: '#7B2CBF', fg: '#FFFFFF', accent: '#FFD23F' },
  habits: { bg: '#FF8FB1', fg: '#1A0710', accent: '#1A0710' },
  progress: { bg: '#3A86FF', fg: '#05112A', accent: '#05112A' },
  persona: { bg: '#111111', fg: '#FFFFFF', accent: '#B8F84A' },
  summary: { bg: '#FFD23F', fg: '#141414', accent: '#141414' },
  yoy: { bg: '#0E7C66', fg: '#FFFFFF', accent: '#B8F84A' },
  months: { bg: '#F4F1E8', fg: '#16130C', accent: '#C2410C' },
  bigDays: { bg: '#C1121F', fg: '#FFFFFF', accent: '#FFE66D' },
  'dive-Run': { bg: '#D55E00', fg: '#14080A', accent: '#14080A' },
  'dive-Ride': { bg: '#0072B2', fg: '#FFFFFF', accent: '#FFE66D' },
  'dive-Walk': { bg: '#009E73', fg: '#04140E', accent: '#04140E' },
  'dive-Hike': { bg: '#E69F00', fg: '#1A1205', accent: '#1A1205' },
  'dive-Swim': { bg: '#56B4E9', fg: '#061826', accent: '#061826' },
  'dive-Strength': { bg: '#2B2D42', fg: '#FFFFFF', accent: '#EF8354' },
  anthem: { bg: '#05070D', fg: '#FFFFFF', accent: '#FFD23F' },
  areas: { bg: '#14213D', fg: '#FFFFFF', accent: '#FCA311' },
  bests: { bg: '#FFB703', fg: '#1A1205', accent: '#1A1205' },
  firsts: { bg: '#CDB4DB', fg: '#1C1020', accent: '#1C1020' },
  weather: { bg: '#023E8A', fg: '#FFFFFF', accent: '#FFB703' },
  gear: { bg: '#3D405B', fg: '#FFFFFF', accent: '#F2CC8F' },
  steps: { bg: '#06D6A0', fg: '#03261C', accent: '#03261C' },
  rings: { bg: '#0A0A0A', fg: '#FFFFFF', accent: '#FA114F' },
  heart: { bg: '#9D0208', fg: '#FFFFFF', accent: '#FFBA08' },
  energy: { bg: '#FB8500', fg: '#1A0D00', accent: '#1A0D00' },
};

/** Story order. Cards not listed keep their relative order at the end. */
export const ORDER = ['intro', 'yoy', 'distance', 'time', 'months', 'bigDays', 'mix', 'dive', 'map', 'anthem', 'areas',
  'peaks', 'bests', 'habits', 'firsts', 'weather', 'gear', 'steps', 'rings', 'heart', 'energy', 'progress', 'persona', 'summary'];
/** When a big year has more than MAX_CARDS, these go first (least essential first). */
export const DROP_FIRST = ['gear', 'weather', 'energy', 'firsts', 'areas', 'bigDays', 'heart', 'time', 'months', 'dive', 'mix'];
export const MAX_CARDS = 18;
const slot = key => (key.startsWith('dive-') ? 'dive' : key);
const pct = x => `${Math.round(x * 100)}%`;
const shortDate = d => (typeof d === 'string' ? new Date(`${d}T12:00:00`) : d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const hms = s => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.round(s % 60); return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; };

export function cardCopy(deck, unitPref = 'imperial') {
  const U = units(unitPref);
  const { cards: c, thin, year } = deck;
  const out = [];
  const add = (key, big, unit, lines) => out.push({ key, big, unit, lines: lines.filter(Boolean).slice(0, 2), data: c[key] || null, ...CARD_COLORS[key] });
  // Name the sport only when it really carries the distance; otherwise "went".
  const totalM = c.distance.totalM || 0;
  const verb = c.mix.top && totalM && c.mix.top.distM / totalM >= 0.7 ? VERB[c.mix.top.type] : 'went';

  if (c.intro.show) add('intro', n0(c.intro.activeDays), 'active days',
    [thin ? `Every one of them counted.` : `You showed up ${c.intro.activeDays} of ${c.intro.days} days${c.intro.inProgress ? ' so far' : ''} in ${year}.`,
     'This is your year in motion.']);

  if (c.distance.show) {
    const d = U.dist(c.distance.totalM), cmp = c.distance.comparison;
    add('distance', n0(d.value), d.unit, [
      cmp ? `You ${verb} from ${cmp.a} to ${cmp.b}${cmp.roundTrip ? ' and back' : ''}.${times(cmp.times)}` : `Under your own power.`,
      c.distance.earthPct ? `${pct(c.distance.earthPct)} of the way around the Earth.` : thin ? 'Every mile is a mile.' : null]);
  }
  if (c.time.show) {
    const cmp = c.time.comparison;
    add('time', n0(c.time.hours), 'hours moving', [
      cmp?.kind === 'days' ? `That's ${plural(cmp.value, 'full day')}, nonstop.` : cmp ? `That's ${plural(cmp.value, 'movie')} worth of effort.` : null,
      'Time well spent.']);
  }
  if (c.mix.show) add('mix', `${Math.round(c.mix.top.shareTime * 100)}%`, c.mix.top.type,
    [`Your top genre: ${c.mix.genre}.`, c.mix.types.length > 1 ? `Plus ${c.mix.types.length - 1} other ${c.mix.types.length > 2 ? 'sports' : 'sport'} in the mix.` : null]);

  if (c.map.show) {
    add('map', n0(c.map.routes.length), c.map.routes.length === 1 ? 'route mapped' : 'routes mapped',
      [c.map.multiples ? `Across ${c.map.multiples.length} places you call your own.` : 'Every line is somewhere you went.', null]);
  }
  if (c.peaks.show) {
    const p = c.peaks;
    if (p.everests >= 0.25) add('peaks', n1(p.everests), p.everests >= 1 && p.everests < 1.05 ? 'Everest' : 'Everests',
      [`${n0(U.elev(p.totalElevM).value)} ${U.elev(0).unit} climbed.`, p.fastest ? `Fastest run: ${U.pace(p.fastest.secPerM)}.` : null]);
    else if (p.fastest) add('peaks', U.pace(p.fastest.secPerM).split(' ')[0], `per ${U.dist(0).unit === 'km' ? 'km' : 'mile'}`,
      ['Your fastest run of the year.', p.longest ? `Longest outing: ${n1(p.longest.durationSec / 3600)} hours.` : null]);
    else add('peaks', n1(p.longest ? p.longest.durationSec / 3600 : 0), 'hours',
      ['Your longest single outing.', p.biggestClimb ? `Biggest climb: ${n0(U.elev(p.biggestClimb.elevGainM).value)} ${U.elev(0).unit}.` : null]);
  }
  if (c.habits.show) {
    const h = c.habits;
    if (h.streak >= 3) add('habits', n0(h.streak), 'day streak', [`${h.weekday}s were your day.`, `Mostly ${BUCKET[h.bucket]}.`]);
    else add('habits', h.weekday.slice(0, 3).toUpperCase(), 'your day', [`${h.weekday}s were your day.`, `Mostly ${BUCKET[h.bucket]}.`]);
  }
  if (c.progress.show) {
    const p = c.progress;
    if (p.kind === 'pace') add('progress', `${Math.round(p.pace.change * 100)}%`, 'faster',
      [`Your ${p.pace.sport.toLowerCase()} pace: ${U.pace(p.pace.before)} in Jan–Feb, ${U.pace(p.pace.after)} by Nov–Dec.`,
       p.pace.byHR ? 'Same heart rate. More speed.' : 'Same you, quicker legs.']);
    else add('progress', `${p.consistency.weeksActive}`, `of ${p.consistency.weeksTotal} weeks`,
      [p.consistency.share >= 0.8 ? 'You were active almost every week.' : 'More weeks on than off.', 'Consistency is the whole trick.']);
  }
  if (c.persona.show && !thin) add('persona', c.persona.name.replace(/^The /, ''), 'that’s you',
    [c.persona.why, c.persona.runnerUp && c.persona.runnerUp.id !== 'steady-eddie' ? `Runner-up: ${c.persona.runnerUp.name}.` : null]);

  // ── v2 detail cards ──
  const D = m => U.dist(m), du = D(0).unit;
  if (c.yoy?.show) {
    const [u0, u1] = c.yoy.ups;
    const say = u => u.key === 'distM' ? `${n0(D(u.before).value)} → ${n0(D(u.after).value)} ${du}` : u.key === 'sec' ? `${n0(u.before / 3600)} → ${n0(u.after / 3600)} hours`
      : u.key === 'elevM' ? `${n0(U.elev(u.before).value)} → ${n0(U.elev(u.after).value)} ${U.elev(0).unit} climbed` : `${n0(u.before)} → ${n0(u.after)} ${u.label}`;
    // A small earlier year makes percentages silly (+630%): say "7×" instead.
    const big = u0.pct >= 1 ? `${n1(u0.after / u0.before)}×` : `+${pct(u0.pct)}`;
    add('yoy', big, u0.pct >= 1 ? `the ${u0.label} of ${c.yoy.prevYear}` : `more ${u0.label} than ${c.yoy.prevYear}`, [`${say(u0)}${c.yoy.sameRange ? ', same dates' : ''}.`, u1 ? (u1.pct >= 1 ? `And ${n1(u1.after / u1.before)}× the ${u1.label}.` : `And +${pct(u1.pct)} ${u1.label}.`) : 'Up and to the right.']);
  }
  if (c.months?.show) {
    const b = c.months.best;
    add('months', b.name.slice(0, 3).toUpperCase(), 'your biggest month', [`${n0(b.sec / 3600)} hours across ${plural(b.count, 'workout')} in ${b.name}.`, `Active in ${c.months.activeMonths} of 12 months.`]);
  }
  if (c.bigDays?.show) {
    const d = c.bigDays.day, w = c.bigDays.week;
    const big = d.distM >= 10000 ? `${n1(D(d.distM).value)}` : `${n1(d.sec / 3600)}`;
    add('bigDays', big, d.distM >= 10000 ? `${du} in one day` : 'hours in one day', [`${shortDate(d.key)} was your biggest day${d.count > 1 ? ` (${d.count} workouts)` : ''}.`,
      w && w.count > 1 ? `Biggest week: ${n1(w.sec / 3600)} hours from ${shortDate(w.key)}.` : null]);
  }
  for (const v of c.dives || []) {
    const per = v.paceSecPerM ? `Average pace ${U.pace(v.paceSecPerM)}.` : v.speedMps ? `Average speed ${U.speed(v.speedMps)}.` : `${n0(v.sec / 3600)} hours of it.`;
    const longest = v.longest && v.longest.distanceM >= 1000 ? `Longest: ${n1(D(v.longest.distanceM).value)} ${du}.` : null;
    const big = v.distM >= 5000 ? n0(D(v.distM).value) : n0(v.count);
    const unit = v.distM >= 5000 ? `${du} of ${GERUND[v.type]}` : `${GERUND[v.type]} sessions`;
    out.push({ key: `dive-${v.type}`, big, unit, lines: [`${plural(v.count, NOUN[v.type] || 'session')}. ${per}`, longest].filter(Boolean).slice(0, 2), data: v, ...CARD_COLORS[`dive-${v.type}`] });
  }
  if (c.anthem?.show) add('anthem', `${c.anthem.count}×`, 'your anthem route', [`${n1(D(c.anthem.distanceM).value)} ${du}, ${c.anthem.count} times this year.`, 'You know every crack in it.']);
  if (c.areas?.show) {
    const f = c.areas.furthest;
    add('areas', n0(c.areas.count), 'places you worked out', [f && f.d >= 50000 ? `Furthest from home: ${n0(D(f.d).value)} ${du} away.` : 'New streets, new views.', 'Explorer energy.']);
  }
  if (c.bests?.show) {
    const prs = c.bests.prs, list = c.bests.list;
    const top = (prs[0] || list.find(e => e.key === '5k') || list[0]);
    const what = e => `${e.label}${e.type === 'Ride' ? ' ride' : ''}`;
    if (prs.length) add('bests', n0(prs.length), prs.length === 1 ? 'all-time best set' : 'all-time bests set', [`Including a ${what(top)} in ${hms(top.time_s)}.`, prs[1] ? `Plus a ${what(prs[1])} in ${hms(prs[1].time_s)}.` : null]);
    else add('bests', hms(top.time_s), `your best ${what(top)}`, [`Your fastest ${what(top)} of ${year}.`, list[1] ? `${what(list[1])}: ${hms(list[1].time_s)}.` : null]);
  }
  if (c.firsts?.show) {
    const f = c.firsts;
    if (f.newSports.length) add('firsts', n0(f.newSports.length), f.newSports.length === 1 ? 'new sport tried' : 'new sports tried', [`Hello, ${f.newSports.map(x => x.name.toLowerCase()).slice(0, 3).join(', ')}.`, `You started the year on ${shortDate(f.first.start)}.`]);
    else add('firsts', shortDate(f.first.start).toUpperCase(), 'first workout', [`You didn't wait for the year to warm up.`, `A ${f.first.type === 'Other' ? (f.first.subType || 'workout').toLowerCase() : f.first.type.toLowerCase()} to kick it off.`]);
  }
  if (c.weather?.show) add('weather', U.temp(c.weather.hottest.tempC), 'your hottest workout', [`And your coldest: ${U.temp(c.weather.coldest.tempC)}.`, 'No weather stopped you.']);
  if (c.gear?.show) add('gear', n0(D(c.gear.top.distM).value), du, [`On ${c.gear.top.name}.`, `${plural(c.gear.top.count, 'outing')}. Give them a thank-you.`]);
  if (c.steps?.show) add('steps', n0(c.steps.total), 'steps', [`About ${n1(c.steps.marathons)} marathons, one step at a time.`, c.steps.best ? `Best day: ${n0(c.steps.best.steps)} on ${shortDate(c.steps.best.date)}.` : null]);
  if (c.rings?.show) add('rings', n0(c.rings.moveClosed), 'days you closed Move', [c.rings.allClosed ? `All three rings: ${plural(c.rings.allClosed, 'day')}.` : null, c.rings.moveStreak >= 3 ? `Longest Move streak: ${c.rings.moveStreak} days.` : null]);
  if (c.heart?.show) {
    const h = c.heart;
    if (h.improved) add('heart', `−${n0(h.drop)}`, 'bpm resting heart rate', [`From ${n0(h.early)} to ${n0(h.late)} bpm over the year.`, 'A calmer, fitter engine.']);
    else add('heart', n0(h.avg), 'bpm resting, on average', [`Lowest: ${h.lowest.bpm} bpm on ${shortDate(h.lowest.date)}.`, 'Steady as you go.']);
  }
  if (c.energy?.show) add('energy', n0(c.energy.kcal), 'calories burned', [`That's ${n0(c.energy.pizzas)} large pizzas.`, c.energy.source === 'active' ? 'Active energy, all day, every day.' : 'Worth every slice.']);

  if (c.summary.show) add('summary', String(year), 'wrapped', [`${plural(deck.count, 'workout')}.`, 'Here’s to the next one.']);
  return order(out);
}

/** Story order, then trim a very full year down to MAX_CARDS. */
export function order(cards, max = MAX_CARDS) {
  const rank = c => { const i = ORDER.indexOf(slot(c.key)); return i < 0 ? ORDER.length : i; };
  let out = cards.map((c, i) => ({ c, i })).sort((a, b) => rank(a.c) - rank(b.c) || a.i - b.i).map(x => x.c);
  for (const k of DROP_FIRST) {
    if (out.length <= max) break;
    const idx = out.map((c, i) => (slot(c.key) === k ? i : -1)).filter(i => i >= 0);
    for (const i of idx.reverse()) if (out.length > max) out.splice(i, 1);
  }
  return out;
}

/** "Top 5" lines for the summary card. */
export function summaryLines(deck, unitPref = 'imperial') {
  const U = units(unitPref);
  return deck.cards.summary.top.map(({ key, value }) => {
    if (key === 'distance') { const d = U.dist(value); return [d.unit === 'km' ? 'Kilometres' : 'Miles', n0(d.value)]; }
    if (key === 'hours') return ['Hours', n0(value)];
    if (key === 'activeDays') return ['Active days', n0(value)];
    if (key === 'elevation') { const e = U.elev(value); return [`Climbed (${e.unit})`, n0(e.value)]; }
    if (key === 'streak') return ['Best streak', `${value} days`];
    if (key === 'count') return ['Workouts', n0(value)];
    if (key === 'topType') return ['Top sport', value];
    if (key === 'prs') return ['All-time bests', n0(value)];
    if (key === 'steps') return ['Steps', n0(value)];
    return [key, String(value)];
  });
}

export { WEEKDAYS };
