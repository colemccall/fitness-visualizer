/**
 * components/share-card.js
 * A 1080x1350 PNG of an activity or a year, drawn straight onto a canvas (no
 * html2canvas: everything here is our own data, and the CSP allows nothing
 * external). Colours come from the current mode/theme tokens; numbers go through
 * core/lib/format.js so units follow the km/mi switch. No map tiles: the route is
 * drawn as a line, which also keeps the card clear of any tile provider's terms.
 */

import { projectRoute, yearCardData } from '../analysis/activity/share.js';
import { typeColor } from '../design-system/activity-colors.js';
import {
  distanceParts, formatMovingTime, formatElevation, formatPace, formatSpeed, formatDateLong,
} from '../core/lib/format.js';
import { ensureRoute, positioned } from '../core/data/routes.js';
import { showToast } from '../core/lib/ui.js';

const W = 1080, H = 1350, PAD = 84;

function theme() {
  const cs = getComputedStyle(document.body);
  const v = (name, fb) => cs.getPropertyValue(name).trim() || fb;
  return {
    page: v('--page', '#ffffff'), card: v('--card-2', v('--card', '#f4f4f6')), text: v('--text', '#15161a'),
    muted: v('--text-mid', '#5b5e6b'), accent: v('--accent', '#D55E00'),
    display: v('--font-display', 'system-ui, sans-serif'), num: v('--font-num', 'system-ui, sans-serif'),
  };
}

function newCanvas(t) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = t.page; g.fillRect(0, 0, W, H);
  g.textBaseline = 'alphabetic';
  return { c, g };
}

/** Set the font, shrinking it until the text fits maxW. */
function fitFont(g, text, maxW, size, weight, family) {
  let s = size;
  g.font = `${weight} ${s}px ${family}`;
  while (g.measureText(text).width > maxW && s > 20) { s -= 2; g.font = `${weight} ${s}px ${family}`; }
}

function statGrid(g, t, stats, top) {
  const colW = (W - PAD * 2) / 2;
  stats.forEach((st, i) => {
    const x = PAD + (i % 2) * colW, y = top + Math.floor(i / 2) * 160;
    g.fillStyle = t.muted; g.font = `700 28px ${t.display}`; g.fillText(st.label.toUpperCase(), x, y);
    g.fillStyle = t.text;
    fitFont(g, st.value, colW - (st.unit ? 110 : 30), 80, 800, t.num);
    g.fillText(st.value, x, y + 84);
    if (st.unit) {
      const vw = g.measureText(st.value).width;
      g.fillStyle = t.muted; g.font = `700 34px ${t.display}`; g.fillText(` ${st.unit}`, x + vw, y + 84);
    }
  });
}

function footer(g, t) {
  g.fillStyle = t.muted; g.font = `600 28px ${t.display}`;
  g.fillText('Fitness Visualizer', PAD, H - PAD + 20);
}

/** @returns {Promise<HTMLCanvasElement>} */
export async function drawActivityCard(a) {
  if (a.has_route) await ensureRoute(a);
  await document.fonts?.ready;
  const t = theme();
  const { c, g } = newCanvas(t);
  const color = typeColor(a.type);

  g.fillStyle = color; g.fillRect(PAD, PAD, 120, 10);
  const title = a.name || a.sub_type || a.type;
  g.fillStyle = t.text; fitFont(g, title, W - PAD * 2, 68, 800, t.display);
  g.fillText(title, PAD, PAD + 100);
  const sub = `${formatDateLong(a.date)} · ${a.sub_type && a.sub_type !== a.type ? a.sub_type : a.type}`;
  g.fillStyle = t.muted; fitFont(g, sub, W - PAD * 2, 32, 600, t.display);
  g.fillText(sub, PAD, PAD + 152);

  // Route panel
  const box = { x: PAD, y: PAD + 200, w: W - PAD * 2, h: 600 };
  g.fillStyle = t.card; roundRect(g, box.x, box.y, box.w, box.h, 28); g.fill();
  const xy = projectRoute(positioned(a.route_points), { x: box.x + 50, y: box.y + 50, w: box.w - 100, h: box.h - 100 });
  if (xy.length > 1) {
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.strokeStyle = t.page; g.lineWidth = 20; path(g, xy); g.stroke();
    g.strokeStyle = color; g.lineWidth = 10; path(g, xy); g.stroke();
  } else {
    g.fillStyle = t.muted; g.font = `700 36px ${t.display}`; g.textAlign = 'center';
    g.fillText('No GPS route', box.x + box.w / 2, box.y + box.h / 2); g.textAlign = 'left';
  }

  const d = distanceParts(a.distance_m || 0);
  const time = a.moving_s || a.duration_s;
  const ride = a.type === 'Ride';
  const elev = formatElevation(a.elevation_gain_m || 0).split(' ');
  const stats = [
    a.distance_m ? { label: 'Distance', value: d.value, unit: d.unit } : null,
    time ? { label: a.moving_s ? 'Moving time' : 'Time', value: formatMovingTime(time) } : null,
    a.distance_m && time ? { label: ride ? 'Speed' : 'Pace', value: ride ? formatSpeed(a.distance_m, time) : formatPace(a.distance_m, time) } : null,
    a.elevation_gain_m ? { label: 'Elevation', value: elev[0], unit: elev[1] } : null,
    a.calories_kcal ? { label: 'Energy', value: Math.round(a.calories_kcal).toLocaleString(), unit: 'kcal' } : null,
  ].filter(Boolean).slice(0, 4);
  statGrid(g, t, stats, box.y + box.h + 90);
  footer(g, t);
  return c;
}

/** @returns {Promise<HTMLCanvasElement|null>} */
export async function drawYearCard(acts, year) {
  const data = yearCardData(acts, year);
  if (!data) return null;
  await document.fonts?.ready;
  const t = theme();
  const { c, g } = newCanvas(t);

  g.fillStyle = t.accent; g.fillRect(PAD, PAD, 120, 10);
  g.fillStyle = t.muted; g.font = `700 36px ${t.display}`; g.fillText('MY YEAR IN TRAINING', PAD, PAD + 80);
  g.fillStyle = t.text; g.font = `800 200px ${t.num}`; g.fillText(String(data.year), PAD - 8, PAD + 270);

  const d = distanceParts(data.distance_m);
  statGrid(g, t, [
    { label: 'Distance', value: d.value, unit: d.unit },
    { label: 'Moving time', value: formatMovingTime(data.moving_s) },
    { label: 'Activities', value: data.count.toLocaleString() },
    { label: 'Active days', value: data.active_days.toLocaleString() },
  ], PAD + 400);

  // Type breakdown: one stacked bar plus a legend of the top four.
  const top = PAD + 760, bw = W - PAD * 2;
  let x = PAD;
  for (const ty of data.types) {
    const w = ty.share * bw;
    g.fillStyle = typeColor(ty.type); g.fillRect(x, top, w, 44); x += w;
  }
  data.types.slice(0, 4).forEach((ty, i) => {
    const y = top + 130 + i * 72;
    g.fillStyle = typeColor(ty.type); roundRect(g, PAD, y - 30, 34, 34, 8); g.fill();
    g.fillStyle = t.text; g.font = `700 38px ${t.display}`; g.fillText(ty.type, PAD + 56, y);
    const right = `${ty.count.toLocaleString()} · ${Math.round(ty.share * 100)}%`;
    g.fillStyle = t.muted; g.font = `700 34px ${t.num}`;
    g.fillText(right, W - PAD - g.measureText(right).width, y);
  });
  footer(g, t);
  return c;
}

function path(g, xy) { g.beginPath(); g.moveTo(xy[0].x, xy[0].y); for (let i = 1; i < xy.length; i++) g.lineTo(xy[i].x, xy[i].y); }
function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

/**
 * The share sheet where the browser can share files (iOS, Android), otherwise a
 * download. Safari needs navigator.share to follow a user gesture closely; if
 * it refuses (NotAllowedError) we fall back to the download.
 */
export async function shareCanvas(canvas, filename) {
  const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
  if (!blob) { showToast('Could not create the image', { error: true }); return; }
  const file = new File([blob], filename, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  showToast('Image saved');
}

const slug = (s) => String(s || 'activity').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'activity';
export const activityFilename = (a) => `${slug(a.name || a.type)}-${a.date.toISOString().slice(0, 10)}.png`;
