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
import { scoped, state } from '../core/state.js';
import { plausibleEfforts } from '../analysis/wrapped/details.js';
import { ensureRoutes } from '../core/data/routes.js';
import { decimate } from '../analysis/activity/streams.js';
import { toWrapped, inYear, yearsWithData, defaultYear } from '../analysis/wrapped/adapter.js';
import { wrappedDeck } from '../analysis/wrapped/metrics.js';
import { cardCopy } from '../analysis/wrapped/copy.js';
import { loadGazetteer } from '../analysis/wrapped/gazetteer.js';
import { buildCards, renderCardCanvas, mapRoutesOf, MAP_INNER, W, H } from '../components/wrapped-cards.js';
import { buildBasemap } from '../components/wrapped-basemap.js';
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

const HIDDEN_KEY = 'wrapped-hidden';
const hiddenKeys = () => { try { return new Set(JSON.parse(safeStorage.get(HIDDEN_KEY) || '[]')); } catch { return new Set(); } };
const saveHidden = set => safeStorage.set(HIDDEN_KEY, JSON.stringify([...set]));
let renderToken = 0;

export async function renderWrapped(param) {
  const root = document.getElementById('view-wrapped');
  const my = ++renderToken;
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
      <div class="wrapped-buttons">
        <button class="bs-btn bs-btn-primary wrapped-play" id="wrapped-play" type="button" disabled>Play your Wrapped</button>
        <button class="bs-btn bs-btn-secondary" id="wrapped-save-all" type="button" disabled>Save all cards</button>
      </div>
      <p class="wrapped-status" id="wrapped-status" role="status" aria-live="polite">Building your Wrapped…</p>
      <h2 class="wrapped-gallery-title">Your cards <span>tap a card to start there; untick to leave it out</span></h2>
      <ol class="wrapped-gallery" id="wrapped-gallery"></ol>
    </div>`;

  root.querySelector('#wrapped-year').addEventListener('change', e => navigate('wrapped', e.target.value, { replace: true }));
  const status = root.querySelector('#wrapped-status');
  let cards;
  const build = async () => {
    status.textContent = 'Building your Wrapped…';
    try {
      cards = await prepare(year, msg => { if (my === renderToken) status.textContent = msg; });
    } catch (err) {
      console.error('Wrapped failed', err);
      status.textContent = '';
      showToast('Could not build your Wrapped. Check the console for details.', { error: true });
      return;
    }
    if (my !== renderToken) return;
    status.textContent = `${cards.length} cards ready.`;
    renderGallery(root, cards, year);
    root.querySelector('#wrapped-play').disabled = false;
    root.querySelector('#wrapped-save-all').disabled = false;
  };
  root.querySelector('#wrapped-trim').addEventListener('change', e => { safeStorage.set(TRIM_KEY, e.target.checked ? '1' : '0'); build(); });
  const included = () => { const h = hiddenKeys(); return cards.filter(c => !h.has(c.key) || c.key === 'summary'); };
  root.querySelector('#wrapped-play').addEventListener('click', e => openPlayer(included(), year, e.currentTarget));
  root.querySelector('#wrapped-save-all').addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    try { await saveAll(included(), year, msg => { status.textContent = msg; }); } finally { btn.disabled = false; }
  });
  root.querySelector('#wrapped-gallery').addEventListener('click', (e) => {
    const box = e.target.closest('input[type=checkbox]');
    if (box) { const h = hiddenKeys(); box.checked ? h.delete(box.value) : h.add(box.value); saveHidden(h); return; }
    const tile = e.target.closest('button[data-key]');
    if (!tile) return;
    const list = included(), at = list.findIndex(c => c.key === tile.dataset.key);
    openPlayer(list, year, tile, Math.max(0, at));
  });
  await build();
}

/** Thumbnails drawn at the final frame (1080×1920 scaled to 1/5). */
function renderGallery(root, cards, year) {
  const ol = root.querySelector('#wrapped-gallery'), hidden = hiddenKeys();
  ol.innerHTML = cards.map((c, i) => `
    <li class="wrapped-tile">
      <button type="button" data-key="${c.key}" aria-label="Play from card ${i + 1}: ${c.lead || ''} ${c.kind === 'list' ? '' : `${c.big} ${c.unit}`}">
        <canvas width="${W / 5}" height="${H / 5}"></canvas>
      </button>
      ${c.key === 'summary' ? '<span class="wrapped-tile-note">Always included</span>' : `<label><input type="checkbox" value="${c.key}" ${hidden.has(c.key) ? '' : 'checked'}> Include</label>`}
    </li>`).join('');
  [...ol.querySelectorAll('canvas')].forEach((cv, i) => {
    const g = cv.getContext('2d'); g.scale(0.2, 0.2); cards[i].draw(g, 1);
  });
}

/** Every included card as a PNG in one ZIP (JSZip is vendored as a global). */
async function saveAll(cards, year, onStatus) {
  const zip = new JSZip();
  for (let i = 0; i < cards.length; i++) {
    onStatus(`Drawing card ${i + 1} of ${cards.length}…`);
    const blob = await new Promise(r => renderCardCanvas(cards[i]).toBlob(r, 'image/png'));
    zip.file(`wrapped-${year}-${String(i + 1).padStart(2, '0')}-${cards[i].key}.png`, blob);
    await new Promise(r => setTimeout(r, 0));
  }
  const out = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(out);
  const a = Object.assign(document.createElement('a'), { href: url, download: `wrapped-${year}.zip` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  onStatus(`Saved ${cards.length} cards.`);
}

/** Load routes, best efforts and health for the year, then deck → copy → drawable cards. */
async function prepare(year, onStatus) {
  const yearOf = a => (a.date instanceof Date ? a.date : new Date(a.date)).getFullYear();
  const everything = scoped();
  const source = everything.filter(a => yearOf(a) === year);
  await ensureRoutes(source, { onProgress: (d, n) => onStatus(`Loading routes… ${d} / ${n}`) });
  // Personal bests need full-resolution points, for this year and every year before it.
  const racer = a => (a.type === 'Run' || a.type === 'Ride') && a.has_route;
  const prior = everything.filter(a => yearOf(a) < year && racer(a));
  if (prior.length) await ensureRoutes(prior, { onProgress: (d, n) => onStatus(`Checking earlier years for personal bests… ${d} / ${n}`) });
  onStatus('Finding personal bests…');
  await new Promise(r => setTimeout(r, 0));
  const withPts = xs => xs.filter(a => racer(a) && a.route_points && a.route_points.length > 1);
  const efforts = { year: plausibleEfforts(withPts(source)), prior: plausibleEfforts(withPts(prior)) };

  const acts = inYear(source.map(a => {
    const pts = a.route_points && a.route_points.length > 1 ? decimate(a.route_points, MAX_ROUTE_PTS) : null;
    return toWrapped(a, pts);
  }), year);
  const units = getUnits();
  onStatus('Naming your places…');
  const nearest = await loadGazetteer();
  const deck = wrappedDeck(acts, year, new Date(), {
    all: everything.map(a => toWrapped(a)), daily: state.health?.daily_by_day || null, summaries: state.summaries, efforts, nearest,
  });
  const copy = cardCopy(deck, units);
  let basemap = null;
  if (copy.some(c => c.key === 'map')) { onStatus('Drawing your map…'); basemap = await buildBasemap(mapRoutesOf(deck, trimOn()), MAP_INNER, { w: W, h: H }); }
  return buildCards(deck, copy, { units, trim: trimOn(), basemap });
}

/** What a screen reader hears for one card. */
const spoken = c => (c.kind === 'list'
  ? `${c.lead}. ${c.items.map((it, i) => `${i + 1}, ${it.name}, ${it.detail}.`).join(' ')} ${c.lines.join(' ')}`
  : `${c.lead ? `${c.lead} ` : ''}${c.big}${c.unit ? ` ${c.unit}` : ''}. ${c.lines.join(' ')}`);

// ── Player ───────────────────────────────────────────────────────────────────
function openPlayer(cards, year, returnFocus, startAt = 0) {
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
      <button type="button" class="wrapped-replay" data-act="replay" hidden>Watch again</button>
      <p class="sr-only" aria-live="polite" id="wrapped-live"></p>
    </div>`;
  document.body.append(el);
  document.body.classList.add('wrapped-open');

  const canvas = el.querySelector('canvas'), g = canvas.getContext('2d');
  const bars = [...el.querySelectorAll('.wrapped-bar i')];
  const live = el.querySelector('#wrapped-live');
  const replay = el.querySelector('[data-act="replay"]');
  replay.addEventListener('click', () => { paused = false; el.classList.remove('paused'); show(0); });
  let index = 0, start = 0, paused = false, pausedAt = 0, raf = 0, closed = false;

  const show = (i) => {
    index = Math.max(0, Math.min(cards.length - 1, i));
    start = performance.now(); pausedAt = 0;
    bars.forEach((b, j) => { b.style.width = j < index ? '100%' : '0%'; });
    const c = cards[index];
    el.style.setProperty('--wrapped-tint', c.bg);
    replay.hidden = true;
    live.textContent = `Card ${index + 1} of ${cards.length}. ${spoken(c)}`;
    canvas.setAttribute('aria-label', live.textContent);
    if (reduce) c.draw(g, 1);
  };
  const tick = (now) => {
    if (closed) return;
    if (!paused) {
      const elapsed = now - start;
      if (!reduce) cards[index].draw(g, Math.min(1, elapsed / (cards[index].animMs || ANIM_MS)));
      bars[index].style.width = `${Math.min(100, (elapsed / Math.max(CARD_MS, (cards[index].animMs || 0) + 2500)) * 100)}%`;
      if (elapsed >= Math.max(CARD_MS, (cards[index].animMs || 0) + 2500)) { if (index < cards.length - 1) show(index + 1); else { bars[index].style.width = '100%'; paused = true; pausedAt = now; replay.hidden = false; } }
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
  let downY = 0;
  tap.addEventListener('pointerdown', (e) => {
    downAt = performance.now(); downY = e.clientY;
    holdTimer = setTimeout(pause, HOLD_MS);
    tap.setPointerCapture?.(e.pointerId);
  });
  const up = (e) => {
    clearTimeout(holdTimer);
    if (!downAt) return;
    const held = performance.now() - downAt; downAt = 0;
    if (e.clientY - downY > 90) { close(); return; }   // swipe down closes, as in other story players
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

  show(startAt);
  raf = requestAnimationFrame(tick);
  el.querySelector('[data-act="close"]').focus({ focusVisible: false });
}

