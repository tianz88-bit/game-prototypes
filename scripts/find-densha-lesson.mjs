// Tutorial lesson finder (owner, 29 November 2026: "Tutorial didn't teach reversing"). Searches small boards for a
// lesson whose ONLY optimal first move is a reverse: swiping a train away from its face to park it (no train
// leaves), while its forward swipe does nothing. The rest of the solution then needs that parked train or the
// gap it opened. Prints the best candidates as level sources. Usage: node scripts/find-densha-lesson.mjs [seconds=60]
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const b = await build({
  stdin: { contents: "export {parseLevel} from './levels';export {applyTap,initialState,legalMoves} from './rules';export {solve} from './solver';export {analyze,planLabels} from './quality';", resolveDir: path.join(root, 'prototypes/densha-domino/src/game'), loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'error',
});
const R = await import('data:text/javascript;base64,' + Buffer.from(b.outputFiles[0].text).toString('base64'));

const seconds = Number(process.argv[2] ?? 60);
let seed = 7331;
// mulberry32: a 32-bit generator. (seed * 1103515245) overflows exact doubles, which makes boards repeat.
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (n) => Math.floor(rnd() * n);
const until = Date.now() + seconds * 1000;
const found = new Map();
let tried = 0;
const stage = {};
const drop = (k) => { stage[k] = (stage[k] || 0) + 1; };
while (Date.now() < until) {
  const W = 5, H = 5, T = 3 + pick(2);
  const g = Array.from({ length: H }, () => Array(W).fill('.'));
  for (let o = pick(3); o > 0; o--) g[pick(H)][pick(W)] = 'b';
  const axis = {}, head = {};
  let placed = 0;
  for (let k = 0; k < 40 && placed < T; k++) {
    const L = String.fromCharCode(65 + placed), ax = rnd() < 0.5 ? 'h' : 'v', len = 1 + pick(2);
    const line = pick(ax === 'h' ? H : W), st = pick((ax === 'h' ? W : H) - len + 1);
    const cells = Array.from({ length: len }, (_, i) => (ax === 'h' ? [line, st + i] : [st + i, line]));
    if (cells.some(([y, x]) => g[y][x] !== '.')) continue;
    cells.forEach(([y, x]) => { g[y][x] = L; });
    axis[L] = ax; head[L] = rnd() < 0.5 ? -1 : 1; placed++;
  }
  if (placed < T) continue;
  const rows = g.map((r) => r.join(''));
  const key = rows.join('/') + JSON.stringify(head) + JSON.stringify(axis);
  if (found.has(key)) continue;
  let level;
  try { level = R.parseLevel('lesson', rows, axis, head); } catch { continue; }
  tried++;
  const s0 = R.initialState(level);
  const sol = R.solve(level, s0, 20000);
  if (!sol.moves.length || sol.truncated || sol.par < 2 || sol.par > 3) { drop('par'); continue; }
  // Every optimal first move must be the same reverse park.
  const optimal = R.legalMoves(level, s0).filter((m) => {
    const r = R.applyTap(level, s0, m);
    if (r.events.length === 0) return false;
    const rest = R.solve(level, r.state, 20000);
    return rest.moves.length || r.exited === level.trains.length ? rest.par + 1 === sol.par : false;
  });
  if (optimal.length !== 1) { drop('optimal ' + optimal.length); continue; }
  const m = optimal[0], t = level.trains[m.train];
  const r = R.applyTap(level, s0, m);
  if (m.dir === t.headDir) { drop('first not reverse'); continue; }
  if (r.exited !== 0) { drop('first exits'); continue; }
  if (r.links !== 1) { drop('first links ' + r.links); continue; }
  // Its forward swipe does nothing (face blocked), so the player has to think "back up".
  const fwd = R.applyTap(level, s0, { train: m.train, dir: t.headDir });
  if (fwd.events.length !== 0) { drop('forward moves'); continue; }
  // The finish is a chain: the last move clears 2+ trains.
  const plan = [m, ...R.solve(level, r.state, 20000).moves];
  let st = s0, last = 0;
  for (const mv of plan) { const rr = R.applyTap(level, st, mv); st = rr.state; last = rr.exited; }
  if (last < 2) { drop('small finale'); continue; }
  // Clearest lesson: a prop right in front of the face (the reason to back up), few trains, a big finish.
  const fc = t.axis === 'h' ? t.start + (t.headDir > 0 ? t.len : -1) : t.line, fr = t.axis === 'h' ? t.line : t.start + (t.headDir > 0 ? t.len : -1);
  const propAhead = fr >= 0 && fr < H && fc >= 0 && fc < W && rows[fr][fc] === 'b';
  const score = (propAhead ? 6 : 0) + (level.trains.length === 3 ? 2 : 0) + (sol.par === 2 ? 2 : 0) + last * 2 - (rows.join('').split('b').length - 1);
  found.set(key, { rows, axis, head, par: sol.par, first: `${t.letter} ${m.dir > 0 ? '+' : '-'} (face ${t.headDir > 0 ? '+' : '-'})`, finale: last, propAhead, score });
}
const list = [...found.values()].sort((a, b) => b.score - a.score).slice(0, 6);
console.log(`tried ${tried} boards in ${seconds} s, ${found.size} lessons found; dropped at ${JSON.stringify(stage)}`);
for (const c of list) console.log(JSON.stringify(c));
