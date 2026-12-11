/**
 * components/wrapped-basemap.js
 * A real basemap for the Wrapped map card: Esri's dark-gray canvas plus its labels layer
 * (both CORS-enabled and keyless, already allowed by the CSP), composed once into an
 * offscreen canvas so the card can still be exported as PNG without tainting.
 * Returns { canvas|null, project(lat,lng) → {x,y} } in card pixels (Web Mercator). If
 * any tile fails (offline, blocked) canvas is null and the card falls back to plain dark.
 */
const BASE = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}';
const REF = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}';
const T = 256;

const world = (lat, lng, z) => {
  const s = T * 2 ** z, r = Math.max(-85, Math.min(85, lat)) * Math.PI / 180;
  return [(lng + 180) / 360 * s, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * s];
};
const loadImg = (url, ms) => new Promise((ok, no) => {
  const img = new Image(); img.crossOrigin = 'anonymous';
  const timer = setTimeout(() => no(new Error('timeout')), ms);
  img.onload = () => { clearTimeout(timer); ok(img); }; img.onerror = () => { clearTimeout(timer); no(new Error('tile')); };
  img.src = url;
});

/** Mercator fit of the routes into `inner`, over a canvas of size W×H. Pure. */
export function fitProjection(routes, inner, { maxZoom = 16 } = {}) {
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const r of routes) for (const [lat, lng] of r.polyline) { minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat); minLng = Math.min(minLng, lng); maxLng = Math.max(maxLng, lng); }
  if (!Number.isFinite(minLat)) return null;
  let z = maxZoom;
  for (; z > 2; z--) {
    const [x1, y1] = world(maxLat, minLng, z), [x2, y2] = world(minLat, maxLng, z);
    if (x2 - x1 <= inner.w && y2 - y1 <= inner.h) break;
  }
  const [cx, cy] = world((minLat + maxLat) / 2, (minLng + maxLng) / 2, z);
  const ox = cx - (inner.x + inner.w / 2), oy = cy - (inner.y + inner.h / 2);
  return { z, ox, oy, project: (lat, lng) => { const [x, y] = world(lat, lng, z); return { x: x - ox, y: y - oy }; } };
}

export async function buildBasemap(routes, inner, size, { timeout = 8000 } = {}) {
  const fit = fitProjection(routes, inner);
  if (!fit) return null;
  const { z, ox, oy } = fit;
  try {
    const c = document.createElement('canvas'); c.width = size.w; c.height = size.h;
    const g = c.getContext('2d');
    const n = 2 ** z;
    for (const layer of [BASE, REF]) {
      const jobs = [];
      for (let tx = Math.floor(ox / T); tx <= Math.floor((ox + size.w) / T); tx++) for (let ty = Math.floor(oy / T); ty <= Math.floor((oy + size.h) / T); ty++) {
        if (ty < 0 || ty >= n) continue;
        const url = layer.replace('{z}', z).replace('{x}', ((tx % n) + n) % n).replace('{y}', ty);
        jobs.push(loadImg(url, timeout).then(img => g.drawImage(img, tx * T - ox, ty * T - oy)));
      }
      await Promise.all(jobs);
    }
    c.getContext('2d').getImageData(0, 0, 1, 1); // throws if anything tainted the canvas
    return { canvas: c, ...fit };
  } catch { return { canvas: null, ...fit }; }
}
