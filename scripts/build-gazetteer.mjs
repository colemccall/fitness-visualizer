// Builds vendor/geo/cities.txt from GeoNames cities15000.txt (CC BY 4.0, https://www.geonames.org).
// Usage: node scripts/build-gazetteer.mjs path/to/cities15000.txt
// Output lines: name|region|lat*100|lng*100   (region = US state code, else country code)
import { readFileSync, writeFileSync } from 'node:fs';
const rows = readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean).map(l => l.split('\t'));
const out = rows.map(c => [c[2] || c[1], c[8] === 'US' ? c[10] : c[8], Math.round(+c[4] * 100), Math.round(+c[5] * 100)].join('|'));
writeFileSync(new URL('../vendor/geo/cities.txt', import.meta.url), out.join('\n') + '\n');
console.log(out.length, 'places');
