/**
 * components/wrapped-cards.js
 * Every Wrapped card is one function draw(g, t) onto a 1080×1920 canvas, t ∈ [0,1] being
 * its single ~1.5s animation. The player animates t on screen; the PNG export calls
 * draw(g, 1) on an offscreen canvas, so the shared image is exactly what was on screen.
 *
 * Three layouts:
 *  - hero:  lead phrase → one huge condensed number → unit → two lines, and a bold
 *           full-strength visual in the bottom band (y ≥ 1420), never behind the text.
 *  - list:  Spotify-style Top 5: huge title, ranked rows, #1 inverted on a solid band.
 *  - map:   full-bleed glowing routes (projected polylines, no tiles, so no CORS taint).
 */
import { projectRoute } from '../analysis/activity/share.js';
import { trimEnds } from '../analysis/wrapped/adapter.js';
import { summaryLines, SPORT_LABEL } from '../analysis/wrapped/copy.js';
import { typeColor as baseColor } from '../design-system/activity-colors.js';
import { fitProjection } from './wrapped-basemap.js';

export const W = 1080, H = 1920;
const PAD = 84;
const SANS = '"Inter", system-ui, sans-serif';
const COND = '"Barlow Condensed", "Arial Narrow", "Inter", system-ui, sans-serif';
const clamp = x => Math.min(1, Math.max(0, x));
const ease = t => 1 - Math.pow(1 - clamp(t), 3);
const easeBack = t => { const x = clamp(t), c = 1.7; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const typeColor = t => (t === 'Strength' ? '#CC79A7' : baseColor(t));
const BAND = { x: PAD, y: 1420, w: W - 2 * PAD, h: 360 };

const TITLES = {
  intro: 'Your year', distance: 'Distance', time: 'Time', topSports: 'Top sports', topPlaces: 'Top places', map: 'Home turf',
  topRoutes: 'On repeat', routines: 'Routines', topDays: 'Biggest days', topWorkouts: 'Longest', topMonths: 'Top months', topBests: 'Personal bests', topTimes: 'Top times', habits: 'Habits', months: 'Your month', bigDays: 'Biggest day', bests: 'Personal bests',
  peaks: 'Climbing', yoy: 'Year over year', progress: 'Progress', persona: 'Persona', summary: 'Your Wrapped',
};
export const titleFor = key => (key.startsWith('rec-') ? 'Records' : key.startsWith('dive-') ? `${SPORT_LABEL[key.slice(5)] || 'Sport'}` : TITLES[key] || '');
const slotOf = key => (key.startsWith('dive-') ? 'dive' : key);

// ── text helpers ─────────────────────────────────────────────────────────────
function fitFont(g, text, family, weight, max, width, min = 40) {
  let size = max;
  g.font = `${weight} ${size}px ${family}`;
  while (size > min && g.measureText(text).width > width) { size -= 6; g.font = `${weight} ${size}px ${family}`; }
  return size;
}
function wrap(g, text, width) {
  const words = String(text).split(/\s+/), out = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (g.measureText(next).width > width && line) { out.push(line); line = w; } else line = next;
  }
  if (line) out.push(line);
  return out;
}
/** "1,234" "12%" "1.3" "+23%" → animated string at progress e; times and words are shown as is. */
export function countUp(big, e) {
  const m = /^([+−-]?)([\d,]+(?:\.\d)?)(.*)$/.exec(big);
  if (!m || big.includes(':')) return big;
  const [, sign, digits, rest] = m;
  const target = parseFloat(digits.replace(/,/g, ''));
  const dec = digits.includes('.');
  const v = target * e;
  return sign + (dec ? (Math.round(v * 10) / 10).toFixed(1) : Math.round(v).toLocaleString('en-US')) + rest;
}
function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

/** Chrome shared by every card: kicker pill top-left, year top-right, footer. */
function chrome(g, card, year) {
  const label = titleFor(card.key).toUpperCase();
  g.font = `800 34px ${SANS}`; g.textBaseline = 'middle'; g.textAlign = 'left';
  const w = g.measureText(label).width + 52;
  g.fillStyle = card.fg; roundRect(g, PAD, 110, w, 66, 33); g.fill();
  g.fillStyle = card.bg; g.fillText(label, PAD + 26, 144);
  // Nothing top-right: the player's share and close buttons sit there.
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  g.fillStyle = card.fg; g.globalAlpha = 0.85; g.font = `600 30px ${SANS}`;
  g.fillText(`Fitness Wrapped ${year} · made on your device`, PAD, H - 70);
  g.globalAlpha = 1;
}

// ── hero layout ──────────────────────────────────────────────────────────────
function hero(g, card, t, ctx, visual) {
  const e = ease(t);
  g.fillStyle = card.bg; g.fillRect(0, 0, W, H);
  if (visual) { g.save(); visual(g, e, t); g.restore(); }
  chrome(g, card, ctx.year);
  g.fillStyle = card.fg; g.textAlign = 'left';
  g.font = `800 66px ${SANS}`;
  let y = 400;
  for (const l of wrap(g, card.lead || '', W - 2 * PAD).slice(0, 2)) { g.fillText(l, PAD, y); y += 80; }
  // The number: as big as the width allows, with a little overshoot as it lands.
  const isWord = !/\d/.test(card.big);
  const size = fitFont(g, card.big, COND, 700, isWord ? 300 : 500, W - 2 * PAD, 90);
  const s = 0.86 + 0.14 * easeBack(t * 1.4);
  const base = y - 20 + size * 0.82;
  g.save(); g.translate(PAD - 6, base); g.scale(s, s);
  g.font = `700 ${size}px ${COND}`; g.fillStyle = card.accent;
  g.fillText(isWord ? card.big : countUp(card.big, e), 0, 0);
  g.restore();
  y = base + 20;
  if (card.unit) { g.fillStyle = card.fg; g.font = `700 104px ${COND}`; y += 96; g.fillText(card.unit.toUpperCase(), PAD, y); }
  // Supporting lines land after the number.
  g.globalAlpha = clamp((t - 0.45) / 0.35); g.fillStyle = card.fg;
  g.font = `600 50px ${SANS}`; y += 100;
  for (const line of card.lines) for (const l of wrap(g, line, W - 2 * PAD)) { if (y > BAND.y - 20) break; g.fillText(l, PAD, y); y += 66; }
  g.globalAlpha = 1;
}

// ── list layout (Top 5) ──────────────────────────────────────────────────────
function list(g, card, t, ctx) {
  g.fillStyle = card.bg; g.fillRect(0, 0, W, H);
  chrome(g, card, ctx.year);
  g.fillStyle = card.fg; g.textAlign = 'left';
  // Title in two lines: "YOUR TOP" / "SPORTS".
  const words = card.lead.toUpperCase().split(' ');
  const l1 = words.slice(0, -1).join(' '), l2 = words.at(-1);
  g.font = `700 120px ${COND}`; g.fillText(l1, PAD, 350);
  const s2 = fitFont(g, l2, COND, 700, 230, W - 2 * PAD);
  g.font = `700 ${s2}px ${COND}`; g.fillText(l2, PAD - 4, 350 + s2 * 0.86);
  const items = card.items.slice(0, 10), compact = items.length > 5, top = compact ? 610 : 640, rowH = compact ? 106 : 196;
  const F = compact ? { rank: 76, rankY: 78, name: 44, nameY: 44, det: 28, detY: 84, gap: 84, glyph: 84 } : { rank: 150, rankY: 140, name: 64, nameY: 74, det: 38, detY: 130, gap: 120, glyph: 140 };
  items.forEach((it, i) => {
    const p = ease(t * 1.6 - i * (compact ? 0.07 : 0.12)), y = top + i * rowH, x = PAD + (1 - p) * 140;
    if (p <= 0) return;
    g.globalAlpha = p;
    const first = i === 0;
    if (first) { g.fillStyle = card.fg; roundRect(g, x - 24, y - (compact ? 8 : 18), W - 2 * PAD + 48, rowH - (compact ? 8 : 14), compact ? 20 : 28); g.fill(); }
    else if (it.share) { g.fillStyle = card.fg; g.globalAlpha = p * 0.12; roundRect(g, x - 24, y - (compact ? 8 : 18), (W - 2 * PAD + 48) * Math.max(0.12, it.share) * p, rowH - (compact ? 8 : 14), compact ? 20 : 28); g.fill(); g.globalAlpha = p; }
    const ink = first ? card.bg : card.fg;
    g.fillStyle = ink; g.font = `700 ${F.rank}px ${COND}`; g.textAlign = 'left';
    g.fillText(String(i + 1), x, y + F.rankY);
    const hasGlyph = !!it.polyline;
    const textX = x + F.gap, textW = W - PAD - textX - (hasGlyph ? F.glyph + 30 : 10);
    const ns = fitFont(g, it.name, SANS, 800, first && !compact ? F.name : F.name - (compact ? 0 : 8), textW, 28);
    g.font = `800 ${ns}px ${SANS}`; g.fillText(it.name, textX, y + F.nameY);
    const ds = fitFont(g, it.detail, SANS, 600, F.det, textW, 22);
    g.font = `600 ${ds}px ${SANS}`; g.fillText(it.detail, textX, y + F.detY);
    if (hasGlyph) glyph(g, it.polyline, { x: W - PAD - F.glyph - 10, y: y + 4, w: F.glyph, h: F.glyph }, ink, p);
  });
  g.globalAlpha = clamp((t - 0.6) / 0.3); g.fillStyle = card.fg; g.font = `700 46px ${SANS}`;
  let ly = top + items.length * rowH + 50;
  for (const l of wrap(g, card.lines[0] || '', W - 2 * PAD)) { if (ly > H - 130) break; g.fillText(l, PAD, ly); ly += 60; }
  g.globalAlpha = 1;
}
function glyph(g, polyline, box, color, p) {
  const xy = projectRoute(polyline.map(([lat, lng]) => ({ lat, lng })), { ...box, maxPts: 200 });
  if (xy.length < 2) return;
  g.strokeStyle = color; g.lineWidth = 7; g.lineJoin = 'round'; g.lineCap = 'round';
  strokePartial(g, xy, p);
}

// ── maps ─────────────────────────────────────────────────────────────────────
function projectAll(routes, box) {
  const all = routes.flatMap(r => r.polyline.map(([lat, lng]) => ({ lat, lng })));
  if (all.length < 2) return [];
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const p of all) { minLat = Math.min(minLat, p.lat); maxLat = Math.max(maxLat, p.lat); minLng = Math.min(minLng, p.lng); maxLng = Math.max(maxLng, p.lng); }
  const corners = projectRoute([{ lat: minLat, lng: minLng }, { lat: maxLat, lng: maxLng }], { ...box, maxPts: 2 });
  if (corners.length < 2) return [];
  const sx = (corners[1].x - corners[0].x) / Math.max(1e-12, maxLng - minLng);
  const sy = (corners[0].y - corners[1].y) / Math.max(1e-12, maxLat - minLat);
  return routes.map(r => ({ ...r, xy: r.polyline.map(([lat, lng]) => ({ x: corners[0].x + (lng - minLng) * sx, y: corners[0].y - (lat - minLat) * sy })) }));
}
function strokePartial(g, xy, frac) {
  const n = Math.max(2, Math.ceil(xy.length * frac));
  g.beginPath(); g.moveTo(xy[0].x, xy[0].y);
  for (let i = 1; i < Math.min(n, xy.length); i++) g.lineTo(xy[i].x, xy[i].y);
  g.stroke();
}
export function drawGlowRoutes(g, projected, e, { width = 3, highlight = null } = {}) {
  g.globalCompositeOperation = 'lighter';
  g.lineJoin = 'round'; g.lineCap = 'round';
  const alpha = Math.max(0.16, Math.min(0.6, 7 / Math.sqrt(projected.length + 1)));
  for (const pass of [{ w: width * 5, a: alpha * 0.25 }, { w: width, a: alpha }]) {
    g.lineWidth = pass.w; g.globalAlpha = pass.a;
    for (const r of projected) { g.strokeStyle = typeColor(r.type); strokePartial(g, r.xy, e); }
  }
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  if (highlight && highlight.length > 1) {
    g.shadowColor = '#FFFFFF'; g.shadowBlur = 30; g.strokeStyle = '#FFFFFF'; g.lineWidth = width * 2.6;
    strokePartial(g, highlight, e); g.shadowBlur = 0;
  }
}
/** Where the routes sit on the map card; the basemap covers the whole card. */
export const MAP_INNER = { x: 70, y: 660, w: W - 140, h: 1060 };
const MAP_INK = '#FFC53D';
const monthLabel = d => d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }).toUpperCase();
/**
 * Timelapse: routes appear in date order over a dark basemap with place labels; the newest
 * few glow white, the month ticks along at the bottom. t=1 (export, reduced motion) = all.
 */
function mapCard(g, card, t, ctx) {
  const e = clamp(t);
  const bm = ctx.basemap || fitProjection(ctx.routes, MAP_INNER);
  g.fillStyle = card.bg; g.fillRect(0, 0, W, H);
  if (bm?.canvas) { g.drawImage(bm.canvas, 0, 0); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 0, W, H); }
  if (bm && ctx.mapRoutes.length) {
    const rs = ctx.mapRoutes, n = rs.length, k = Math.max(1, Math.ceil(e * n));
    g.lineJoin = 'round'; g.lineCap = 'round';
    const path = r => { g.beginPath(); r.polyline.forEach(([lat, lng], i) => { const q = bm.project(lat, lng); i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y); }); g.stroke(); };
    g.globalCompositeOperation = 'lighter';
    const alpha = Math.max(0.18, Math.min(0.7, 8 / Math.sqrt(n + 1)));
    g.strokeStyle = MAP_INK;
    for (const [w, a] of [[14, alpha * 0.18], [4, alpha]]) { g.lineWidth = w; g.globalAlpha = a; for (let i = 0; i < k; i++) path(rs[i]); }
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    if (e < 1) {
      g.strokeStyle = '#FFFFFF'; g.shadowColor = '#FFFFFF'; g.shadowBlur = 24; g.lineWidth = 6;
      for (let i = Math.max(0, k - 3); i < k; i++) path(rs[i]);
      g.shadowBlur = 0;
    }
    const d = rs[k - 1].start;
    if (d instanceof Date) {
      g.fillStyle = 'rgba(0,0,0,0.55)'; roundRect(g, PAD - 20, H - 250, 420, 110, 24); g.fill();
      g.fillStyle = MAP_INK; g.font = `700 84px ${COND}`; g.textAlign = 'left';
      g.fillText(e < 1 ? monthLabel(d) : `${ctx.year}`, PAD, H - 165);
    }
  }
  // Scrim behind the headline so it reads over any map.
  const grad = g.createLinearGradient(0, 480, 0, 700);
  grad.addColorStop(0, card.bg); grad.addColorStop(1, 'rgba(5,7,13,0)');
  g.fillStyle = card.bg; g.fillRect(0, 0, W, 480); g.fillStyle = grad; g.fillRect(0, 480, W, 220);
  chrome(g, card, ctx.year);
  g.fillStyle = card.accent; g.textAlign = 'left';
  const size = fitFont(g, card.big, COND, 700, 280, W - 2 * PAD);
  const shown = ctx.mapRoutes.length ? String(Math.max(1, Math.ceil(e * ctx.mapRoutes.length))) : card.big;
  g.font = `700 ${size}px ${COND}`; g.fillText(e < 1 ? shown : card.big, PAD - 6, 420);
  g.fillStyle = card.fg; g.font = `700 72px ${COND}`; g.fillText(card.unit.toUpperCase(), PAD, 510);
  g.font = `600 40px ${SANS}`; g.fillText(card.lines[0] || '', PAD, 575);
  if (ctx.basemap?.canvas) { g.globalAlpha = 0.8; g.font = `500 22px ${SANS}`; g.textAlign = 'right'; g.fillText('Basemap © Esri, HERE, Garmin, © OpenStreetMap contributors', W - PAD, H - 40); g.globalAlpha = 1; g.textAlign = 'left'; }
}

// ── hero visuals: bold, full strength, all inside BAND ───────────────────────
const fmtTime = s => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.round(s % 60); return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; };
const VISUALS = {
  intro(g, e, card) {
    const days = card.data.perDay, cols = Math.ceil(days.length / 7), gap = 3;
    const cw = (BAND.w - gap * (cols - 1)) / cols, ch = (BAND.h - gap * 6) / 7;
    const shown = Math.floor(days.length * e);
    for (let i = 0; i < Math.min(shown, card.data.days); i++) {
      const x = BAND.x + Math.floor(i / 7) * (cw + gap), y = BAND.y + (i % 7) * (ch + gap);
      g.fillStyle = days[i] > 0 ? card.accent : card.fg; g.globalAlpha = days[i] > 0 ? 1 : 0.14;
      g.fillRect(x, y, cw, ch);
    }
  },
  distance(g, e, card) {
    const cmp = card.data.comparison, y = BAND.y + 150, x0 = BAND.x + 30, x1 = BAND.x + BAND.w - 30;
    g.strokeStyle = card.fg; g.lineWidth = 16; g.lineCap = 'round'; g.setLineDash([4, 40]);
    g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + (x1 - x0) * e, y); g.stroke(); g.setLineDash([]);
    g.fillStyle = card.fg;
    for (const [x, show] of [[x0, true], [x1, e > 0.95]]) if (show) { g.beginPath(); g.arc(x, y, 34, 0, 7); g.fill(); }
    if (cmp) {
      g.font = `700 64px ${COND}`; g.textAlign = 'left'; g.fillText(cmp.a.toUpperCase(), x0 - 30, y + 120);
      g.globalAlpha = e > 0.95 ? 1 : 0; g.textAlign = 'right'; g.fillText(cmp.b.toUpperCase(), x1 + 30, y + 120);
    }
  },
  time(g, e, card) {
    const cx = W / 2, cy = BAND.y + BAND.h / 2, r = 120;
    g.fillStyle = card.fg; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * e); g.closePath(); g.fill();
    g.strokeStyle = card.fg; g.lineWidth = 10; g.beginPath(); g.arc(cx, cy, r + 24, 0, 7); g.stroke();
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.beginPath(); g.moveTo(cx + Math.cos(a) * (r + 40), cy + Math.sin(a) * (r + 40)); g.lineTo(cx + Math.cos(a) * (r + 62), cy + Math.sin(a) * (r + 62)); g.stroke(); }
  },
  dive(g, e, card) {
    g.fillStyle = card.fg;
    for (let i = 0; i < 9; i++) { const h = BAND.h * (0.3 + 0.7 * ((i * 37) % 10) / 10) * e; g.fillRect(BAND.x + i * 102, BAND.y + BAND.h - h, 70, h); }
  },
  habits(g, e, card) {
    const counts = card.data.weekdayCounts, max = Math.max(...counts, 1), order = [1, 2, 3, 4, 5, 6, 0], labels = 'MTWTFSS', bw = 104, gap = (BAND.w - 7 * bw) / 6;
    order.forEach((d, i) => {
      const h = (BAND.h - 70) * counts[d] / max * e, x = BAND.x + i * (bw + gap), base = BAND.y + BAND.h - 70;
      g.fillStyle = counts[d] === max ? card.accent : card.fg; g.globalAlpha = counts[d] === max ? 1 : 0.5; g.fillRect(x, base - h, bw, h);
      g.globalAlpha = 1; g.fillStyle = card.fg; g.font = `700 48px ${COND}`; g.textAlign = 'center'; g.fillText(labels[i], x + bw / 2, base + 60);
    });
  },
  months(g, e, card) {
    const ms = card.data.months, best = card.data.best, max = Math.max(...ms.map(m => m.sec), 1), bw = 60, gap = (BAND.w - 12 * bw) / 11, base = BAND.y + BAND.h - 60;
    ms.forEach((m, i) => {
      const h = (BAND.h - 60) * (m.sec / max) * e, x = BAND.x + i * (bw + gap);
      g.fillStyle = m === best ? card.accent : card.fg; g.globalAlpha = m === best ? 1 : 0.35; g.fillRect(x, base - h, bw, h);
      g.globalAlpha = 1; g.fillStyle = card.fg; g.font = `700 40px ${COND}`; g.textAlign = 'center'; g.fillText(m.name[0], x + bw / 2, base + 50);
    });
  },
  bigDays(g, e, card) {
    const cx = W / 2, cy = BAND.y + BAND.h / 2;
    g.fillStyle = card.accent; g.beginPath();
    for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2, r = (i % 2 ? 90 : 175) * easeBack(e); g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
    g.closePath(); g.fill();
  },
  bests(g, e, card) {
    const rows = card.data.list.slice(0, 3), rh = BAND.h / 3;
    rows.forEach((r, i) => {
      const y = BAND.y + i * rh + rh * 0.7;
      g.globalAlpha = clamp(e * 3 - i); g.fillStyle = card.fg;
      g.font = `700 64px ${COND}`; g.textAlign = 'left'; g.fillText(`${r.label}${r.type === 'Ride' ? ' ride' : ''}`.toUpperCase(), BAND.x, y);
      g.font = `700 84px ${COND}`; g.textAlign = 'right'; g.fillText(fmtTime(r.time_s), BAND.x + BAND.w - (r.pr === 'pr' ? 110 : 0), y);
      if (r.pr === 'pr') { roundRect(g, BAND.x + BAND.w - 90, y - 50, 90, 52, 26); g.fill(); g.fillStyle = card.bg; g.font = `800 30px ${SANS}`; g.textAlign = 'center'; g.fillText('PR', BAND.x + BAND.w - 45, y - 14); }
    });
  },
  peaks(g, e, card) {
    g.fillStyle = card.accent;
    const b = H - 130; // stops above the footer line
    g.beginPath(); g.moveTo(0, b); g.lineTo(0, b - 120 * e); g.lineTo(W * 0.3, b - 340 * e); g.lineTo(W * 0.45, b - 220 * e);
    g.lineTo(W * 0.68, b - 370 * e); g.lineTo(W, b - 160 * e); g.lineTo(W, b); g.fill();
  },
  yoy(g, e, card) {
    const u = card.data.ups[0], max = Math.max(u.before, u.after), bw = BAND.w;
    g.fillStyle = card.fg; g.font = `700 56px ${COND}`; g.textAlign = 'left';
    g.fillText(String(card.data.prevYear), BAND.x, BAND.y + 40);
    g.globalAlpha = 0.5; g.fillRect(BAND.x, BAND.y + 60, bw * (u.before / max) * e, 100);
    g.globalAlpha = 1; g.fillText(String(card.data.prevYear + 1), BAND.x, BAND.y + 220);
    g.fillStyle = card.accent; g.fillRect(BAND.x, BAND.y + 240, bw * (u.after / max) * e, 100);
  },
  progress(g, e, card) {
    const p = card.data;
    g.fillStyle = card.fg;
    if (p.kind === 'pace') {
      g.globalAlpha = 0.45; g.fillRect(BAND.x, BAND.y + 60, BAND.w * e, 100);
      g.globalAlpha = 1; g.fillRect(BAND.x, BAND.y + 220, BAND.w * (p.pace.after / p.pace.before) * e, 100);
    } else {
      const { weeksActive, weeksTotal } = p.consistency, cols = 13, gap = 10, cell = (BAND.w - gap * (cols - 1)) / cols, ch = Math.min(cell, (BAND.h - gap * 3) / 4);
      for (let i = 0; i < weeksTotal * e && i < 52; i++) {
        g.globalAlpha = i < weeksActive ? 1 : 0.18;
        g.fillRect(BAND.x + (i % cols) * (cell + gap), BAND.y + Math.floor(i / cols) * (ch + gap), cell, ch);
      }
    }
  },
  persona(g, e, card) {
    g.strokeStyle = card.accent; g.lineWidth = 14;
    for (let i = 0; i < 6; i++) { g.globalAlpha = 1 - i * 0.14; g.beginPath(); g.arc(W / 2, BAND.y + BAND.h / 2 + 20, Math.max(0, (26 + i * 28) * easeBack(e)), 0, 7); g.stroke(); }
  },
};

// ── summary ──────────────────────────────────────────────────────────────────
function drawSummary(g, card, t, ctx) {
  const e = ease(t), d = ctx.deck.cards.summary;
  g.fillStyle = card.bg; g.fillRect(0, 0, W, H);
  chrome(g, card, ctx.year);
  g.fillStyle = card.fg; g.textAlign = 'left';
  g.font = `700 300px ${COND}`; g.fillText(String(ctx.year), PAD - 8, 470);
  g.font = `700 110px ${COND}`; g.fillText('WRAPPED', PAD, 580);
  const tt = ctx.deck.cards.topTimes;
  const left = { title: 'TOP SPORTS', rows: (d.sports || []).map(s => SPORT_LABEL[s.name] || s.name) };
  const right = (d.places || []).length >= 2 ? { title: 'TOP PLACES', rows: d.places.map(p => p.name) }
    : tt?.show ? { title: 'TOP TIMES', rows: tt.items.map(x => x.label[0].toUpperCase() + x.label.slice(1)) } : null;
  const cols = [left, right].filter(c => c && c.rows.length >= 2);
  const cw = (W - 2 * PAD - 40) / 2;
  cols.forEach((c, ci) => {
    const x = PAD + ci * (cw + 40);
    g.globalAlpha = 1; g.font = `800 34px ${SANS}`; g.fillText(c.title, x, 700);
    c.rows.slice(0, 5).forEach((r, i) => {
      g.globalAlpha = clamp(e * 3 - i * 0.3);
      g.font = `700 60px ${COND}`; g.fillText(`${i + 1}`, x, 790 + i * 84);
      const s = fitFont(g, r, SANS, 700, 44, cw - 60, 24); g.font = `700 ${s}px ${SANS}`; g.fillText(r, x + 52, 786 + i * 84);
    });
  });
  g.globalAlpha = 1;
  const stats = summaryLines(ctx.deck, ctx.units).slice(0, 4);
  const y0 = cols.length ? 1290 : 760;
  g.fillStyle = card.fg; g.fillRect(PAD, y0 - 40, W - 2 * PAD, 6);
  stats.forEach(([label, value], i) => {
    const x = PAD + (i % 2) * (cw + 40), y = y0 + Math.floor(i / 2) * 230;
    g.globalAlpha = clamp((t - 0.3 - i * 0.08) / 0.3);
    g.font = `800 34px ${SANS}`; g.fillText(label.toUpperCase(), x, y + 40);
    const s = fitFont(g, value, COND, 700, 150, cw, 60); g.font = `700 ${s}px ${COND}`; g.fillText(countUp(value, e), x - 4, y + 180);
  });
  g.globalAlpha = 1;
}

/**
 * @param deck   metrics.wrappedDeck output
 * @param copy   copy.cardCopy output
 * @param opts   { units, trim:boolean }  trim = privacy trim of route ends (default on)
 */
export function buildCards(deck, copy, { units = 'imperial', trim = true, basemap = null } = {}) {
  const tr = p => (trim ? trimEnds(p, 300) : p);
  const keep = rs => rs.map(r => ({ ...r, polyline: tr(r.polyline) })).filter(r => r.polyline && r.polyline.length > 1);
  const m = deck.cards.map;
  const routes = keep(m.focus || []);
  const ctx = { deck, units, year: deck.year, routes, basemap, anthem: m.anthem ? tr(m.anthem.polyline) : null,
    mapRoutes: [...routes].sort((a, b) => (a.start || 0) - (b.start || 0)) };
  return copy.map(card => {
    const c = card.items ? { ...card, items: card.items.map(it => (it.polyline ? { ...it, polyline: tr(it.polyline) } : it)) } : card;
    const slot = slotOf(card.key);
    const draw = card.key === 'summary' ? (g, p) => drawSummary(g, c, p, ctx)
      : card.kind === 'list' ? (g, p) => list(g, c, p, ctx)
        : card.key === 'map' ? (g, p) => mapCard(g, c, p, ctx)
          : (g, p) => hero(g, c, p, ctx, VISUALS[slot] ? (gg, e) => VISUALS[slot](gg, e, c) : null);
    return { ...c, draw, animMs: card.key === 'map' ? 5000 : undefined };
  });
}

/** Offscreen 1080×1920 PNG-ready canvas of one card at its final frame. */
export function renderCardCanvas(card) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  card.draw(c.getContext('2d'), 1);
  return c;
}

/** The routes the map card draws (trimmed like the card), for fetching its basemap first. */
export function mapRoutesOf(deck, trim = true) {
  return (deck.cards.map.focus || []).map(r => ({ ...r, polyline: trim ? trimEnds(r.polyline, 300) : r.polyline })).filter(r => r.polyline && r.polyline.length > 1);
}
