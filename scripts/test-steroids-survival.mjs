// Accelerated full run in the real in-memory room. Top up only the test pilot
// so even a poor steering policy can exercise all 20 stages.
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const result=await build({stdin:{contents:`
  export { VeyrRun } from './prototypes/steroids-alpha/src/tutorial/veyrRuns';
  export { newShip, stepShip } from './prototypes/steroids-alpha/sim/ship';
  export { SurvivalRun } from './prototypes/steroids-alpha/src/tutorial/survival';
  export { encodeInput } from './prototypes/steroids-alpha/sim/protocol';
  export { TUNE } from './prototypes/steroids-alpha/sim/tune';`,resolveDir:process.cwd()},
  bundle:true,format:'cjs',platform:'node',write:false});
const scores=new Map();
globalThis.localStorage={getItem:k=>scores.get(k),setItem:(k,v)=>scores.set(k,v)};
const m={exports:{}};
new Function('module','exports','require',result.outputFiles[0].text)(m,m.exports,createRequire(import.meta.url));
const {SurvivalRun,encodeInput,TUNE}=m.exports;
// Exercise real physics and gun cooldowns across the horizontal seam.
for(const [kind,rounds] of Object.entries({Dart:3,Fan:3,Hook:4,Prime:6})){
  const {VeyrRun,newShip,stepShip}=m.exports;
  function fly(dodge){
    const ai=new VeyrRun(kind,2),target=newShip(200,2000,0,0);
    const ship=newShip(TUNE.world.width-330,2000,0,TUNE.ship.maxSpeed);
    const shots=[],trace=[];
    for(let i=0;i<12*TUNE.net.tickHz;i++){
      if(dodge&&i===2)target.y+=420;
      const input=ai.step(ship,target),before=ship.shots;
      assert(input.thrust>=0&&!(input.dash&&input.fire)); // lets go of thrust to refill its dash meter (owner, 19 December 2026)
      if(ai.phase==='bank')assert(!input.fire);
      stepShip(ship,input,1/TUNE.net.tickHz,TUNE);
      if(before!==ship.shots)shots.push([i,ship.heading]);
      if(i<2*TUNE.net.tickHz)trace.push([ship.x,ship.y,input.fire]);
    }
    return {shots,trace};
  }
  const run=fly(false);
  assert.deepEqual(run.trace,fly(true).trace,'committed pass tracked a dodge');
  assert.equal(run.shots.filter(([i])=>i<2*TUNE.net.tickHz).length,rounds);
  assert(run.trace.at(-1)[0]>200,'ship must cross the target line');
  const moving=newShip(900,2000,0,TUNE.ship.cruiseSpeed);
  const bot=newShip(1680,2000,Math.PI,TUNE.ship.maxSpeed),ai=new VeyrRun(kind,3);
  bot.arrival=TUNE.warp.remoteArrivalSeconds;
  const passes=[];
  for(let i=0;i<30*TUNE.net.tickHz;i++){
    const cmd=ai.step(bot,moving);
    if(cmd.fire && (!passes.length||i-passes.at(-1)>2*TUNE.net.tickHz))passes.push(i);
    assert(cmd.thrust>=0 && !(cmd.fire && (cmd.dash||bot.arrival||bot.dashTime>0)));
    stepShip(bot,cmd,1/TUNE.net.tickHz,TUNE);
    moving.x=(moving.x+moving.speed/TUNE.net.tickHz)%TUNE.world.width;
  }
  console.log(kind,'cruise passes',passes);
  assert(passes.length>=3,'failed to catch a cruising pilot');
  assert(run.shots.some(([i])=>i>3*TUNE.net.tickHz),'failed to return for a second pass');
}
let seed=213;
Math.random=()=>((seed=seed*16807%2147483647)/2147483647);
class Sock extends EventTarget {send(){} close(){this.dispatchEvent(new Event('close'));}}
const start=Date.now();
let elapsed=0;
Date.now=()=>start+elapsed;
const run=new SurvivalRun(),room=run.room,world=room.sim,sock=new Sock();
room.join(sock,'Scout');
const pilot=[...world.ships.values()][0],hz=TUNE.net.tickHz;
let peak=0,spawns=0;
const seen=new Set(),primeWaves=[];
for(let seq=1;seq<1210*hz&&!run.finished;seq++){
  elapsed=seq*1000/hz;
  pilot.hp=50;pilot.shield=100;
  sock.dispatchEvent(new MessageEvent('message',{data:encodeInput({seq,aim:NaN,turn:Math.sin(seq*.003),thrust:1,dash:false,fire:true,missile:false,mine:false,warp:seq%300===1})}));
  await Promise.resolve();
  for(const id of room.tutorialBots)if(!seen.has(id)){
    if(run.primes.has(id))primeWaves.push(run.wave);
    seen.add(id);spawns++;assert(world.ships.get(id).arrival>0);
  }
  peak=Math.max(peak,room.tutorialBots.length);
  assert(room.tutorialBots.length<=run.limit);
  assert(!pilot.warping);
}
console.log({ticks:run.ticks,wave:run.wave,score:run.score,rocks:run.rocks,kills:run.kills,peak,spawns});
assert.equal(run.ticks,1200*hz);assert(run.won&&run.finished);assert.equal(run.seconds,0);
assert(peak>=6&&spawns>10);assert.equal(new SurvivalRun().record,run.score);
assert.equal(scores.size,1);
assert.deepEqual(primeWaves,[5,10,15,20]);
assert.equal(typeof scores.get('steroids.survival.best.v1'),'string');
const worlds=new Set(Array.from({length:24},()=>new SurvivalRun().biome));
assert.deepEqual(worlds,new Set(['ocean','ember','ice']));
