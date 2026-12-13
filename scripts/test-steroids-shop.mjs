// Hangar pricing (owner, 8 December 2026): the first ship an account buys costs
// unlockPrices.firstShip; later ships, and calls without the account's unlocks, cost the normal price.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const bundled = await build({ stdin: { contents: "export * from './prototypes/steroids-alpha/sim/unlocks';export {TUNE} from './prototypes/steroids-alpha/sim/tune';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', write: false });
const S = await import('data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const t = S.TUNE, p = t.unlockPrices, u = (id) => S.UNLOCKS.find((x) => x.id === id);
assert(p.firstShip < p.ship, 'first ship is the cheaper one');
assert.equal(S.unlockPrice(u('ship.scrappy'), t, []), p.firstShip, 'a new account pays the first-ship price');
assert.equal(S.unlockPrice(u('ship.interceptor'), t, ['palette.1']), p.firstShip, 'cosmetics do not use it up');
assert.equal(S.unlockPrice(u('ship.interceptor'), t, ['ship.scrappy']), p.ship, 'the second ship costs the normal price');
assert.equal(S.unlockPrice(u('ship.scrappy'), t), p.ship, 'without the account the normal price applies');
assert.equal(S.unlockPrice(u('palette.1'), t, []), p.palette, 'other items are unchanged');
assert.equal(S.unlockPrice(u('ship.sparrow'), t, []), null, 'the free Sparrow is not sold');
console.log('PASS shop pricing: first ship', p.firstShip, 'then', p.ship, '; permanent catalogue only');

// At the owner's 1,500 CR Lawless example, buying one reward per saving goal.
const runs=price=>Math.ceil(price/1500);
assert.deepEqual([p.badge,p.tag,p.palette,p.firstShip,p.flame,p.shield,p.killfx,p.evolution,p.ship].map(runs),
                 [1,1,2,2,2,2,3,3,4]);
assert.equal(u('flame.prismatic').crystalPrice,100);
