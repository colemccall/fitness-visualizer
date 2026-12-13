/**
 * core/data/session.js
 * Session-only data. IndexedDB outlives the browser, so on its own the app would show the last
 * person's workouts to whoever opens it next. Each tab marks itself in sessionStorage (which
 * survives a reload, not a closed tab); a tab without the mark asks other open tabs of the app
 * over a BroadcastChannel whether anyone is still here. Nobody answers → a new session → wipe.
 * So: reload keeps your data, a second tab shares it, closing the browser clears it.
 */
import { clearAll } from './store.js';

const MARK = 'fitness-session';
const CHANNEL = 'fitness-session';
let channel = null;

/** Answer "anyone here?" for as long as this tab is open. */
function listen() {
  if (channel || typeof BroadcastChannel === 'undefined') return;
  channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (e) => { if (e.data === 'ping') channel.postMessage('here'); };
}

function otherTabAlive(ms = 250) {
  if (typeof BroadcastChannel === 'undefined') return Promise.resolve(false);
  return new Promise(resolve => {
    const ch = new BroadcastChannel(CHANNEL);
    const done = v => { clearTimeout(t); ch.close(); resolve(v); };
    const t = setTimeout(() => done(false), ms);
    ch.onmessage = (e) => { if (e.data === 'here') done(true); };
    ch.postMessage('ping');
  });
}

/** @returns {Promise<boolean>} true when stored data was wiped (a new session). */
export async function startSession() {
  let marked = false;
  try { marked = sessionStorage.getItem(MARK) === '1'; } catch { /* private mode quirks */ }
  let wiped = false;
  if (!marked && !(await otherTabAlive())) { await clearAll(); wiped = true; }
  try { sessionStorage.setItem(MARK, '1'); } catch { /* ignore */ }
  listen();
  return wiped;
}
