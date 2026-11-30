// Orders every Kaiten Express level after the tutorial by complexity, in a sawtooth (owner, 30 November 2026:
// "rank the levels by complexity and rearrange the levels so players get into a zone").
//   - Score: complexity() in quality.ts (moves, setups, reverses, traps, biggest chain, search size, trains).
//   - Sets of 10. Each set climbs, and ends on a peak borrowed from the next set's difficulty; the level it
//     displaces opens the next set, so every set starts with a breather below the peak before it.
//   - Kyoto Crossing is a named milestone: it takes the peak slot whose score is closest to its own.
// Writes prototypes/densha-domino/src/game/order.ts and rewrites puzzle-contracts.ts in the new level order.
// scripts/check-densha-quality.mjs checks the shape. Usage: node scripts/order-densha-levels.mjs
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const game = path.join(root, 'prototypes/densha-domino/src/game');
const SET = 10, MILESTONE = 'Kyoto Crossing';
const b = await build({
  stdin: { contents: "export {analyze,planLabels,complexity} from './quality';export {LEVEL_SOURCES,TUTORIAL_LEVELS,parseLevel} from './levels';export {BRIDGE} from './bridge';export {PACK} from './pack';export {PUZZLE_CONTRACTS} from './puzzle-contracts';export {LEVEL_REPAIRS} from './level-repairs';", resolveDir: game, loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'error',
});
const R = await import('data:text/javascript;base64,' + Buffer.from(b.outputFiles[0].text).toString('base64'));

const levelOf = (s) => { const fix = s.quality ? undefined : R.LEVEL_REPAIRS[s.name]; return R.parseLevel(s.name, fix?.rows ?? s.rows, fix?.axis ?? s.axis, fix?.head ?? s.head); };
const scored = [...R.LEVEL_SOURCES.slice(R.TUTORIAL_LEVELS), ...R.BRIDGE, ...R.PACK].map((src) => {
  const level = levelOf(src), a = R.analyze(level, undefined, 400000);
  if (!a) throw new Error(src.name + ' could not be analysed');
  const L = R.planLabels(level, a.plan);
  return { src, score: +R.complexity({ par: a.par, setups: L.setups, reverses: L.reverses, traps: a.traps, biggest: L.biggest, states: a.states, trains: level.trains.length }).toFixed(2) };
});
const sorted = [...scored].sort((x, y) => x.score - y.score || x.src.name.localeCompare(y.src.name));

// Sets of consecutive ranks; each set's peak is the second-hardest of the next set, and the displaced level
// (this set's hardest) opens the next set.
const sets = [];
for (let i = 0; i < sorted.length; i += SET) sets.push(sorted.slice(i, i + SET));
for (let k = 0; k + 1 < sets.length; k++) {
  const next = sets[k + 1];
  if (next.length < 3) continue;
  const own = sets[k].pop(), borrowed = next.splice(next.length - 2, 1)[0];
  sets[k].push(borrowed);
  next.unshift(own);
}
const order = sets.flat();
// The milestone takes the nearest-scoring peak slot (swap places with that peak).
const peaks = sets.map((s, k) => sets.slice(0, k).reduce((n, x) => n + x.length, 0) + s.length - 1);
const at = order.findIndex((o) => o.src.name === MILESTONE);
const slot = peaks.reduce((best, p) => Math.abs(order[p].score - order[at].score) < Math.abs(order[best].score - order[at].score) ? p : best, peaks[0]);
[order[at], order[slot]] = [order[slot], order[at]];

fs.writeFileSync(path.join(game, 'order.ts'), `// Written by scripts/order-densha-levels.mjs: levels after the tutorial, in sawtooth order, with their complexity\n// scores (quality.ts). Do not edit by hand; rerun the script after changing pack.ts or bridge.ts.\nexport const LEVEL_ORDER: { name: string; score: number }[] = [\n${order.map((o) => `  { name: ${JSON.stringify(o.src.name)}, score: ${o.score} },`).join('\n')}\n];\n`);

const byName = new Map(R.PUZZLE_CONTRACTS.map((c) => [c.name, c]));
const all = [...R.LEVEL_SOURCES.slice(0, R.TUTORIAL_LEVELS), ...order.map((o) => o.src)];
const contracts = all.map((s, i) => {
  const c = s.quality ? { name: s.name, ...s.quality } : byName.get(s.name);
  if (!c) throw new Error(s.name + ' has no contract');
  return { level: i + 1, name: c.name, par: c.par, minChain: c.minChain, minFinal: c.minFinal, plan: c.plan };
});
fs.writeFileSync(path.join(game, 'puzzle-contracts.ts'), `// Optimal setup/chain proofs. Regeneration must preserve these quality targets.\n// Level numbers follow order.ts (scripts/order-densha-levels.mjs). Proofs come from levels.ts (tutorial, Kyoto\n// Crossing), bridge.ts and pack.ts.\nexport const PUZZLE_CONTRACTS = [\n${contracts.map((c) => '  ' + JSON.stringify(c)).join(',\n')}\n];\n`);
console.log(`ordered ${order.length} levels after the tutorial; ${MILESTONE} is level ${R.TUTORIAL_LEVELS + slot + 1}`);
sets.forEach((s, k) => console.log(`set ${k + 1} (levels ${R.TUTORIAL_LEVELS + 1 + k * SET}-${R.TUTORIAL_LEVELS + k * SET + s.length}): ${s.map((o) => o.score.toFixed(1)).join(' ')}`));
