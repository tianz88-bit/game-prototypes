// Checks the Kaiten Express daily puzzles: every turned board (src/game/daily.ts) must keep its source level's par.
// Usage: node scripts/check-densha-daily.mjs [days=60] [all]   ("all" also checks all 8 symmetries of every pool level)
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const b = await build({
  stdin: { contents: "export {dailyFor,dateKey,transformSource} from './daily';export {ALL_SOURCES,FIXED_LEVELS,parseLevel} from './levels';export {solve} from './solver';", resolveDir: path.join(root, 'prototypes/densha-domino/src/game'), loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'error',
});
const R = await import('data:text/javascript;base64,' + Buffer.from(b.outputFiles[0].text).toString('base64'));
const days = Number(process.argv[2] ?? 60), all = process.argv[3] === 'all';
const start = new Date();
for (let i = 0; i < days; i++) {
  const key = R.dateKey(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  const d = R.dailyFor(key);
  const sol = R.solve(d.level);
  assert.ok(!sol.truncated, `${key} needs an exact par`);
  assert.equal(sol.par, d.par, `${key} (${d.source}, symmetry ${d.transform}) changed par`);
}
console.log(`ok: ${days} dailies from today keep their source par`);
if (all) {
  let n = 0;
  for (let i = R.FIXED_LEVELS + 10; i < R.ALL_SOURCES.length; i++) {
    const src = R.ALL_SOURCES[i];
    for (let t = 0; t < 8; t++) {
      const s = R.transformSource(src, t), lvl = R.parseLevel(src.name, s.rows, s.axis, s.head), sol = R.solve(lvl);
      assert.equal(sol.par, src.quality.par, `${src.name} symmetry ${t} changed par`); n++;
    }
  }
  console.log(`ok: all ${n} symmetries of the pool keep their par`);
}
