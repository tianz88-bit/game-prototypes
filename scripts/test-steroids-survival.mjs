// Accelerated full run in the real in-memory room. Top up only the test pilot
// so even a poor steering policy can exercise all 20 stages.
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const result=await build({stdin:{contents:`
  export { flagship } from './prototypes/steroids-alpha/src/render/flagships';
  export { StrikeWing } from './prototypes/steroids-alpha/sim/strikeWing';
  export { CARRIER,HIVE,GUNS,TURRET_MOUNTS_BY_CHASSIS } from './prototypes/steroids-alpha/sim/chassis';
  export { VeyrRun } from './prototypes/steroids-alpha/src/tutorial/veyrRuns';
  export { newShip, stepShip, muzzleShot,maxShield,hullCapacity } from './prototypes/steroids-alpha/sim/ship';
  export { SurvivalRun } from './prototypes/steroids-alpha/src/tutorial/survival';
  export { Room } from './prototypes/steroids-alpha/server/src/room';
  export { readWings } from './prototypes/steroids-alpha/sim/wingFrame';
  export { MSG, encodeInput } from './prototypes/steroids-alpha/sim/protocol';
  export { TUNE } from './prototypes/steroids-alpha/sim/tune';`,resolveDir:process.cwd()},
  bundle:true,format:'cjs',platform:'node',write:false});
const scores=new Map();
globalThis.localStorage={getItem:k=>scores.get(k),setItem:(k,v)=>scores.set(k,v)};
const m={exports:{}};
new Function('module','exports','require',result.outputFiles[0].text)(m,m.exports,createRequire(import.meta.url));
const {SurvivalRun,encodeInput,TUNE}=m.exports;
  // Live room fan-out: nearby pilots see both wings and lose them on departure.
  {
    const S=m.exports,tune=TUNE;
    class Sock extends EventTarget { sent = []; send(v){this.sent.push(v);} close(){this.dispatchEvent(new Event('close'));} }
    const room=new S.Room(7),sock=new Sock(),other=new Sock();
    room.setBots(false);room.join(sock,'Carrier');room.stop();
    const p=[...room.players.values()][0];
    room.sim.asteroids.clear();
    Object.assign(p.ship,{arrival:0,lockdown:0,x:1000,y:1000,heading:0,travelHeading:0,speed:tune.ship.cruiseSpeed});
    p.started=true;
    const t={room,p,sock},tick=t=>t.room.step();
    t.room.join(other,'Observer');t.room.stop();
    const viewer=[...t.room.players.values()][1];
    Object.assign(viewer.ship,{x:1100,y:1300,arrival:0});
    Object.assign(t.p.ship,{chassis:S.CARRIER,turrets:4,hp:50,shield:0});
    const latest=socket=>socket.sent.filter(f=>f instanceof ArrayBuffer&&new Uint8Array(f)[0]===S.MSG.WINGS).at(-1);
    for(let i=0;i<2*tune.net.tickHz;i++)tick(t);
    for(const socket of [t.sock,other]){
      const frame=latest(socket);assert(frame);
      const craft=S.readWings(frame,new Map()).get(t.p.id).fighters;
      assert.equal(craft.filter(f=>f.phase!=='deck').length,8);
      assert(craft[4].support&&craft[4].fuel<1);
      assert(Math.abs(craft[0].x-t.room.sim.wings.get(t.p.id).fighters[0].x)<.04);
    }
    Object.assign(viewer.ship,{x:3200,y:3100});
    tick(t);assert.equal(S.readWings(latest(other),new Map()).size,0);
    assert(latest(t.sock).byteLength>1);
    t.room.stop();
  }
// Verify that launch stations and weapon mounts match the multipart artwork.
{
  const {flagship,StrikeWing,CARRIER,HIVE,GUNS,TURRET_MOUNTS_BY_CHASSIS,newShip}=m.exports;
  const deck=flagship('carrier').modules;
  const bridge=deck.find(m=>m.id==='cockpit'),lane=deck.find(m=>m.id==='runway');
  assert(bridge.x>0&&lane.x<0);
  assert.deepEqual(GUNS[CARRIER].map(g=>g.side),[0]);
  const cannon=deck.find(m=>m.asset==='gun');
  assert.equal(cannon.parent,'armour');assert(cannon.y<lane.y);
  assert(Math.abs(cannon.x*.18-GUNS[CARRIER][0].right)<.01);
  assert(Math.abs((108-cannon.y)*.18-GUNS[CARRIER][0].forward)<.01);
  assert.equal(deck.filter(m=>m.asset==='gun').length,1);
  assert.deepEqual(deck.filter(m=>m.asset==='booster-core').map(m=>m.x),[0]);
  const mounts=TURRET_MOUNTS_BY_CHASSIS[CARRIER];
  assert.equal(mounts.length,0);
  assert(!deck.some(m=>m.asset==='turret-head'));
  for(const id of ['dartlet','medic']){
    const parts=flagship(id).modules;
    assert(parts.length>=8&&parts.filter(m=>m.asset==='wing').length===2);
  }
  assert.equal(flagship('sting').modules.filter(m=>m.asset==='booster-core').length,1);
  for(const chassis of [CARRIER,HIVE]){
    const host=Object.assign(newShip(1000,1000,0,0),{chassis,heading:0});
    const wing=new StrikeWing(chassis===HIVE?2:4);
    for(const fighter of wing.fighters)fighter.timer=0;
    wing.step(host,new Map(),TUNE,0,()=>false,()=>assert.fail());
    for(const f of wing.fighters){
      if(chassis===CARRIER&&f.index>0){assert.equal(f.phase,'deck');continue;}
      assert.equal(f.phase,'launch');
      if(chassis===CARRIER)assert(Math.abs(f.y-host.y-lane.x*.18)<1);
      else assert(f.x<host.x&&f.side*f.heading>0);
    }
  }
}
// Carrier lock uses the full 40 degree arc. No lock means a straight shot.
{
  const {StrikeWing,CARRIER,newShip,muzzleShot,maxShield,hullCapacity}=m.exports;
  const host=Object.assign(newShip(1000,1000,0,0),{chassis:CARRIER,hp:92,shield:0});
  const target=deg=>({x:1000+420*Math.cos(deg*Math.PI/180),y:1000+420*Math.sin(deg*Math.PI/180),ship:true,id:9});
  for(const sign of [-1,1]){
    const hit=muzzleShot(host,TUNE,[target(sign*19.9)]);
    assert.equal(hit.focus,9);assert(hit.vy*sign>0);
    const miss=muzzleShot(host,TUNE,[target(sign*20.1)]);
    assert.equal(miss.focus,undefined);assert.equal(miss.vy,0);
  }
  const wing=new StrikeWing(),dt=1/TUNE.net.tickHz;
  const ships=new Map([[1,host]]);
  const step=()=>wing.step(host,ships,TUNE,dt,()=>false,()=>assert.fail());
  for(let i=0;i<3*TUNE.net.tickHz;i++)step();
  assert.equal(wing.fighters.filter(f=>f.repairing).length,4);
  assert(host.hp>92&&host.shield>0);
  for(const craft of [wing.fighters[0],wing.fighters[4]]){
    craft.hit(7);assert.equal(craft.shield,3);assert.equal(craft.hp,18);
    craft.hit(8);assert.equal(craft.hp,13);assert.equal(craft.shield,0);
    craft.hit(14);assert.equal(craft.phase,'deck');assert.equal(craft.timer,5);
  }
  for(const craft of [wing.fighters[1],wing.fighters[5]]){
    craft.fuel=dt/32;craft.x=host.x+330;step();assert.equal(craft.phase,'return');
    for(let i=0;i<2*TUNE.net.tickHz&&craft.phase!=='deck';i++)step();
    assert.equal(craft.phase,'deck');assert.equal(craft.timer,2.5);
  }
  for(let i=0;i<22*TUNE.net.tickHz;i++)step();
  assert(host.hp<=hullCapacity(host,TUNE)&&host.shield<=maxShield(host,TUNE));
}
// Exercise real physics and gun cooldowns across the horizontal seam.
for(const [kind,rounds] of Object.entries({Dart:3,Fan:3,Hook:4,Prime:6,Lance:2,Sickle:4})){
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
let peak=0,spawns=0,stingLaunched=false,stingFired=false;
const seen=new Set(),primeWaves=[];
for(let seq=1;seq<1210*hz&&!run.finished;seq++){
  elapsed=seq*1000/hz;
  pilot.hp=50;pilot.shield=100;
  sock.dispatchEvent(new MessageEvent('message',{data:encodeInput({seq,aim:NaN,turn:Math.sin(seq*.003),thrust:1,dash:false,fire:true,missile:false,mine:false,warp:seq%300===1})}));
  await [...room.players.values()][0].reading;
  for(const id of room.tutorialBots)if(!seen.has(id)){
    if(run.primes.has(id)){
      primeWaves.push(run.wave);
      assert.equal(world.ships.get(id).chassis===7,run.wave%10===0);
    }
    seen.add(id);spawns++;assert(world.ships.get(id).arrival>0);
  }
  for(const [id,wing] of world.wings){
    if(world.ships.get(id)?.chassis!==7)continue;
    assert.equal(wing.fighters.length,2);
    for(const escort of wing.fighters){
      if(escort.phase==='launch')stingLaunched=true;
      if(escort.shots>0)stingFired=true;
      if(escort.phase==='attack')assert.equal(world.ships.get(escort.target),pilot,'Stings must not attack their own faction');
    }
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
assert(stingLaunched&&stingFired,'Hive escorts launch and fire during survival');
assert.equal(typeof scores.get('steroids.survival.best.v1'),'string');
const worlds=new Set(Array.from({length:24},()=>new SurvivalRun().biome));
assert.deepEqual(worlds,new Set(['ocean','ember','ice']));
