/**
 * analysis/wrapped/copy.js
 * Deck → the words on each card: { key, big, unit, lines[≤2], bg }. Pure; units passed in.
 * Second person, playful; `thin` (few activities) swaps in gentler lines.
 */
import { WEEKDAYS } from './metrics.js';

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
    pace: secPerM => { const s = secPerM * (imp ? MI : 1000); return `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')} /${imp ? 'mi' : 'km'}`; },
  };
}

const VERB = { Run: 'ran', Ride: 'rode', Walk: 'walked', Hike: 'hiked', Swim: 'swam', Strength: 'went', Other: 'went' };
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
};

export function cardCopy(deck, unitPref = 'imperial') {
  const U = units(unitPref);
  const { cards: c, thin, year } = deck;
  const out = [];
  const add = (key, big, unit, lines) => out.push({ key, big, unit, lines: lines.filter(Boolean).slice(0, 2), ...CARD_COLORS[key] });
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
      thin ? 'Every mile is a mile.' : null]);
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
    const a = c.map.anthem;
    add('map', a ? `${a.count}×` : n0(c.map.routes.length), a ? 'on repeat' : (c.map.routes.length === 1 ? 'route' : 'routes'), a
      ? [`Your anthem route: ${n1(U.dist(a.distanceM).value)} ${U.dist(0).unit}, ${a.count} times.`, 'You know every crack in it.']
      : ['Every line is somewhere you went.', null]);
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
  if (c.persona.show && !thin) add('persona', c.persona.name.replace(/^The /, ''), 'that’s you', [c.persona.why, null]);

  if (c.summary.show) add('summary', String(year), 'wrapped', [`${plural(deck.count, 'workout')}.`, 'Here’s to the next one.']);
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
    return [key, String(value)];
  });
}

export { WEEKDAYS };
