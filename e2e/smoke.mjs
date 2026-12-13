/**
 * e2e/smoke.mjs
 * Browser smoke test with synthetic exports (no personal data). Drives real
 * Chrome through: upload → hybrid default (light) → each mode → feed → activity
 * detail → dark theme → reload restores from IndexedDB → delete data, with no
 * console errors and no horizontal overflow on a phone.
 *
 *   npm run e2e
 *
 * Skips (exit 0) when Chrome isn't installed. Set CHROME_PATH to override.
 */

import '../tests/parsers/fixtures.js'; // installs the JSZip/DOMParser shims the fixtures use
import { chromium } from 'playwright-core';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeZip, csv, gpx, STRAVA_HEADERS, stravaRow } from '../tests/parsers/fixtures.js';
import { startServer } from './server.mjs';
import { withExif } from './exif.mjs';

const CHROME = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find(existsSync);
if (!CHROME) { console.log('No Chrome found; skipping e2e.'); process.exit(0); }

// ── Synthetic exports ────────────────────────────────────────────────────────
function route(startIso, n = 120) {
  const t0 = Date.parse(startIso);
  return gpx(Array.from({ length: n }, (_, i) => ({
    lat: 40 + i * 0.0004 + Math.sin(i / 9) * 0.0003,
    lon: -75 + i * 0.0003,
    ele: 20 + Math.sin(i / 12) * 8,
    time: new Date(t0 + i * 10000).toISOString().replace('.000', ''),
    hr: 120 + Math.round(Math.sin(i / 15) * 15),
  })));
}

const dir = mkdtempSync(join(tmpdir(), 'fitviz-'));
const rows = [];
const files = {};
for (let i = 0; i < 6; i++) {
  const day = String(10 + i).padStart(2, '0');
  const iso = `2026-04-${day}T07:00:00Z`;
  files[`activities/${1000 + i}.gpx`] = route(iso);
  rows.push(stravaRow({
    id: 1000 + i, date: `Apr ${10 + i}, 2026, 7:00:00 AM`, name: `Morning Run ${i + 1}`, type: 'Run',
    elapsed: 1190, moving: 1180, km: 4.1, meters: 4100, elev: 40, avgHr: 138, maxHr: 165, filename: `activities/${1000 + i}.gpx`,
  }));
}
files['activities.csv'] = csv(STRAVA_HEADERS, rows);
const stravaZip = await makeZip(files, 'strava.zip');

// Apple: the first Strava run again (a duplicate to merge), plus a yoga session and ring summaries.
const w = (type, start, end, extra = '') =>
  `<Workout workoutActivityType="${type}" duration="20" durationUnit="min" sourceName="Watch" startDate="${start}" endDate="${end}">${extra}</Workout>`;
const apple = `<?xml version="1.0" encoding="UTF-8"?>\n<HealthData locale="en_US">
<Me HKCharacteristicTypeIdentifierDateOfBirth="1991-07-14" HKCharacteristicTypeIdentifierBiologicalSex="HKBiologicalSexMale"/>
 <Record type="HKQuantityTypeIdentifierBodyMass" sourceName="Health" unit="lb" startDate="2026-04-01 08:00:00 -0400" endDate="2026-04-01 08:00:00 -0400" value="198"/>
 <Record type="HKQuantityTypeIdentifierHeight" sourceName="Health" unit="ft" startDate="2026-01-10 08:00:00 -0500" endDate="2026-01-10 08:00:00 -0500" value="5.9"/>
${w('HKWorkoutActivityTypeRunning', '2026-04-10 03:01:00 -0400', '2026-04-10 03:21:00 -0400',
  '<WorkoutStatistics type="HKQuantityTypeIdentifierDistanceWalkingRunning" sum="4.1" unit="km"/><WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" sum="320" unit="Cal"/>')}
${w('HKWorkoutActivityTypeYoga', '2026-04-12 08:00:00 -0400', '2026-04-12 08:30:00 -0400')}
${Array.from({ length: 14 }, (_, i) => ` <ActivitySummary dateComponents="2026-04-${String(1 + i).padStart(2, '0')}" activeEnergyBurned="${300 + i * 30}" activeEnergyBurnedGoal="500" activeEnergyBurnedUnit="Cal" appleMoveTime="0" appleMoveTimeGoal="0" appleExerciseTime="${20 + i}" appleExerciseTimeGoal="30" appleStandHours="${6 + (i % 7)}" appleStandHoursGoal="12"/>`).join('\n')}
</HealthData>`;
const appleZip = await makeZip({ 'apple_health_export/export.xml': apple }, 'apple.zip');
writeFileSync(join(dir, 'strava.zip'), stravaZip);
// No extension, the way iOS can hand over a file from the Share sheet: the type must come from the content.
writeFileSync(join(dir, 'export'), appleZip);

// ── Photos: JPEGs rendered by the browser, EXIF spliced in here ─────────────────
const photoSpecs = [
  { name: 'IMG_0001.jpg', datetime: '2026:04:10 07:02:00', offset: '+00:00', lat: 40.0, lon: -75.0 },
  { name: 'IMG_0002.jpg', datetime: '2026:04:10 07:05:00', offset: '+00:00' },          // no GPS: interpolated from the route
  { name: 'IMG_0003.jpg', datetime: '2026:04:10 07:09:00', offset: '+00:00', lat: 40.004, lon: -74.999 },
  { name: 'IMG_0004.jpg', datetime: '2026:04:10 12:00:00', offset: '+00:00' },          // hours after the run: unmatched
];
const photoDir = join(dir, 'photos');
const { mkdirSync } = await import('node:fs');
mkdirSync(photoDir, { recursive: true });

// ── Run ──────────────────────────────────────────────────────────────────────
const { server, port } = await startServer(0);
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const failures = [];
/** Poll a condition with page.evaluate (waitForFunction needs eval, which the page's CSP rightly forbids). */
const until = async (page, fn, timeout = 8000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { if (await page.evaluate(fn)) return; await page.waitForTimeout(100); }
  throw new Error('timed out waiting for: ' + String(fn).slice(0, 90));
};
const check = (ok, msg) => { if (!ok) { failures.push(msg); console.log('  FAIL:', msg); } else console.log('  ok:', msg); };

const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
let page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
await page.route(/arcgisonline|tile\.openstreetmap/, r => r.abort());
// Desktop Chrome has a share sheet that would wait for a human; test the download fallback instead.
await page.addInitScript(() => { try { delete Navigator.prototype.canShare; } catch {} navigator.canShare = undefined; });
const url = `http://127.0.0.1:${port}/`;

// Render a JPEG in the browser, then add EXIF to a copy per photo.
await page.goto('about:blank');
const base64 = await page.evaluate(async () => {
  const c = document.createElement('canvas'); c.width = 64; c.height = 48;
  const g = c.getContext('2d'); g.fillStyle = '#e65a3c'; g.fillRect(0, 0, 64, 48);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.8));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = ''; bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin);
});
const baseJpeg = Uint8Array.from(Buffer.from(base64, 'base64'));
for (const p of photoSpecs) writeFileSync(join(photoDir, p.name), withExif(baseJpeg, p));


try {
  await page.goto(url);
  await page.waitForSelector('#upload-screen', { state: 'visible' });
  check(await page.evaluate(() => !document.documentElement.classList.contains('dark-mode')), 'defaults to light theme');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#welcome:not([hidden])', { timeout: 3000 });
  check(true, 'closing the first-run dialog leaves a "Load your data" button, not a blank page');
  await page.click('#btn-welcome-upload');
  await page.waitForSelector('#upload-screen', { state: 'visible' });

  await page.setInputFiles('#file-strava', join(dir, 'strava.zip'));
  await page.setInputFiles('#file-apple', join(dir, 'export'));
  await page.setInputFiles('#file-photos', photoSpecs.map(p => join(photoDir, p.name)));
  await page.click('#btn-go');
  await page.waitForSelector('#app-nav.visible', { timeout: 30000 });
  await page.waitForSelector('#view-today.active .rings', { timeout: 10000 });

  check(await page.evaluate(() => document.body.dataset.mode) === 'hybrid', 'defaults to hybrid mode');
  const tabs = await page.$$eval('#nav-tabs .nav-tab', els => els.map(e => e.dataset.view));
  check(['today', 'feed', 'map', 'profile', 'photos'].every(v => tabs.includes(v)) && !tabs.includes('plan') && !tabs.includes('charts') && tabs.includes('wrapped'),
    `hybrid nav without beta: Wrapped, no Plan/Stats: ${tabs.join(', ')}`);
  check(true, 'Apple ZIP uploaded without a .zip extension still loads');
  await page.evaluate(() => { location.hash = '#/plan'; });
  await page.waitForTimeout(400);
  check(!/#\/plan/.test(page.url()) && await page.$('#view-plan.active') === null, 'a #/plan link without beta lands elsewhere');

  // Share card: the activity image is generated (share sheet stubbed out above, so it downloads)
  await page.evaluate(() => { location.hash = '#/activity/strava-1000'; });
  await page.waitForSelector('#act-share');
  const dl = page.waitForEvent('download', { timeout: 10000 });
  await page.click('#act-share');
  const file = await dl;
  check(/\.png$/.test(file.suggestedFilename()), `activity share card downloads a PNG (${file.suggestedFilename()})`);
  await page.evaluate(() => { location.hash = '#/profile'; });
  await page.waitForSelector('#profile-share');
  const dl2 = page.waitForEvent('download', { timeout: 10000 });
  await page.click('#profile-share');
  check(/^my-year-2026\.png$/.test((await dl2).suggestedFilename()), 'year share card downloads my-year-2026.png');


  // The Apple run merges into the Strava run: 6 + yoga = 7 visible workouts
  await page.click('#nav-tabs [data-view="feed"]');
  await page.waitForSelector('#view-feed .feed-card');
  const cards = await page.$$eval('#view-feed .feed-card', c => c.length);
  check(cards === 7, `duplicate merged: ${cards} workouts in the feed (expected 7)`);
  check(await page.$$eval('#view-feed .feed-card .src-badge.apple', e => e.length) >= 1, 'merged workout shows both source badges');

  // Activity page
  await page.click('#view-feed .feed-card[href*="strava-1000"]');
  await page.waitForSelector('.act-stats', { timeout: 10000 });
  await page.waitForSelector('.stream-wrap', { timeout: 10000 });
  check(await page.$('table.splits') !== null, 'activity page shows splits');
  check(/#\/activity\//.test(page.url()), 'activity has a shareable URL');

  // Photo Tour: EXIF offset applied (3 of 4 photos fall inside the run), detail + cinema play
  check(await page.$eval('#nav-photos-badge', e => e.textContent) === '3', 'photos matched to the run using their EXIF time offset (badge shows 3)');
  await page.click('#nav-tab-photos');
  await page.waitForSelector('#photos-screen.visible .photos-row', { timeout: 8000 });
  await page.click('#photos-screen-body .photos-row');
  await page.waitForSelector('#photos-screen-body .pd-tile', { timeout: 8000 });
  const tileCount = await page.$$eval('#photos-screen-body .pd-tile', e => e.length);
  check(tileCount === 3, `Photo Tour detail shows the 3 matched photos (got ${tileCount})`);
  await page.click('#photos-screen-body button:has-text("Play")');
  await page.waitForTimeout(1500);
  check(errors.length === 0, 'cinema tour starts without errors');
  // Cinema tour on a phone: nothing wider than the screen, controls on screen and big enough to tap
  for (const [w, h] of [[390, 844], [375, 667]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(500);
    const audit = await page.evaluate(() => {
      const vw = innerWidth, vh = innerHeight;
      const wide = [...document.querySelectorAll('body *')].filter(e => {
        const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
        return r.width && cs.visibility !== 'hidden' && cs.display !== 'none' && r.right > vw + 1 && !e.closest('.leaflet-pane, .leaflet-control-container');
      }).slice(0, 5).map(e => `${e.tagName.toLowerCase()}#${e.id}.${[...e.classList].join('.')} right=${Math.round(e.getBoundingClientRect().right)}`);
      const cinema = document.body.classList.contains('cinema-tour') ? document.querySelector('.cinema-controls') : null;
      const btns = cinema ? [...cinema.querySelectorAll('button')].filter(b => b.offsetParent) : [];
      const off = btns.filter(b => { const r = b.getBoundingClientRect(); return r.bottom > vh + 1 || r.right > vw + 1 || r.left < -1 || r.top < -1; }).map(b => b.getAttribute('aria-label') || b.textContent.trim());
      const small = btns.filter(b => { const r = b.getBoundingClientRect(); return r.width < 40 || r.height < 40; }).map(b => `${b.getAttribute('aria-label') || b.textContent.trim()} ${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)}`);
      return { over: document.documentElement.scrollWidth - vw, wide, off, small, found: !!cinema, n: btns.length };
    });
    check(audit.found && audit.over <= 0 && !audit.wide.length, `cinema tour fits ${w}px wide (${JSON.stringify(audit.wide)})`);
    check(!audit.off.length, `cinema controls are all on screen at ${w}x${h} (${audit.n} buttons; off: ${JSON.stringify(audit.off)})`);
    check(!audit.small.length, `cinema controls are at least 40px at ${w}px (${JSON.stringify(audit.small)})`);
  }
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.keyboard.press('Escape');
  await page.evaluate(() => { location.hash = '#/feed'; });
  await page.waitForSelector('#view-feed.active .feed-card');

  // Rings: month view draws real arcs; cumulative totals are the exact sums
  // (synthetic data: 14 days of April, Move 300+30i against a goal of 500)
  await page.click('#nav-tabs [data-view="today"]');
  await page.waitForSelector('#view-today.active .rings');
  await page.click('[data-range="month"]');
  const cells = await page.$$eval('.rings-month .ring-day.mini', c => ({ all: c.length, drawn: c.filter(x => x.querySelector('.ring-arc')).length }));
  check(cells.drawn === 14, `month view draws arcs on every day with data (${cells.drawn} of 14; ${cells.all} cells in the month)`);
  const moveText = await page.$eval('.ring-stat.move .ring-stat-val', e => e.textContent.replace(/\s+/g, ''));
  check(moveText === '6,930/7,000kcal', `cumulative Move is the sum of every day over the sum of each day's goal (got ${moveText})`);
  await page.click('[data-range="year"]');
  check(await page.$$eval('.rings-year .ring-day', e => e.length) === 12, 'year view shows all 12 months');
  await page.click('[data-range="day"]');

  // Beta features: ?beta=1 turns Plan and Stats on (and is remembered)
  await page.goto(`${url.split(/[?#]/)[0]}?beta=1#/today`);
  await page.waitForSelector('#app-nav.visible', { timeout: 15000 });
  const betaTabs = await page.$$eval('#nav-tabs .nav-tab', els => els.map(e => e.dataset.view));
  check(betaTabs.includes('plan') && betaTabs.includes('charts'), `?beta=1 shows Plan and Stats: ${betaTabs.join(', ')}`);
  check(await page.$eval('#btn-beta', b => !b.hidden && b.getAttribute('aria-pressed') === 'true'), 'menu shows the beta toggle, on');

  // Feed: a filter set elsewhere is visible and clearable from the Feed
  await page.evaluate(() => { location.hash = '#/charts'; });
  await page.waitForSelector('#filter-from');
  await page.fill('#filter-from', '2026-04-12');
  await page.dispatchEvent('#filter-from', 'change');
  await page.evaluate(() => { location.hash = '#/feed'; });
  await page.waitForSelector('#view-feed.active .active-filters .chip');
  const narrowed = await page.$$eval('#view-feed .feed-card', c => c.length);
  await page.click('#feed-clear-all');
  await until(page, () => document.querySelectorAll('#view-feed .active-filters .chip').length === 0);
  const restored = await page.$$eval('#view-feed .feed-card', c => c.length);
  check(narrowed < restored && restored === 7, `Feed shows a date filter set on Stats and "Clear all" removes it (${narrowed} -> ${restored})`);

  // Plan: import from Apple Health, set a goal, and the targets respond to what you eat
  await page.click('#nav-tabs [data-view="plan"]');
  await page.waitForSelector('#view-plan.active #btn-import-apple');
  await page.click('#btn-import-apple');
  await page.waitForSelector('#p-birth');
  check(await page.$eval('#p-birth', e => e.value) === '1991', 'Plan fills birth YEAR from Apple Health');
  check(await page.$eval('#p-sex', e => e.value) === 'male', 'Plan fills sex from Apple Health');
  check(/^\s*198\.\d lb/.test(await page.$eval('.weight-now strong', e => e.textContent)), 'Plan fills the weigh-in from Apple Health (198 lb)');
  await page.check('#g-lose-on');
  await page.waitForSelector('#g-lose-target');
  await page.fill('#g-lose-target', '180');
  await page.dispatchEvent('#g-lose-target', 'input');
  await page.fill('#s-kcal-num', '2000');
  await page.dispatchEvent('#s-kcal-num', 'input');
  await page.waitForSelector('.hero-line strong');
  const exAt = async () => parseInt((await page.$eval('.plan-tiles .act-stat-val', e => e.textContent)).replace(/[^0-9]/g, ''), 10);
  const at2000 = await exAt();
  await page.fill('#s-kcal-num', '2600');
  await page.dispatchEvent('#s-kcal-num', 'input');
  await page.waitForTimeout(250);
  const at2600 = await exAt();
  check(at2600 > at2000 + 400, `eating more raises the exercise target (2000 kcal -> ${at2000}/week, 2600 kcal -> ${at2600}/week)`);
  await page.click('#scn-dup');
  await page.waitForSelector('.cmp-table');
  check(await page.$$eval('.cmp-table tbody tr', r => r.length) === 2, 'two scenarios are compared side by side');
  await page.reload();
  await page.waitForSelector('#app-nav.visible');
  await page.evaluate(() => { location.hash = '#/plan'; });
  await page.waitForSelector('#g-lose-on');
  const after = { lose: await page.$eval('#g-lose-on', e => e.checked), birth: await page.$eval('#p-birth', e => e.value), url: page.url() };
  check(after.lose && after.birth === '1991', 'plan survives a reload ' + JSON.stringify(after));
  await page.evaluate(() => { location.hash = '#/feed'; });

  // Search: "/" opens it, the query narrows the feed, shows in the URL, and drives the table
  await page.evaluate(() => { location.hash = '#/feed'; });
  await page.waitForSelector('#view-feed.active .feed-card');
  await page.click('#feed-clear-all').catch(() => {});
  await page.keyboard.press('/');
  await page.waitForSelector('#search-bar:not([hidden])');
  await page.fill('#global-search', 'type:run dist:>3km');
  await until(page, () => document.querySelectorAll('#view-feed .feed-card').length === 6);
  check(true, 'typing "type:run dist:>3km" narrows the feed to the 6 runs');
  check(/q=type:run/.test(page.url()), 'the search is in the URL so it can be bookmarked or shared');
  check(/6 of 7 activities/.test(await page.$eval('#search-summary', e => e.textContent)), 'the search summary reports what matched');
  check(await page.$$eval('#view-feed .active-filters .chip.removable', c => c.length) === 2, 'each part of the query shows as a removable chip');
  await page.fill('#global-search', 'dist:>fast');
  await page.waitForSelector('.search-err');
  check(true, 'a bad value is reported inline instead of silently ignored');
  await page.fill('#global-search', 'type:run');
  await until(page, () => document.querySelectorAll('#view-feed .feed-card').length === 6);
  await page.click('#search-table');
  await page.waitForSelector('#view-explore.active .explore-table');
  check(await page.$$eval('#view-explore .explore-table tbody tr', r => r.length) === 6, 'the table view lists the same 6 activities');
  await page.click('#view-explore [data-sort="dist"]');
  await until(page, () => document.querySelector('#view-explore th[aria-sort="descending"]'));
  check(true, 'clicking a column sorts the table (aria-sort set)');
  check(await page.$('#explore-csv:not([disabled])') !== null, 'the current results can be exported as CSV');
  // drill-down: a by-type row in Stats lands on that type's activities
  await page.click('#search-clear');
  await page.evaluate(() => { location.hash = '#/charts'; });
  await page.waitForSelector('#stats-detail tr.drillable');
  await page.click('#stats-detail tr.drillable[data-drill="type:run"]');
  await page.waitForSelector('#view-feed.active .feed-card');
  check(await page.$$eval('#view-feed .feed-card', c => c.length) === 6, 'clicking a type row in Stats drills down to those 6 runs');
  await page.click('#search-clear');
  await page.keyboard.press('Escape');

  // Map: filters, counted legend, basemap, side-panel list, timelapse stepping
  await page.evaluate(() => { location.hash = '#/map'; });
  await page.waitForSelector('#map-chips .chip');
  await until(page, () => /6 of 6 routes/.test(document.getElementById('map-count').textContent), 15000);
  check(true, 'the map shows a live count of the routes it is drawing (6 of 6)');
  check(await page.$$eval('#map-activities .act-row-btn', r => r.length) === 6, 'the Activities panel lists the same 6 routes');
  check(/Run\s*6/.test(await page.$eval('#map-legend-type-items', e => e.textContent)), 'the legend counts routes per type');
  await page.selectOption('#map-basemap', 'terrain');
  check(await page.$eval('#heatmap', e => e.classList.contains('bm-terrain')), 'the basemap can be switched (terrain)');
  await page.selectOption('#map-basemap', 'light');
  await page.click('.etab[data-tab="timelapse"]');
  await page.click('#tl-next');
  check(/1 \/ 6/.test(await page.$eval('#tl-count-label', e => e.textContent)), 'the timelapse can be stepped one route at a time');
  await page.click('#tl-reset-btn');
  await page.evaluate(() => { location.hash = '#/feed'; });

  // Wrapped (beta)
  check((await page.$$eval('#nav-tabs .nav-tab', e => e.map(x => x.dataset.view))).includes('wrapped'), 'nav has Wrapped');
  await page.evaluate(() => { location.hash = '#/wrapped'; });
  await page.waitForSelector('#wrapped-play:not([disabled])', { timeout: 30000 });
  const tilesN = await page.$$eval('.wrapped-tile', t => t.length);
  check(tilesN >= 3, `Wrapped builds a gallery of cards (${tilesN})`);
  check(await page.$('.wrapped-tile:last-child input') === null, 'the summary card cannot be left out');
  await page.click('#wrapped-play');
  await page.waitForSelector('.wrapped-player');
  check(await page.$$eval('.wrapped-bar', b => b.length) === tilesN, 'one progress segment per card');
  const stage = await page.$eval('.wrapped-tap', e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const label = () => page.getAttribute('.wrapped-canvas', 'aria-label');
  await page.mouse.click(stage.x + stage.w * 0.85, stage.y + stage.h / 2);
  check(/^Card 2 of/.test(await label()), 'tapping the right side goes to the next card');
  await page.mouse.click(stage.x + stage.w * 0.1, stage.y + stage.h / 2);
  check(/^Card 1 of/.test(await label()), 'tapping the left side goes back');
  await page.mouse.move(stage.x + stage.w / 2, stage.y + stage.h / 2);
  await page.mouse.down(); await page.waitForTimeout(500);
  check(await page.$eval('.wrapped-player', e => e.classList.contains('paused')), 'holding pauses the story');
  await page.mouse.up();
  check(await page.$eval('.wrapped-player', e => !e.classList.contains('paused')) && /^Card 1 of/.test(await label()), 'releasing a hold resumes without skipping');
  const wdl = page.waitForEvent('download');
  await page.click('[data-act="share"]');
  check(/^wrapped-\d{4}-01-intro\.png$/.test((await wdl).suggestedFilename()), 'a card downloads as a PNG');
  await page.keyboard.press('Escape');
  check(await page.$('.wrapped-player') === null, 'Esc closes Wrapped');
  const zdl = page.waitForEvent('download');
  await page.click('#wrapped-save-all');
  check(/^wrapped-\d{4}\.zip$/.test((await zdl).suggestedFilename()), 'Save all downloads a ZIP of the cards');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const before = errors.length;
  await page.click('#wrapped-play');
  await page.waitForTimeout(150);
  const painted = await page.$eval('.wrapped-canvas', c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4000) if (d[i] !== d[0]) n++; return n; });
  check(painted > 10 && errors.length === before, 'with reduced motion the final frame is drawn immediately');
  await page.keyboard.press('Escape');
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // Modes
  for (const mode of ['apple', 'strava', 'hybrid']) {
    await page.click(`#mode-switch [data-mode="${mode}"]`);
    check(await page.evaluate(() => document.body.dataset.mode) === mode, `switched to ${mode}`);
  }
  await page.click('#mode-switch [data-mode="strava"]');
  await page.evaluate(() => { location.hash = '#/feed'; });
  await page.waitForSelector('#view-feed.active .feed-card');
  check(await page.$$eval('#nav-tabs .nav-tab', e => e.map(x => x.dataset.view).includes('profile')), 'strava mode has Profile');

  // Theme
  await page.click('#btn-theme-toggle');
  check(await page.evaluate(() => document.documentElement.classList.contains('dark-mode')), 'dark theme can be selected');
  await page.click('#btn-theme-toggle');

  // Persistence: wait for the background route save, then reload
  await page.click('#mode-switch [data-mode="hybrid"]');
  await page.waitForTimeout(2500);
  await page.reload();
  await page.waitForSelector('#app-nav.visible', { timeout: 15000 });
  check(await page.evaluate(() => !document.getElementById('upload-modal-backdrop').classList.contains('visible')), 'reload restores data without the upload dialog');

  // Phone: no horizontal overflow
  await page.setViewportSize({ width: 390, height: 800 });
  for (const v of ['today', 'feed', 'map', 'awards', 'plan', 'charts', 'wrapped']) {
    await page.evaluate((h) => { location.hash = `#/${h}`; }, v);
    await page.waitForTimeout(700);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(over <= 0, `no horizontal overflow on ${v} at 390px`);
  }

  // Phone nav: four tabs + More; the overflow views live in the More sheet.
  await page.evaluate(() => { location.hash = '#/today'; });
  await page.waitForTimeout(400);
  const visibleTabs = await page.$$eval('#nav-tabs .nav-tab', els => els.filter(e => e.offsetParent !== null).length);
  check(visibleTabs <= 5, `phone tab bar shows at most 5 tabs (${visibleTabs})`);
  if (await page.$('#nav-more')) {
    await page.click('#nav-more');
    const item = await page.$('#nav-more-pop:not([hidden]) .nav-more-item');
    check(!!item, 'More opens a sheet of the other views');
    const target = await item.getAttribute('data-view');
    await item.click();
    await page.waitForTimeout(500);
    check(await page.evaluate(() => location.hash).then(h => h.includes(target)) && await page.$eval('#nav-more', b => b.classList.contains('active')),
      `More sheet navigates to ${target} and the More tab shows as current`);
  }

  // A second tab shares the session; a new session (every tab closed) starts empty.
  const page2 = await ctx.newPage();
  await page2.goto(page.url());
  await page2.waitForSelector('#app-nav.visible', { timeout: 15000 });
  check(await page2.evaluate(() => !document.getElementById('upload-modal-backdrop').classList.contains('visible')), 'a second tab keeps the data while the first is open');
  await page2.close();
  const appUrl = page.url();
  await page.close();
  const page3 = await ctx.newPage();
  page3.on('pageerror', e => errors.push(String(e)));
  await page3.goto(appUrl);
  await page3.waitForSelector('#upload-modal-backdrop.visible', { timeout: 15000 });
  check(true, 'closing every tab clears the data: the next visit starts at the upload dialog');
  page = page3;
  await page.route(/arcgisonline|tile\.openstreetmap/, r => r.abort());
  await page.setInputFiles('#file-strava', join(dir, 'strava.zip'));
  await page.click('#btn-go');
  await page.waitForSelector('#app-nav.visible', { timeout: 30000 });
  await page.waitForSelector('#upload-modal-backdrop:not(.visible)', { timeout: 10000 }).catch(() => {});

  // Delete
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.click('#btn-menu');
  await page.click('#btn-delete-data');
  await page.click('#btn-delete-data');
  await page.waitForSelector('#upload-modal-backdrop.visible');
  await page.reload();
  await page.waitForSelector('#upload-modal-backdrop.visible');
  check(true, 'delete wipes saved data (upload dialog returns after reload)');

  check(errors.length === 0, `no console errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
} catch (e) {
  failures.push(`exception: ${e.message}`);
  console.log('  EXCEPTION:', e.message);
}

await browser.close();
server.close();
console.log(failures.length ? `\n${failures.length} check(s) failed` : '\nall checks passed');
process.exit(failures.length ? 1 : 0);
