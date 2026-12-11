/**
 * views/wrapped.js
 * Fitness Wrapped: a launcher (year, privacy toggle) and a full-screen story player.
 * The numbers come from analysis/wrapped (pure); the pictures from components/wrapped-cards.
 * Everything is computed here in the browser from the loaded export.
 *
 * Player controls: tap right/left third = next/previous, hold = pause, arrow keys,
 * Space = pause, Esc = close. Each card plays one 1.5s animation (skipped under
 * prefers-reduced-motion), then auto-advances after CARD_MS.
 */
import { scoped } from '../core/state.js';
import { ensureRoutes } from '../core/data/routes.js';
import { decimate } from '../analysis/activity/streams.js';
import { toWrapped, inYear, yearsWithData, defaultYear } from '../analysis/wrapped/adapter.js';
import { wrappedDeck } from '../analysis/wrapped/metrics.js';
import { cardCopy } from '../analysis/wrapped/copy.js';
import { buildCards, renderCardCanvas, W, H } from '../components/wrapped-cards.js';
import { shareCanvas } from '../components/share-card.js';
import { getUnits } from '../core/lib/format.js';
import { safeStorage, prefersReducedMotion } from '../core/lib/util.js';
import { navigate } from '../core/router.js';
import { icon } from '../components/icons.js';
import { showToast } from '../core/lib/ui.js';

const ANIM_MS = 1500, CARD_MS = 6000, HOLD_MS = 220;
const TRIM_KEY = 'wrapped-trim';
const MAX_ROUTE_PTS = 300;

const trimOn = () => safeStorage.get(TRIM_KEY) !== '0';

export async function renderWrapped(param) {
  const root = document.getElementById('view-wrapped');
  const all = scoped().map(a => toWrapped(a));
  const years = yearsWithData(all);
  if (!years.length) { root.innerHTML = '<div class="view-pad"><p class="muted-note">Wrapped needs at least one activity.</p></div>'; return; }
  const asked = Number(param);
  const year = years.includes(asked) ? asked : defaultYear(all);
  const count = inYear(all, year).length;

  root.innerHTML = `
    <div class="wrapped-launch">
      <p class="wrapped-kicker">Fitness Wrapped</p>
      <h1 class="wrapped-title">Your ${year} in motion</h1>
      <p class="wrapped-sub">${count.toLocaleString()} workout${count === 1 ? '' : 's'}, turned into a story you can share. Computed on this device; nothing is uploaded.</p>
      <div class="wrapped-controls">
        <label class="wrapped-field">Year
          <select id="wrapped-year">${years.map(y => `<option value="${y}"${y === year ? ' selected' : ''}>${y}</option>`).join('')}</select>
        </label>
        <label class="wrapped-check"><input type="checkbox" id="wrapped-trim" ${trimOn() ? 'checked' : ''}>
          Hide where routes start and end (trims 300 m)</label>
      </div>
      <button class="bs-btn bs-btn-primary wrapped-play" id="wrapped-play" type="button">Play your Wrapped</button>
      <p class="wrapped-status" id="wrapped-status" role="status" aria-live="polite"></p>
    </div>`;

  root.querySelector('#wrapped-year').addEventListener('change', e => navigate('wrapped', e.target.value, { replace: true }));
  root.querySelector('#wrapped-trim').addEventListener('change', e => safeStorage.set(TRIM_KEY, e.target.checked ? '1' : '0'));
  root.querySelector('#wrapped-play').addEventListener('click', async (e) => {
    const btn = e.currentTarget, status = root.querySelector('#wrapped-status');
    btn.disabled = true;
    try {
      const cards = await prepare(year, (d, n) => { status.textContent = `Loading routes… ${d} / ${n}`; });
      status.textContent = '';
      openPlayer(cards, year, btn);
    } catch (err) {
      console.error('Wrapped failed', err);
      showToast('Could not build your Wrapped. Check the console for details.', { error: true });
    } finally { btn.disabled = false; }
  });
}

/** Load the year's routes, then build deck → copy → drawable cards. */
async function prepare(year, onProgress) {
  const source = scoped().filter(a => {
    const d = a.date instanceof Date ? a.date : new Date(a.date);
    return d.getFullYear() === year;
  });
  await ensureRoutes(source, { onProgress });
  const acts = inYear(source.map(a => {
    const pts = a.route_points && a.route_points.length > 1 ? decimate(a.route_points, MAX_ROUTE_PTS) : null;
    return toWrapped(a, pts);
  }), year);
  const units = getUnits();
  const deck = wrappedDeck(acts, year);
  return buildCards(deck, cardCopy(deck, units), { units, trim: trimOn() });
}

// ── Player ───────────────────────────────────────────────────────────────────
function openPlayer(cards, year, returnFocus) {
  const reduce = prefersReducedMotion();
  const el = document.createElement('div');
  el.className = 'wrapped-player';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', `Your ${year} Wrapped`);
  el.innerHTML = `
    <div class="wrapped-stage">
      <div class="wrapped-bars">${cards.map(() => '<span class="wrapped-bar"><i></i></span>').join('')}</div>
      <canvas width="${W}" height="${H}" class="wrapped-canvas"></canvas>
      <div class="wrapped-tap" aria-hidden="true"></div>
      <div class="wrapped-actions">
        <button type="button" class="wrapped-btn" data-act="share" aria-label="Save this card as an image">${icon('share')}</button>
        <button type="button" class="wrapped-btn" data-act="close" aria-label="Close Wrapped">${icon('close')}</button>
      </div>
      <p class="sr-only" aria-live="polite" id="wrapped-live"></p>
    </div>`;
  document.body.append(el);
  document.body.classList.add('wrapped-open');

  const canvas = el.querySelector('canvas'), g = canvas.getContext('2d');
  const bars = [...el.querySelectorAll('.wrapped-bar i')];
  const live = el.querySelector('#wrapped-live');
  let index = 0, start = 0, paused = false, pausedAt = 0, raf = 0, closed = false;

  const show = (i) => {
    index = Math.max(0, Math.min(cards.length - 1, i));
    start = performance.now(); pausedAt = 0;
    bars.forEach((b, j) => { b.style.width = j < index ? '100%' : '0%'; });
    const c = cards[index];
    live.textContent = `Card ${index + 1} of ${cards.length}. ${c.big} ${c.unit}. ${c.lines.join(' ')}`;
    canvas.setAttribute('aria-label', live.textContent);
    if (reduce) c.draw(g, 1);
  };
  const tick = (now) => {
    if (closed) return;
    if (!paused) {
      const elapsed = now - start;
      if (!reduce) cards[index].draw(g, Math.min(1, elapsed / ANIM_MS));
      bars[index].style.width = `${Math.min(100, (elapsed / CARD_MS) * 100)}%`;
      if (elapsed >= CARD_MS) { if (index < cards.length - 1) show(index + 1); else { bars[index].style.width = '100%'; paused = true; pausedAt = now; } }
    }
    raf = requestAnimationFrame(tick);
  };
  const pause = () => { if (!paused) { paused = true; pausedAt = performance.now(); el.classList.add('paused'); } };
  const resume = () => { if (paused) { start += performance.now() - pausedAt; paused = false; el.classList.remove('paused'); } };
  const close = () => {
    closed = true; cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey, true);
    el.remove(); document.body.classList.remove('wrapped-open');
    returnFocus?.focus();
  };

  // Tap vs hold on the stage.
  const tap = el.querySelector('.wrapped-tap');
  let downAt = 0, holdTimer = 0;
  tap.addEventListener('pointerdown', (e) => {
    downAt = performance.now();
    holdTimer = setTimeout(pause, HOLD_MS);
    tap.setPointerCapture?.(e.pointerId);
  });
  const up = (e) => {
    clearTimeout(holdTimer);
    if (!downAt) return;
    const held = performance.now() - downAt; downAt = 0;
    if (held >= HOLD_MS) { resume(); return; }
    const r = tap.getBoundingClientRect();
    if (e.clientX - r.left < r.width / 3) show(index - 1); else if (index < cards.length - 1) show(index + 1);
    if (paused && index < cards.length - 1) resume();
  };
  tap.addEventListener('pointerup', up);
  tap.addEventListener('pointercancel', () => { clearTimeout(holdTimer); downAt = 0; resume(); });
  tap.addEventListener('contextmenu', e => e.preventDefault());

  el.querySelector('[data-act="close"]').addEventListener('click', close);
  el.querySelector('[data-act="share"]').addEventListener('click', async () => {
    pause();
    const c = cards[index];
    await shareCanvas(renderCardCanvas(c), `wrapped-${year}-${String(index + 1).padStart(2, '0')}-${c.key}.png`);
  });
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); show(index + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); show(index - 1); }
    else if (e.key === ' ' && !e.target.closest?.('button, input, select, textarea')) {
      e.preventDefault(); paused ? resume() : pause();
    }
  };
  document.addEventListener('keydown', onKey, true);

  show(0);
  raf = requestAnimationFrame(tick);
  el.querySelector('[data-act="close"]').focus({ focusVisible: false });
}

