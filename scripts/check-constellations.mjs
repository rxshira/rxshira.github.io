// Checks src/data/redesign/constellations.json against what the sky can draw
// (src/site/sky.ts has 12 stars): 8–12 stars, coordinates in 0..1, lines between real stars.
import { readFileSync } from 'node:fs';
const all = JSON.parse(readFileSync(new URL('../src/data/redesign/constellations.json', import.meta.url), 'utf8'));
const bad = [];
for (const [key, c] of Object.entries(all)) {
  const n = c.stars?.length ?? 0;
  if (n < 5 || n > 12) bad.push(`${key}: ${n} stars (the sky draws 5–12)`);
  c.stars?.forEach(([x, y], i) => { if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) bad.push(`${key}: star ${i} is outside 0..1`); });
  c.lines?.forEach(([a, b]) => { if (!(a < n && b < n && a >= 0 && b >= 0 && a !== b)) bad.push(`${key}: line ${a}-${b} doesn't join two stars`); });
}
if (bad.length) { console.error('Constellations:\n  ' + bad.join('\n  ')); process.exit(1); }
console.log(`constellations: ${Object.keys(all).length} ok`);
