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

const DIST = new Set(['Run', 'Ride', 'Walk', 'Hike', 'Swim']);
const VERB = { Run: 'ran', Ride: 'rode', Walk: 'walked', Hike: 'hiked', Swim: 'swam', Strength: 'went', Other: 'went' };
const GERUND = { Run: 'running', Ride: 'riding', Walk: 'walking', Hike: 'hiking', Swim: 'swimming', Strength: 'strength' };
const NOUN = { Run: 'run', Ride: 'ride', Walk: 'walk', Hike: 'hike', Swim: 'swim', Strength: 'session' };
const BUCKET = { dawn: 'before the sun', morning: 'in the morning', midday: 'around lunch', evening: 'after work', night: 'after dark' };

// One bold background per card; text colour picked for AA (checked by scripts/check-contrast.mjs).
export const CARD_COLORS = {
  intro: { bg: '#2D00F7', fg: '#FFFFFF', accent: '#F2FF49' },
  distance: { bg: '#FF4F1F', fg: '#120400', accent: '#120400' },
  time: { bg: '#00C2A8', fg: '#021A16', accent: '#021A16' },
  topSports: { bg: '#C6F432', fg: '#0B0D02', accent: '#0B0D02' },
  topPlaces: { bg: '#FF5DA2', fg: '#1A0210', accent: '#1A0210' },
  map: { bg: '#05070D', fg: '#FFFFFF', accent: '#F2FF49' },
  topRoutes: { bg: '#111111', fg: '#FFFFFF', accent: '#FFB000' },
  routines: { bg: '#111111', fg: '#FFFFFF', accent: '#FFB000' },
  topDays: { bg: '#C1121F', fg: '#FFFFFF', accent: '#FFE66D' },
  topWorkouts: { bg: '#023E8A', fg: '#FFFFFF', accent: '#FFB703' },
  topMonths: { bg: '#F4F1E8', fg: '#16130C', accent: '#C2410C' },
  topBests: { bg: '#FFB000', fg: '#1A1205', accent: '#1A1205' },
  'rec-0': { bg: '#0B3D2E', fg: '#FFFFFF', accent: '#C6F432' },
  'rec-1': { bg: '#3D0B5C', fg: '#FFFFFF', accent: '#FFD23F' },
  topTimes: { bg: '#7B2CF5', fg: '#FFFFFF', accent: '#F2FF49' },
  habits: { bg: '#7B2CF5', fg: '#FFFFFF', accent: '#F2FF49' },
  months: { bg: '#F4F1E8', fg: '#16130C', accent: '#C2410C' },
  bigDays: { bg: '#C1121F', fg: '#FFFFFF', accent: '#FFE66D' },
  peaks: { bg: '#1B4332', fg: '#FFFFFF', accent: '#B7E4C7' },
  bests: { bg: '#FFB000', fg: '#1A1205', accent: '#1A1205' },
  yoy: { bg: '#0E7C66', fg: '#FFFFFF', accent: '#F2FF49' },
  progress: { bg: '#3A86FF', fg: '#05112A', accent: '#05112A' },
  persona: { bg: '#0A0A0A', fg: '#FFFFFF', accent: '#C6F432' },
  summary: { bg: '#F2FF49', fg: '#111111', accent: '#111111' },
  'dive-Run': { bg: '#D55E00', fg: '#14080A', accent: '#14080A' },
  'dive-Ride': { bg: '#0072B2', fg: '#FFFFFF', accent: '#FFE66D' },
  'dive-Walk': { bg: '#009E73', fg: '#04140E', accent: '#04140E' },
  'dive-Hike': { bg: '#E69F00', fg: '#1A1205', accent: '#1A1205' },
  'dive-Swim': { bg: '#56B4E9', fg: '#061826', accent: '#061826' },
  'dive-Strength': { bg: '#2B2D42', fg: '#FFFFFF', accent: '#EF8354' },
};

/** Story order: the hook, the volume, the Top 5s, the moments, growth, who you are. */
export const ORDER = ['intro', 'distance', 'time', 'topSports', 'dive', 'topPlaces', 'map', 'routines', 'topRoutes', 'topTimes', 'habits',
  'months', 'topMonths', 'bigDays', 'topDays', 'topWorkouts', 'bests', 'topBests', 'rec', 'peaks', 'yoy', 'progress', 'persona', 'summary'];
/** When a big year has more than MAX_CARDS, these go first (least essential first). */
export const DROP_FIRST = ['peaks', 'bigDays', 'months', 'dive', 'time', 'topMonths', 'map'];
export const MAX_CARDS = 22;
const slot = key => (key.startsWith('dive-') ? 'dive' : key.startsWith('rec-') ? 'rec' : key);
const pct = x => `${Math.round(x * 100)}%`;
const shortDate = d => (typeof d === 'string' ? new Date(`${d}T12:00:00`) : d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const hms = s => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.round(s % 60); return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; };
export const SPORT_LABEL = { Run: 'Running', Ride: 'Cycling', Walk: 'Walking', Hike: 'Hiking', Swim: 'Swimming', Strength: 'Strength', Other: 'Everything else' };
const hrs = s => (s < 3600 ? `${n0(s / 60)} min` : s >= 36000 ? `${n0(s / 3600)} hrs` : `${n1(s / 3600)} hrs`);
const place = p => `${p.name}${p.region && !/^\d+$/.test(p.region) ? `, ${p.region}` : ''}`;

export function cardCopy(deck, unitPref = 'imperial') {
  const U = units(unitPref);
  const { cards: c, thin, year } = deck;
  const out = [];
  const add = (key, lead, big, unit, lines, extra = {}) => out.push({ key, lead, big, unit, lines: lines.filter(Boolean).slice(0, 2), data: c[key] || null, ...CARD_COLORS[key], ...extra });
  const list = (key, title, items, lines, extra = {}) => add(key, title, items[0].name, '', lines, { kind: 'list', items, ...extra });
  const D = m => U.dist(m), du = D(0).unit, dshort = du === 'miles' ? 'mi' : 'km';
  const totalM = c.distance.totalM || 0;
  const verb = c.mix.top && totalM && c.mix.top.distM / totalM >= 0.7 ? VERB[c.mix.top.type] : 'went';

  if (c.intro.show) add('intro', `In ${year}${c.intro.inProgress ? ' so far' : ''}, you moved on`, n0(c.intro.activeDays), 'days',
    [thin || c.intro.activeDays / c.intro.days < 0.4 ? 'Every one of them counted.' : `That's ${pct(c.intro.activeDays / c.intro.days)} of the year.`, 'Let’s see what you did with them.']);

  if (c.distance.show) {
    const d = D(totalM), cmp = c.distance.comparison;
    add('distance', `You ${verb === 'went' ? 'covered' : verb}`, n0(d.value), d.unit, [
      cmp ? `Like going from ${cmp.a} to ${cmp.b}${cmp.roundTrip ? ' and back' : ''}.${times(cmp.times)}` : 'All under your own power.',
      c.distance.earthPct ? `${pct(c.distance.earthPct)} of the way around the Earth.` : null]);
  }
  if (c.time.show) {
    const cmp = c.time.comparison;
    add('time', 'You spent', n0(c.time.hours), 'hours moving', [
      cmp?.kind === 'days' ? `That's ${plural(cmp.value, 'full day')}, nonstop.` : cmp ? `About ${plural(cmp.value, 'movie')} back to back.` : null,
      c.habits.streak >= 3 ? `Longest streak: ${c.habits.streak} days in a row.` : null]);
  }

  // ── Top 5s ──
  if (c.topSports?.show) {
    const it = c.topSports.items, top = it[0];
    const label = s => SPORT_LABEL[s.name] || s.name;
    list('topSports', it.length === 10 ? 'Your top 10 sports' : 'Your top sports', it.map(s => ({ name: label(s), detail: `${plural(s.count, 'workout')} · ${hrs(s.sec)}${s.distM >= 5000 ? ` · ${n0(D(s.distM).value)} ${dshort}` : ''}`, share: s.share, type: s.type })),
      [`${label(top)} took ${pct(top.share)} of your time.`]);
  }
  const dive = (c.dives || [])[0];
  if (dive && c.topSports?.items[0]?.type === dive.type && (dive.paceSecPerM || dive.speedMps)) {
    const per = dive.paceSecPerM ? `Average pace ${U.pace(dive.paceSecPerM)}.` : `Average speed ${U.speed(dive.speedMps)}.`;
    const longest = dive.longest && dive.longest.distanceM >= 1000 ? `Longest: ${n1(D(dive.longest.distanceM).value)} ${du}.` : null;
    out.push({ key: `dive-${dive.type}`, lead: `Your #1 sport. You logged`, big: n0(dive.count), unit: `${NOUN[dive.type] || 'session'}s`,
      lines: [per, longest].filter(Boolean), data: dive, ...CARD_COLORS[`dive-${dive.type}`] });
  }
  if (c.topPlaces?.show) {
    const it = c.topPlaces.items, max = it[0].count;
    list('topPlaces', it.length === 10 ? 'Your top 10 places' : 'Your top places', it.map(p => ({ name: place(p), detail: `${plural(p.count, 'workout')} · mostly ${(GERUND[p.topType] || 'moving')}`, share: p.count / max })),
      [c.topPlaces.total > it.length ? `${plural(c.topPlaces.total, 'town')} in all. ${it[0].name} was home base.` : `${it[0].name} was home base.`]);
  }
  if (c.map.show && c.map.focus.length >= 8) add('map', 'Your home turf', n0(c.map.focus.length), 'routes, one map',
    [c.topPlaces?.items[0] ? `Every line drawn around ${c.topPlaces.items[0].name}.` : 'Every line is somewhere you went.']);
  if (c.routines?.show) {
    const r = c.routines, h = r.home, it = h.items.slice(0, 6);
    const others = r.towns.slice(1).filter(t => t.name).length;
    // Two outings "to the southeast" are told apart by how far out they reach.
    const label = x => (x.kind === 'dest' && !x.place ? `${n1(D(x.avgFarM).value)} ${dshort} out, ${x.label.replace(/^Out to the /, '')}` : x.label);
    list('routines', `Your ${h.name || 'home'} routines`, it.map(x => ({ name: label(x),
      detail: `${plural(x.count, NOUN[x.type] || 'outing')} · ${n1(D(x.distM / x.count).value)} ${dshort} each`, polyline: x.polyline, type: x.type })),
      [others ? `Plus ${plural(others, 'other town')} on the map.` : `${plural(h.count, 'outing')} from home.`]);
  } else if (c.topRoutes?.show) {
    const it = c.topRoutes.items;
    const kind = r => (r.loop ? 'loop' : r.outBack ? 'out & back' : 'route');
    const nm = r => `${n1(D(r.distanceM).value)} ${dshort} ${kind(r)}${r.place ? ` · ${r.place}` : ''}`;
    list('topRoutes', 'Your routes on repeat', it.map(r => ({ name: nm(r), detail: `${r.count} plays · best ${hms(r.bestSec)}`, polyline: r.polyline, count: r.count, type: r.type })),
      [`Your anthem: ${it[0].count} plays of the same ${it[0].loop ? 'loop' : 'route'}.`]);
  }
  if (c.topTimes?.show) {
    const it = c.topTimes.items;
    list('topTimes', 'Your top times', it.map(t => ({ name: t.label[0].toUpperCase() + t.label.slice(1), detail: plural(t.count, 'workout'), share: t.count / it[0].count })),
      [`${it[0].label[0].toUpperCase() + it[0].label.slice(1)} were your thing.`]);
  } else if (c.habits.show) {
    const h = c.habits;
    add('habits', 'Your favourite day', h.weekday.slice(0, 3).toUpperCase(), `${h.weekday}s`, [`Mostly ${BUCKET[h.bucket]}.`, h.streak >= 3 ? `Longest streak: ${h.streak} days.` : null]);
  }

  // ── Moments ──
  if (c.months?.show && !out.some(x => x.key === 'topMonths') && !(c.topMonths?.show && c.topMonths.items.filter(m => m.sec >= 0.15 * c.topMonths.items[0].sec).length >= 4)) {
    const b = c.months.best;
    add('months', 'Your biggest month was', b.name.toUpperCase(), '', [`${n0(b.sec / 3600)} hours across ${plural(b.count, 'workout')}.`, c.months.activeMonths >= 10 ? `Active in ${c.months.activeMonths} of 12 months.` : null]);
  }
  if (c.bigDays?.show && !c.topDays?.show) {
    const d = c.bigDays.day, w = c.bigDays.week, far = d.distM >= 10000;
    add('bigDays', `On ${shortDate(d.key)}, you went all in`, far ? n1(D(d.distM).value) : n1(d.sec / 3600), far ? `${du} in one day` : 'hours in one day',
      [d.count > 1 ? `${d.count} workouts in one day.` : 'Your biggest single day.', w && w.count > 1 ? `Biggest week: ${n1(w.sec / 3600)} hours from ${shortDate(w.key)}.` : null]);
  }
  if (c.bests?.show) {
    const prs = c.bests.prs, list2 = c.bests.list;
    const top = (prs[0] || list2.find(e => e.key === '5k') || list2[0]);
    const what = e => `${e.label}${e.type === 'Ride' ? ' ride' : ''}`;
    if (prs.length) add('bests', 'You set', n0(prs.length), prs.length === 1 ? 'all-time best' : 'all-time bests', [`Including a ${what(top)} in ${hms(top.time_s)}.`, prs[1] ? `Plus a ${what(prs[1])} in ${hms(prs[1].time_s)}.` : null]);
    else if (list2.length < 2) add('bests', `Your fastest ${what(top)}`, hms(top.time_s), '', [`Best of ${year}.`, list2[1] ? `${what(list2[1])}: ${hms(list2[1].time_s)}.` : null]);
  }
  const day = d => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const sport = x => SPORT_LABEL[x] || x;
  if (c.topMonths?.show && c.topMonths.items.filter(m => m.sec >= 0.15 * c.topMonths.items[0].sec).length >= 4) {
    const max = c.topMonths.items[0].sec, it = c.topMonths.items.filter(m => m.sec >= 0.15 * max);
    list('topMonths', 'Your top months', it.map(m => ({ name: MONTHS[m.month], detail: `${hrs(m.sec)} · ${plural(m.count, 'workout')} · ${plural(m.days, 'active day')}`, share: m.sec / max })),
      [`${MONTHS[it[0].month]} led the way.`]);
  }
  if (c.topDays?.show) {
    const it = c.topDays.items, max = it[0].sec;
    list('topDays', 'Your biggest days', it.map(d => ({ name: day(d.date),
      detail: `${hrs(d.sec)} · ${d.count > 1 ? plural(d.count, 'workout') : sport(d.top).toLowerCase()}${d.distM >= 1000 ? ` · ${n1(D(d.distM).value)} ${dshort}` : ''}`, share: d.sec / max })),
      [`${day(it[0].date)}: your biggest day of ${year}.`]);
  }
  if (c.topWorkouts?.show) {
    const it = c.topWorkouts.items, max = it[0].sec;
    list('topWorkouts', 'Your longest workouts', it.map(w => ({ name: `${w.sport === 'Other' ? 'Workout' : sport(w.sport)} · ${hms(w.sec)}`,
      detail: `${day(w.date)}${w.distM >= 1000 ? ` · ${n1(D(w.distM).value)} ${dshort}` : ''}`, share: w.sec / max })),
      [`Longest: ${hms(it[0].sec)} of ${it[0].sport === 'Other' ? 'working out' : sport(it[0].sport).toLowerCase()}.`]);
  }
  if (c.bests?.show && c.bests.list.length >= 2) {
    const it = c.bests.list.slice(0, 10), what = e => `${e.label}${e.type === 'Ride' ? ' ride' : ''}`;
    const yr = d => (d ? new Date(d).getFullYear() : null);
    const detail = e => e.pr === 'pr' ? `New all-time best · ${hms(e.beatBy)} faster than before`
      : e.pr === 'first' && c.bests.hasHistory ? 'First one ever'
        : e.allTime ? `Best of ${year} · all-time ${hms(e.allTime.time_s)}${yr(e.allTime.date) ? ` (${yr(e.allTime.date)})` : ''}` : `Best of ${year}`;
    const prs = it.filter(e => e.pr === 'pr').length;
    list('topBests', 'Your personal bests', it.map(e => ({ name: `${what(e)} · ${hms(e.time_s)}`, detail: detail(e) })),
      [prs ? `${plural(prs, 'all-time best')} broken this year.` : `Your fastest efforts of ${year}.`]);
  }
  // Records for the sports you do often: longest, fastest, biggest climb and week, against every earlier year.
  (c.records || []).forEach((r, idx) => {
    const noun = r.name === r.type ? (NOUN[r.type] || 'session') : 'session';
    const val = (k, v) => k === 'distance' || (k === 'week' && DIST.has(r.type)) ? `${n1(D(v).value)} ${dshort}` : k === 'time' ? hms(v) : k === 'week' ? hrs(v)
      : k === 'pace' ? U.pace(v) : k === 'speed' ? U.speed(v) : `${n0(U.elev(v).value)} ${U.elev(0).unit}`;
    const what = { distance: `Longest ${noun}`, time: 'Most time out', pace: 'Fastest pace', speed: `Fastest ${noun}`, climb: 'Biggest climb', week: 'Biggest week' };
    const when = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const rows = r.rows.slice(0, 6).map(x => ({ name: `${what[x.kind]} · ${val(x.kind, x.value)}`,
      detail: `${x.kind === 'week' ? `Week of ${when(x.date)}` : when(x.date)}${x.isRecord ? ` · All-time record${x.prior ? `, beat ${val(x.kind, x.prior.value)}` : ''}` : x.prior ? ` · record ${val(x.kind, x.prior.value)} (${x.prior.year})` : ''}` }));
    const label = SPORT_LABEL[r.name] || r.name;
    out.push({ key: `rec-${idx}`, lead: `Your ${label.toLowerCase()} records`, big: rows[0].name, unit: '', kind: 'list', items: rows, data: r,
      lines: [r.records ? `${plural(r.records, 'all-time record')} set in ${year}.` : r.hasHistory ? `Your best ${label.toLowerCase()} of ${year}.` : `${plural(r.count, r.name === r.type ? (NOUN[r.type] || 'workout') : 'workout')} this year.`],
      ...CARD_COLORS[`rec-${idx}`] });
  });
  if (c.peaks.show && c.peaks.everests >= 0.5) {
    const p = c.peaks;
    add('peaks', 'You climbed', n0(U.elev(p.totalElevM).value), `${U.elev(0).unit} up`, [`That's ${n1(p.everests)} Everest${p.everests >= 1.05 || p.everests < 1 ? 's' : ''}.`,
      p.biggestClimb ? `Biggest climb: ${n0(U.elev(p.biggestClimb.elevGainM).value)} ${U.elev(0).unit} in one go.` : null]);
  }
  if (c.yoy?.show) {
    const [u0, u1] = c.yoy.ups;
    const say = u => u.key === 'distM' ? `${n0(D(u.before).value)} → ${n0(D(u.after).value)} ${du}` : u.key === 'sec' ? `${n0(u.before / 3600)} → ${n0(u.after / 3600)} hours`
      : u.key === 'elevM' ? `${n0(U.elev(u.before).value)} → ${n0(U.elev(u.after).value)} ${U.elev(0).unit} climbed` : `${n0(u.before)} → ${n0(u.after)} ${u.label}`;
    const big = u0.pct >= 1 ? `${n1(u0.after / u0.before)}×` : `+${pct(u0.pct)}`;
    add('yoy', `Compared with ${c.yoy.prevYear}`, big, u0.pct >= 1 ? `the ${u0.label}` : `more ${u0.label}`, [`${say(u0)}${c.yoy.sameRange ? ', same dates' : ''}.`, u1 ? (u1.pct >= 1 ? `And ${n1(u1.after / u1.before)}× the ${u1.label}.` : `And +${pct(u1.pct)} ${u1.label}.`) : null]);
  }
  if (c.progress.show) {
    const p = c.progress;
    if (p.kind === 'pace') add('progress', `Your ${p.pace.sport.toLowerCase()} pace got`, `${Math.round(p.pace.change * 100)}%`, 'faster',
      [`${U.pace(p.pace.before)} in Jan–Feb → ${U.pace(p.pace.after)} by Nov–Dec.`, p.pace.byHR ? 'Same heart rate. More speed.' : null]);
    else add('progress', 'You showed up in', `${p.consistency.weeksActive}`, `of ${p.consistency.weeksTotal} weeks`,
      [p.consistency.share >= 0.8 ? 'Almost every single week.' : 'More weeks on than off.', 'Consistency is the whole trick.']);
  }
  if (c.persona.show && !thin) add('persona', 'Your fitness persona', c.persona.name.replace(/^The /, '').toUpperCase(), '',
    [c.persona.why, c.persona.runnerUp && c.persona.runnerUp.id !== 'steady-eddie' ? `Runner-up: ${c.persona.runnerUp.name}.` : null]);

  if (c.summary.show) add('summary', 'Fitness Wrapped', String(year), 'wrapped', [`${plural(deck.count, 'workout')}.`]);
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
