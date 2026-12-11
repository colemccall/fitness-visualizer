/**
 * components/wrapped-cards.js
 * Every Wrapped card is one function draw(g, t) onto a 1080×1920 canvas, t ∈ [0,1] being
 * its single ~1.5s animation. The player animates t on screen; the PNG export calls
 * draw(g, 1) on an offscreen canvas, so the shared image is exactly what was on screen.
 * Maps are drawn here too (projected polylines, additive glow, no tiles), which keeps
 * the export free of cross-origin tile images and the canvas un-tainted.
 */
import { projectRoute } from '../analysis/activity/share.js';
import { trimEnds } from '../analysis/wrapped/adapter.js';
import { summaryLines } from '../analysis/wrapped/copy.js';
import { focusRoutes as focusOf } from '../analysis/wrapped/metrics.js';
import { typeColor as baseColor } from '../design-system/activity-colors.js';

export const W = 1080, H = 1920;
const PAD = 90;
const NUM = '"Inter", system-ui, sans-serif';
const COND = '"Barlow Condensed", "Inter", system-ui, sans-serif';
const ease = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
// Strength isn't a model type; give it its own hue so the donut doesn't merge it with Other.
const typeColor = t => (t === 'Strength' ? '#CC79A7' : baseColor(t));

const TITLES = {
  intro: 'Your year', distance: 'Distance', time: 'Time moving', mix: 'Your sport mix', map: 'Where you went',
  peaks: 'Peak moments', habits: 'Your habits', progress: 'Progress', persona: 'Your fitness persona', summary: 'Your Wrapped',
  yoy: 'Versus last year', months: 'Month by month', bigDays: 'Your biggest day', anthem: 'On repeat', areas: 'Explorer',
  bests: 'Personal bests', firsts: 'Firsts', weather: 'All-weather', gear: 'Gear', steps: 'Steps', rings: 'Activity rings',
  heart: 'Heart', energy: 'Energy',
};
const DIVE_TITLE = { Run: 'Your running year', Ride: 'Your riding year', Walk: 'Your walking year', Hike: 'Your hiking year', Swim: 'Your swimming year', Strength: 'Your strength year' };
const titleFor = key => (key.startsWith('dive-') ? DIVE_TITLE[key.slice(5)] || 'Your sport' : TITLES[key] || '');
const slotOf = key => (key.startsWith('dive-') ? 'dive' : key);
const WORDY = new Set(['persona', 'months', 'firsts']);

// ── text helpers ─────────────────────────────────────────────────────────────
function fitFont(g, text, family, weight, max, width) {
  let size = max;
  g.font = `${weight} ${size}px ${family}`;
  while (size > 40 && g.measureText(text).width > width) { size -= 8; g.font = `${weight} ${size}px ${family}`; }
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
/** "1,234" "12%" "4:32" "1.3" → animated string at progress e; anything else is shown as is. */
export function countUp(big, e) {
  const m = /^([+−-]?)([\d,]+(?:\.\d)?)(.*)$/.exec(big);
  if (!m || big.includes(':')) return big;
  const [, sign, digits, rest] = m;
  const target = parseFloat(digits.replace(/,/g, ''));
  const dec = digits.includes('.');
  const v = target * e;
  return sign + (dec ? (Math.round(v * 10) / 10).toFixed(1) : Math.round(v).toLocaleString('en-US')) + rest;
}

function frame(g, card, t, { bigY = 760, bigMax = 330, visual } = {}) {
  const e = ease(t);
  g.fillStyle = card.bg; g.fillRect(0, 0, W, H);
  if (visual) { g.save(); visual(g, e, t); g.restore(); }
  g.fillStyle = card.fg; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  g.globalAlpha = 0.85; g.font = `700 44px ${NUM}`;
  g.fillText(titleFor(card.key).toUpperCase(), PAD, 200);
  g.globalAlpha = 1;
  const big = WORDY.has(card.key) ? card.big : countUp(card.big, e);
  const fam = WORDY.has(card.key) ? COND : NUM;
  const size = fitFont(g, card.big, fam, 900, bigMax, W - 2 * PAD);
  g.font = `900 ${size}px ${fam}`;
  g.fillText(big, PAD - 8, bigY);
  g.font = `700 64px ${NUM}`;
  g.fillText(card.unit, PAD, bigY + 96);
  // Supporting copy fades in after the number lands.
  g.globalAlpha = Math.min(1, Math.max(0, (t - 0.45) / 0.4));
  g.font = `600 54px ${NUM}`;
  let y = bigY + 230;
  for (const line of card.lines) for (const l of wrap(g, line, W - 2 * PAD)) { g.fillText(l, PAD, y); y += 72; }
  g.globalAlpha = 1;
  g.font = `600 34px ${NUM}`; g.globalAlpha = 0.7;
  g.fillText('Fitness Wrapped · made on your device', PAD, H - 90);
  g.globalAlpha = 1;
}

// ── maps ─────────────────────────────────────────────────────────────────────
/** Routes in one shared projection (all from one area, see metrics focusRoutes). */
function projectAll(routes, box) {
  const all = routes.flatMap(r => r.polyline.map(([lat, lng]) => ({ lat, lng })));
  if (all.length < 2) return [];
  // Project the combined bounds once, then each route against the same transform.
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
  const alpha = Math.max(0.12, Math.min(0.5, 6 / Math.sqrt(projected.length + 1)));
  for (const pass of [{ w: width * 4, a: alpha * 0.25 }, { w: width, a: alpha }]) {
    g.lineWidth = pass.w; g.globalAlpha = pass.a;
    for (const r of projected) { g.strokeStyle = typeColor(r.type); strokePartial(g, r.xy, e); }
  }
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  if (highlight && highlight.length > 1) {
    g.shadowColor = '#FFFFFF'; g.shadowBlur = 24; g.strokeStyle = '#FFFFFF'; g.lineWidth = width * 2.2;
    strokePartial(g, highlight, e); g.shadowBlur = 0;
  }
}

const fmtTime = s => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.round(s % 60); return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; };
/** Up to 4 clusters, each in its own dark tile, each projected on its own. */
function drawMultiples(g, e, clusters, box) {
  const n = clusters.length, cols = n > 1 ? 2 : 1, rows = Math.ceil(n / cols), gap = 24;
  const tw = (box.w - gap * (cols - 1)) / cols, th = (box.h - gap * (rows - 1)) / rows;
  clusters.forEach((c, i) => {
    const x = box.x + (i % cols) * (tw + gap), y = box.y + Math.floor(i / cols) * (th + gap);
    g.fillStyle = '#05070D'; g.fillRect(x, y, tw, th);
    g.save(); g.beginPath(); g.rect(x, y, tw, th); g.clip();
    drawGlowRoutes(g, projectAll(focusOf(c.polylines.map(p => ({ type: c.type || 'Run', polyline: p })), 4), { x: x + 20, y: y + 20, w: tw - 40, h: th - 40 }), e, { width: 2.5 });
    g.restore();
    g.fillStyle = '#FFFFFF'; g.globalAlpha = 0.85; g.font = `700 30px ${NUM}`; g.textAlign = 'left';
    g.fillText(`${c.count}×`, x + 16, y + th - 18); g.globalAlpha = 1;
  });
}

// ── per-card visuals ─────────────────────────────────────────────────────────
const VISUALS = {
  intro(g, e, card, { deck }) {
    const days = deck.cards.intro.perDay, cols = 21, cell = 38, gap = 6;
    const x0 = PAD, y0 = 1260, max = Math.max(...days, 1);
    const shown = Math.floor(days.length * e);
    for (let i = 0; i < shown; i++) {
      const x = x0 + (i % cols) * (cell + gap), y = y0 + Math.floor(i / cols) * (cell + gap) * 0.5;
      if (y > H - 170) break;
      g.fillStyle = days[i] > 0 ? card.accent : card.fg;
      g.globalAlpha = days[i] > 0 ? 0.35 + 0.65 * Math.min(1, days[i] / max * 2) : 0.12;
      g.fillRect(x, y, cell, cell * 0.5 - 2);
    }
  },
  distance(g, e, card) {
    g.strokeStyle = card.fg; g.lineWidth = 10; g.setLineDash([2, 28]); g.lineCap = 'round'; g.globalAlpha = 0.5;
    g.beginPath(); g.moveTo(PAD, 360); g.lineTo(PAD + (W - 2 * PAD) * e, 360); g.stroke(); g.setLineDash([]);
    g.globalAlpha = 1; g.fillStyle = card.fg; g.beginPath(); g.arc(PAD + (W - 2 * PAD) * e, 360, 18, 0, 7); g.fill();
  },
  time(g, e, card) {
    g.strokeStyle = card.fg; g.globalAlpha = 0.18; g.lineWidth = 36;
    g.beginPath(); g.arc(W - 250, 1560, 150, 0, 7); g.stroke();
    g.globalAlpha = 0.9; g.beginPath(); g.arc(W - 250, 1560, 150, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * e); g.stroke();
  },
  mix(g, e, card, { deck }) {
    const cx = W / 2, cy = 1500, r = 220;
    let a0 = -Math.PI / 2;
    for (const t of deck.cards.mix.types) {
      const a1 = a0 + Math.PI * 2 * t.shareTime * e;
      g.strokeStyle = typeColor(t.type); g.lineWidth = 110;
      g.beginPath(); g.arc(cx, cy, r, a0, a1); g.stroke();
      a0 = a1;
    }
    g.strokeStyle = card.fg; g.lineWidth = 4; g.beginPath(); g.arc(cx, cy, r + 57, 0, 7); g.stroke();
  },
  map(g, e, card, { routes, anthem }) {
    const box = { x: PAD, y: 1120, w: W - 2 * PAD, h: 600 };
    const proj = projectAll(routes, box);
    const hi = anthem ? projectAll([...routes, { type: 'Run', polyline: anthem }], box).at(-1)?.xy : null;
    drawGlowRoutes(g, proj, e, { highlight: hi });
  },
  peaks(g, e, card) {
    g.fillStyle = card.fg; g.globalAlpha = 0.16;
    g.beginPath(); g.moveTo(0, H); g.lineTo(W * 0.32, H - 520 * e); g.lineTo(W * 0.5, H - 330 * e);
    g.lineTo(W * 0.72, H - 700 * e); g.lineTo(W, H - 260 * e); g.lineTo(W, H); g.fill();
  },
  habits(g, e, card, { deck }) {
    const counts = deck.cards.habits.weekdayCounts, max = Math.max(...counts, 1), bw = 100, gap = 30;
    const order = [1, 2, 3, 4, 5, 6, 0], labels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    order.forEach((d, i) => {
      const h = 380 * counts[d] / max * e, x = PAD + i * (bw + gap), base = H - 200;
      g.globalAlpha = deck.cards.habits.weekday === ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d] ? 1 : 0.45;
      g.fillStyle = card.fg; g.fillRect(x, base - h, bw, h);
      g.globalAlpha = 0.85; g.font = `700 40px ${NUM}`; g.textAlign = 'center'; g.fillText(labels[i], x + bw / 2, base + 56);
    });
  },
  progress(g, e, card, { deck }) {
    const p = deck.cards.progress;
    g.fillStyle = card.fg;
    if (p.kind === 'pace') {
      const before = 1, after = p.pace.after / p.pace.before;
      g.globalAlpha = 0.4; g.fillRect(PAD, 1500, (W - 2 * PAD) * before * e, 70);
      g.globalAlpha = 1; g.fillRect(PAD, 1620, (W - 2 * PAD) * after * e, 70);
    } else {
      const { weeksActive, weeksTotal } = p.consistency, cell = 30, cols = 18;
      for (let i = 0; i < weeksTotal * e; i++) {
        g.globalAlpha = i < weeksActive ? 1 : 0.2;
        g.fillRect(PAD + (i % cols) * (cell + 18), 1400 + Math.floor(i / cols) * (cell + 18), cell, cell);
      }
    }
  },
  yoy(g, e, card) {
    const u = card.data.ups[0], max = Math.max(u.before, u.after), bw = W - 2 * PAD;
    g.fillStyle = card.fg; g.globalAlpha = 0.35; g.fillRect(PAD, 1480, bw * (u.before / max) * e, 80);
    g.globalAlpha = 1; g.fillStyle = card.accent; g.fillRect(PAD, 1600, bw * (u.after / max) * e, 80);
    g.fillStyle = card.fg; g.font = `700 38px ${NUM}`; g.globalAlpha = 0.9;
    g.fillText(String(card.data.prevYear), PAD, 1465); g.fillText(String(card.data.prevYear + 1), PAD, 1585);
  },
  months(g, e, card) {
    const ms = card.data.months, max = Math.max(...ms.map(m => m.sec), 1), bw = 58, gap = (W - 2 * PAD - 12 * bw) / 11, base = H - 210;
    ms.forEach((m, i) => {
      const h = 400 * (m.sec / max) * e, x = PAD + i * (bw + gap);
      g.fillStyle = m === card.data.best ? card.accent : card.fg; g.globalAlpha = m === card.data.best ? 1 : 0.55;
      g.fillRect(x, base - h, bw, h);
      g.globalAlpha = 0.8; g.fillStyle = card.fg; g.font = `700 32px ${NUM}`; g.textAlign = 'center';
      g.fillText(m.name[0], x + bw / 2, base + 48);
    });
  },
  bigDays(g, e, card) {
    g.strokeStyle = card.accent; g.lineWidth = 10; g.globalAlpha = 0.9;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, r0 = 90, r1 = 90 + 170 * e;
      g.beginPath(); g.moveTo(W / 2 + Math.cos(a) * r0, 1540 + Math.sin(a) * r0); g.lineTo(W / 2 + Math.cos(a) * r1, 1540 + Math.sin(a) * r1); g.stroke();
    }
    g.fillStyle = card.accent; g.beginPath(); g.arc(W / 2, 1540, 60 * e, 0, 7); g.fill();
  },
  dive(g, e, card, ctx) {
    const lines = ctx.trimAll(card.data.polylines || []).slice(0, 400);
    if (lines.length >= 3) {
      const box = { x: PAD, y: 1260, w: W - 2 * PAD, h: 470 };
      g.fillStyle = 'rgba(0,0,0,.82)'; g.fillRect(box.x - 20, box.y - 20, box.w + 40, box.h + 40);
      drawGlowRoutes(g, projectAll(focusOf(lines.map(p => ({ type: card.data.type, polyline: p }))), box), e, { width: 2.5 });
    } else {
      g.fillStyle = card.fg; g.globalAlpha = 0.18;
      for (let i = 0; i < 6; i++) g.fillRect(-200 + i * 260 * e, 1380 + i * 40, 160, 520);
    }
  },
  map(g, e, card, ctx) {
    if (ctx.multiples) { drawMultiples(g, e, ctx.multiples, { x: PAD, y: 1060, w: W - 2 * PAD, h: 680 }); return; }
    const box = { x: PAD, y: 1120, w: W - 2 * PAD, h: 600 };
    drawGlowRoutes(g, projectAll(ctx.routes, box), e);
  },
  anthem(g, e, card, ctx) {
    if (!ctx.anthem) return;
    const box = { x: PAD + 40, y: 1180, w: W - 2 * PAD - 80, h: 560 };
    const [proj] = projectAll([{ type: 'Run', polyline: ctx.anthem }], box);
    if (!proj) return;
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.shadowColor = card.accent; g.shadowBlur = 40; g.strokeStyle = card.accent; g.lineWidth = 12;
    strokePartial(g, proj.xy, e);
    g.shadowBlur = 0; g.strokeStyle = '#FFFFFF'; g.lineWidth = 4; strokePartial(g, proj.xy, e);
  },
  areas(g, e, card, ctx) { if (ctx.clusters) drawMultiples(g, e, ctx.clusters, { x: PAD, y: 1180, w: W - 2 * PAD, h: 600 }); },
  bests(g, e, card) {
    const rows = card.data.list.slice(0, 4);
    rows.forEach((r, i) => {
      const y = 1400 + i * 100;
      g.globalAlpha = Math.min(1, Math.max(0, e * 4 - i)); g.fillStyle = card.fg;
      g.font = `600 44px ${NUM}`; g.textAlign = 'left'; g.fillText(`${r.label}${r.type === 'Ride' ? ' ride' : ''}`, PAD, y);
      g.font = `900 52px ${NUM}`; g.textAlign = 'right'; g.fillText(fmtTime(r.time_s), W - PAD - (r.pr ? 70 : 0), y);
      if (r.pr === 'pr') { g.beginPath(); g.arc(W - PAD - 22, y - 16, 22, 0, 7); g.fill(); }
    });
  },
  firsts(g, e, card) {
    for (let i = 0; i < 70; i++) {
      const x = (i * 157) % W, y = 1250 + ((i * 89) % 560) * e;
      g.fillStyle = i % 3 ? card.fg : '#FFFFFF'; g.globalAlpha = 0.5;
      g.save(); g.translate(x, y); g.rotate(i + e * 3); g.fillRect(-10, -4, 20, 8); g.restore();
    }
  },
  weather(g, e, card) {
    const grad = g.createLinearGradient(PAD, 0, W - PAD, 0);
    grad.addColorStop(0, '#8ECAE6'); grad.addColorStop(1, '#FB8500');
    g.fillStyle = grad; g.fillRect(PAD, 1560, (W - 2 * PAD) * e, 60);
  },
  gear(g, e, card) {
    g.strokeStyle = card.accent; g.lineWidth = 14; g.lineCap = 'round';
    g.beginPath(); g.arc(W / 2, 1640, 260, Math.PI, Math.PI + Math.PI * e); g.stroke();
  },
  steps(g, e, card) {
    g.fillStyle = card.fg;
    const n = Math.floor(16 * e);
    for (let i = 0; i < n; i++) {
      const x = PAD + 40 + i * 56, y = 1700 - i * 22 + (i % 2 ? 30 : 0);
      g.globalAlpha = 0.25 + 0.75 * (i / 16);
      g.beginPath(); g.ellipse(x, y, 16, 26, -0.4, 0, 7); g.fill();
    }
  },
  rings(g, e, card) {
    const d = card.data, colors = ['#FA114F', '#92E82A', '#1EEAEF'];
    const fr = [d.moveClosed / Math.max(1, d.tracked), d.allClosed / Math.max(1, d.tracked), Math.min(1, d.moveStreak / 30)];
    fr.forEach((f, i) => {
      const r = 230 - i * 72;
      g.lineWidth = 56; g.lineCap = 'round';
      g.strokeStyle = colors[i]; g.globalAlpha = 0.22; g.beginPath(); g.arc(W / 2, 1530, r, 0, 7); g.stroke();
      g.globalAlpha = 1; g.beginPath(); g.arc(W / 2, 1530, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, f) * e); g.stroke();
    });
  },
  heart(g, e, card) {
    g.strokeStyle = card.accent; g.lineWidth = 8; g.lineJoin = 'round';
    const pts = [];
    for (let x = 0; x <= W; x += 10) { const k = (x % 270) / 270; const y = k > 0.4 && k < 0.45 ? -160 : k > 0.45 && k < 0.5 ? 90 : 0; pts.push({ x, y: 1600 + y }); }
    strokePartial(g, pts, e);
  },
  energy(g, e, card) {
    const n = Math.min(60, Math.round(card.data.pizzas)), cols = 10;
    for (let i = 0; i < n * e; i++) {
      const x = PAD + 40 + (i % cols) * 88, y = 1330 + Math.floor(i / cols) * 88;
      g.fillStyle = card.fg; g.globalAlpha = 0.85; g.beginPath(); g.moveTo(x, y); g.arc(x, y, 34, -0.3, 1.3); g.closePath(); g.fill();
    }
  },
  persona(g, e, card) {
    g.strokeStyle = card.accent; g.lineWidth = 6; g.globalAlpha = e;
    for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(W / 2, 1520, 80 + i * 70 * e, 0, 7); g.stroke(); }
  },
};

function drawSummary(g, card, t, ctx) {
  const e = ease(t);
  g.fillStyle = card.bg; g.fillRect(0, 0, W, H);
  g.fillStyle = card.fg; g.textAlign = 'left';
  g.font = `700 44px ${NUM}`; g.globalAlpha = 0.85; g.fillText(TITLES.summary.toUpperCase(), PAD, 200);
  g.globalAlpha = 1; g.font = `900 260px ${NUM}`; g.fillText(card.big, PAD - 8, 450);
  // Mini map
  const box = { x: PAD, y: 540, w: W - 2 * PAD, h: 560 };
  g.fillStyle = '#0B0F1A'; g.fillRect(box.x, box.y, box.w, box.h);
  if (ctx.routes.length) {
    g.save(); g.beginPath(); g.rect(box.x, box.y, box.w, box.h); g.clip();
    const inner = { x: box.x + 30, y: box.y + 30, w: box.w - 60, h: box.h - 60 };
    drawGlowRoutes(g, projectAll(ctx.routes, inner), e, { width: 2.5 });
    g.restore();
  }
  // Top 5
  g.fillStyle = card.fg;
  let y = 1220;
  summaryLines(ctx.deck, ctx.units).forEach(([label, value], i) => {
    g.globalAlpha = Math.min(1, Math.max(0, (t - i * 0.12) / 0.3));
    g.font = `600 46px ${NUM}`; g.textAlign = 'left'; g.fillText(label, PAD, y);
    g.font = `900 64px ${NUM}`; g.textAlign = 'right'; g.fillText(value, W - PAD, y + 4);
    y += 110;
  });
  g.globalAlpha = 0.7; g.textAlign = 'left'; g.font = `600 34px ${NUM}`;
  g.fillText('Fitness Wrapped · made on your device', PAD, H - 90);
  g.globalAlpha = 1;
}

/**
 * @param deck   metrics.wrappedDeck output
 * @param copy   copy.cardCopy output (already filtered to the cards to show)
 * @param opts   { units, trim:boolean }  trim = privacy trim of route ends (default on)
 * @returns {{key, big, unit, lines, bg, fg, accent, draw(g, t)}[]}
 */
export function buildCards(deck, copy, { units = 'imperial', trim = true } = {}) {
  const t = p => (trim ? trimEnds(p, 300) : p);
  const trimAll = ps => ps.map(t).filter(p => p && p.length > 1);
  const keep = rs => rs.map(r => ({ ...r, polyline: t(r.polyline) })).filter(r => r.polyline && r.polyline.length > 1);
  const m = deck.cards.map;
  const clustersOf = cs => cs && cs.map(c => ({ ...c, polylines: trimAll(c.polylines) })).filter(c => c.polylines.length);
  const ctx = {
    deck, units, trimAll,
    routes: keep(m.focus || []),
    anthem: m.anthem ? t(m.anthem.polyline) : null,
    multiples: clustersOf(m.multiples),
    clusters: clustersOf(deck.cards.areas?.clusters),
  };
  return copy.map(card => {
    const slot = slotOf(card.key);
    return {
      ...card,
      draw: card.key === 'summary'
        ? (g, p) => drawSummary(g, card, p, ctx)
        : (g, p) => frame(g, card, p, {
          bigY: ['map', 'anthem', 'areas', 'dive'].includes(slot) ? 620 : 760,
          bigMax: WORDY.has(card.key) ? 260 : 330,
          visual: VISUALS[slot] ? (gg, e) => VISUALS[slot](gg, e, card, ctx) : null,
        }),
    };
  });
}

/** Offscreen 1080×1920 PNG-ready canvas of one card at its final frame. */
export function renderCardCanvas(card) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  card.draw(c.getContext('2d'), 1);
  return c;
}
