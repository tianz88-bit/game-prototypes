// Deterministic rule checks for Chimera Reels (live): the Super states, the
// shared action plan the HUD and Auto read, Auto timing and the battle log.
// Run: node scripts/check-chimera-reels.mjs
import {
  actionPlan, createCombat, execute, holdAuto, makeFighter, pocket, setAuto, superTracks, tick,
  type Combat, type Fighter, type StripTile,
} from '../prototypes/chimera-reels/src/sim/combat';
import { PARTS, STARTERS, type TileId } from '../prototypes/chimera-reels/src/sim/content';
import { makeRng } from '../prototypes/chimera-reels/src/sim/rng';
import { tune } from '../prototypes/chimera-reels/src/tune';

const fails: string[] = [];
let checks = 0;
function expect(name: string, ok: boolean, detail = '') {
  checks++;
  if (!ok) fails.push(`${name}${detail ? `: ${detail}` : ''}`);
}

/** Part index that supplies a tile (moves and mutators), for realistic pocket tiles. */
function partOf(f: Fighter, id: TileId): number | undefined {
  const i = f.parts.findIndex((p) => (PARTS[p.id].moves as TileId[]).includes(id) || (PARTS[p.id].mutators as TileId[]).includes(id));
  return i >= 0 ? i : undefined;
}

/** A fresh fight with both monsters idle: no AI, cooldowns far away. */
function fixture(): Combat {
  const player = makeFighter('player', STARTERS[0]);
  const enemy = makeFighter('enemy', STARTERS[2]);
  const c = createCombat(player, enemy, makeRng(1));
  c.enemyAi = false;
  for (const f of [player, enemy]) {
    f.cooldown = 999;
    f.shield = 0;
  }
  return c;
}

/** Land the player's reels on these rows ([move, target, mut] top, line, bottom) with this pocket. */
function land(c: Combat, rows: [TileId, TileId, TileId][], stored: TileId[], side: 'player' | 'enemy' = 'player') {
  const f = c.fighters[side];
  for (let reel = 0; reel < 3; reel++) {
    f.strips[reel] = rows.map((r) => ({ id: r[reel], part: reel === 1 ? undefined : partOf(f, r[reel]) }) as StripTile);
  }
  f.reelPos = [1, 1, 1];
  f.pocket = stored.map((id) => ({ id, part: partOf(f, id) }));
  f.landed = true;
  f.spinLeft = 0;
  f.aiWait = 0;
  f.autoHeld = false;
}

const supersLogged = (c: Combat) => c.log.filter((e) => e.side === 'player' && e.kind === 'execute' && e.tier >= 3).length;
const superEvents = (c: Combat) => c.events.filter((e) => e.type === 'action' && e.side === 'player' && e.isSuper).length;

export async function main() {
  // 1. Near-match: 2 Claws stored, Bite on the line, no Claw to pocket.
  {
    const c = fixture();
    land(c, [['slam', 't_body', 'blank'], ['bite', 't_head', 'blank'], ['slam', 't_body', 'blank']], ['claw', 'claw']);
    const t = superTracks(c.fighters.player).find((x) => x.move === 'claw');
    const plan = actionPlan(c)!;
    expect('near-match: Claw 2/3 not armed', !!t && t.count === 2 && !t.armed);
    expect('near-match: no Super on Execute', plan.execute !== null && !plan.execute.isSuper);
    expect('near-match: Pocket does not charge', plan.pocket.charges === null);
  }
  // 2. This Pocket completes the stack: 2 Claws stored, a Claw on a side row.
  {
    const c = fixture();
    land(c, [['claw', 't_body', 'blank'], ['bite', 't_head', 'blank'], ['slam', 't_body', 'blank']], ['claw', 'claw']);
    const plan = actionPlan(c)!;
    expect('complete: Pocket charges Claw', plan.pocket.charges === 'claw', String(plan.pocket.charges));
    expect('complete: Execute is not a Super', !!plan.execute && !plan.execute.isSuper);
    pocket(c, 'player');
    const t = superTracks(c.fighters.player).find((x) => x.move === 'claw');
    expect('complete: Claw armed after Pocket', !!t && t.armed);
    expect('complete: no Super logged', supersLogged(c) === 0);
  }
  // 3. Mismatched spin: Claw armed, Bite on the line. Execute is an ordinary Bite; the Claws stay.
  {
    const c = fixture();
    land(c, [['slam', 't_body', 'blank'], ['bite', 't_head', 'blank'], ['slam', 't_body', 'blank']], ['claw', 'claw', 'claw']);
    const plan = actionPlan(c)!;
    expect('mismatch: Execute is not a Super', !!plan.execute && !plan.execute.isSuper && plan.execute.tier === 0);
    execute(c, 'player');
    const t = superTracks(c.fighters.player).find((x) => x.move === 'claw');
    expect('mismatch: Claw still armed', !!t && t.armed);
    expect('mismatch: no Super logged', supersLogged(c) === 0 && superEvents(c) === 0);
  }
  // 4. Lost tile: Claw armed, the enemy hits the part the Claws came from.
  {
    const c = fixture();
    land(c, [['slam', 't_body', 'blank'], ['bite', 't_head', 'blank'], ['slam', 't_body', 'blank']], ['claw', 'claw', 'claw']);
    const p = c.fighters.player;
    const claws = partOf(p, 'claw')!;
    const zone = p.parts[claws].zone!;
    land(c, [['slam', 't_body', 'blank'], ['slam', `t_${zone}` as TileId, 'blank'], ['slam', 't_body', 'blank']], [], 'enemy');
    execute(c, 'enemy');
    const t = superTracks(p).find((x) => x.move === 'claw');
    expect('lost tile: Claw no longer armed', !t || !t.armed, JSON.stringify(t));
    expect('lost tile: drop event sent', c.events.some((e) => e.type === 'drop' && e.side === 'player' || e.type === 'break' && e.side === 'player'));
  }
  // 5. Ordinary boosted hit: 2 Claws stored, Claw on the line.
  {
    const c = fixture();
    land(c, [['slam', 't_body', 'blank'], ['claw', 't_head', 'blank'], ['slam', 't_body', 'blank']], ['claw', 'claw']);
    const plan = actionPlan(c)!;
    expect('boosted: tier 2, not a Super', !!plan.execute && plan.execute.tier === 2 && !plan.execute.isSuper);
    const hp = c.fighters.enemy.hp;
    execute(c, 'player');
    expect('boosted: dealt the shown HP', hp - c.fighters.enemy.hp === plan.execute!.hit.toHp, `${hp - c.fighters.enemy.hp} vs ${plan.execute!.hit.toHp}`);
    expect('boosted: no Super logged', supersLogged(c) === 0 && superEvents(c) === 0);
  }
  // 6. True Super: 3 Claws stored, Claw on the line.
  {
    const c = fixture();
    land(c, [['slam', 't_body', 'blank'], ['claw', 't_head', 'blank'], ['slam', 't_body', 'blank']], ['claw', 'claw', 'claw']);
    const plan = actionPlan(c)!;
    expect('super: plan says Super', !!plan.execute && plan.execute.isSuper);
    const hp = c.fighters.enemy.hp;
    execute(c, 'player');
    expect('super: dealt the shown HP', hp - c.fighters.enemy.hp === plan.execute!.hit.toHp);
    expect('super: logged exactly once', supersLogged(c) === 1 && superEvents(c) === 1, `${supersLogged(c)} log, ${superEvents(c)} events`);
    expect('super: stack spent', !superTracks(c.fighters.player).some((x) => x.move === 'claw'));
  }
  // 7. Auto plays what the plan says, once.
  for (const [name, line, want] of [['attack', 'claw', 'execute'], ['whiff', 'blank', 'pocket']] as const) {
    const c = fixture();
    setAuto(c, true);
    land(c, [['slam', 't_body', 'quick'], [line, 't_head', 'blank'], ['bite', 't_legs', 'blank']], []);
    const plan = actionPlan(c)!;
    expect(`auto ${name}: plan picks ${want}`, plan.auto === want, plan.auto);
    tick(c, tune.auto.decideSec - 0.05);
    expect(`auto ${name}: waits for the countdown`, c.fighters.player.landed);
    tick(c, 0.1);
    const acted = !c.fighters.player.landed;
    const did = c.log.length ? 'execute' : c.fighters.player.pocket.length ? 'pocket' : 'none';
    expect(`auto ${name}: acted once as shown`, acted && did === want, did);
  }
  // 8. Manual press at the deadline: one action only.
  {
    const c = fixture();
    setAuto(c, true);
    land(c, [['slam', 't_body', 'blank'], ['claw', 't_head', 'blank'], ['slam', 't_body', 'blank']], []);
    c.fighters.player.aiWait = tune.auto.decideSec - 0.001;
    execute(c, 'player');
    tick(c, 0.05);
    expect('deadline: exactly one action', c.log.filter((e) => e.side === 'player').length === 1);
  }
  // 9. Take over one roll, then Auto resumes on the next.
  {
    const c = fixture();
    setAuto(c, true);
    land(c, [['slam', 't_body', 'blank'], ['claw', 't_head', 'blank'], ['slam', 't_body', 'blank']], []);
    holdAuto(c);
    tick(c, 5);
    expect('hold: Auto leaves the held roll alone', c.fighters.player.landed && c.log.length === 0);
    execute(c, 'player');
    const p = c.fighters.player;
    p.cooldown = 0.01;
    for (let i = 0; i < 400 && !p.landed; i++) tick(c, 0.02);
    expect('hold: next roll lands', p.landed);
    for (let i = 0; i < 200 && p.landed; i++) tick(c, 0.02);
    expect('hold: Auto resumes on the next roll', !p.landed && c.log.filter((e) => e.side === 'player').length === 2);
  }
  // 10. Switching Auto off cancels the pending action; on restarts the countdown.
  {
    const c = fixture();
    setAuto(c, true);
    land(c, [['slam', 't_body', 'blank'], ['claw', 't_head', 'blank'], ['slam', 't_body', 'blank']], []);
    c.fighters.player.aiWait = tune.auto.decideSec - 0.01;
    setAuto(c, false);
    tick(c, 1);
    expect('auto off: nothing fires', c.fighters.player.landed && c.log.length === 0);
    setAuto(c, true);
    tick(c, tune.auto.decideSec - 0.1);
    expect('auto on: fresh countdown', c.fighters.player.landed);
  }
  console.log(`${checks} checks, ${fails.length} failed`);
  for (const f of fails) console.log('FAIL', f);
  if (fails.length) process.exitCode = 1;
}
