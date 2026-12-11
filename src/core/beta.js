/**
 * core/beta.js
 * Features that are in the code but not yet in the published app (Plan, the
 * legacy Stats page). They show only for someone who has opened the app once
 * with ?beta=1; ?beta=0 turns them off again. Nothing else changes: data
 * parsed and stored for them is kept either way.
 */

import { safeStorage } from './lib/util.js';

const KEY = 'fitness-beta';
export const BETA_VIEWS = new Set(['plan', 'charts', 'wrapped']);

/** Read ?beta=1 / ?beta=0 from the URL once at boot and remember it. */
export function initBeta(search = (typeof location !== 'undefined' ? location.search : '')) {
  const v = new URLSearchParams(search).get('beta');
  if (v === '1') safeStorage.set(KEY, '1');
  else if (v === '0') safeStorage.remove(KEY);
  return isBeta();
}

export function isBeta() { return safeStorage.get(KEY) === '1'; }

export function setBeta(on) { safeStorage.set(KEY, on ? '1' : '0'); }

/** Is this view hidden because it is a beta feature and beta is off? */
export function betaHidden(view) { return BETA_VIEWS.has(view) && !isBeta(); }
