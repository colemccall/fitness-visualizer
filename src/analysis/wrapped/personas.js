/**
 * analysis/wrapped/personas.js
 * The persona rules, all in one place. Evaluated top to bottom; the first rule that
 * matches wins, so put the most specific ones first. Every threshold is visible here
 * and `why` says, in the card's words, which numbers earned it.
 *
 * Inputs (metrics.js personaStats): count, perWeek, kmPerWeek, hoursPerWeek,
 * weeksActiveShare (0-1), streak (days), typesUsed (types ≥8% of activities),
 * topShare (0-1, of time), dawnShare, nightShare, weekendShare (0-1), uniqueAreas.
 */
export const PERSONAS = [
  { id: 'streak-keeper', name: 'The Streak Keeper',
    rule: s => s.streak >= 14,
    why: s => `${s.streak} days in a row. You don't skip.` },
  { id: 'dawn-patroller', name: 'The Dawn Patroller',
    rule: s => s.dawnShare >= 0.4,
    why: s => `${Math.round(s.dawnShare * 100)}% of your workouts started before 8am.` },
  { id: 'night-owl', name: 'The Night Owl',
    rule: s => s.nightShare >= 0.35,
    why: s => `${Math.round(s.nightShare * 100)}% of your workouts happened after 8pm.` },
  { id: 'mileage-monk', name: 'The Mileage Monk',
    rule: s => s.kmPerWeek >= 40 && s.topShare >= 0.6,
    why: s => `${Math.round(s.kmPerWeek)} km a week, mostly one sport. Devotion.` },
  { id: 'weekend-warrior', name: 'The Weekend Warrior',
    rule: s => s.weekendShare >= 0.5,
    why: s => `${Math.round(s.weekendShare * 100)}% of your workouts landed on a Saturday or Sunday.` },
  { id: 'explorer', name: 'The Explorer',
    rule: s => s.uniqueAreas >= 6,
    why: s => `You started workouts in ${s.uniqueAreas} different areas.` },
  { id: 'all-rounder', name: 'The All-Rounder',
    rule: s => s.typesUsed >= 3,
    why: s => `${s.typesUsed} sports in regular rotation.` },
  { id: 'steady-eddie', name: 'The Steady One',
    rule: () => true,
    why: s => `Active in ${Math.round(s.weeksActiveShare * 100)}% of weeks. Quietly consistent.` },
];

export function pickPersona(stats, personas = PERSONAS) {
  const p = personas.find(p => p.rule(stats));
  return { id: p.id, name: p.name, why: p.why(stats) };
}
