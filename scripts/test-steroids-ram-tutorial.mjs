import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {build} from 'esbuild';
const files={layout:'src/render/hudLayout',policy:'src/tutorial/policy',tips:'src/tutorial/tipState',death:'src/render/shipDestruction',effects:'src/render/combatEffects',room:'server/src/room',world:'sim/world',protocol:'sim/protocol'};
const contents=Object.entries(files).map(([name,file])=>`export * as ${name} from ${JSON.stringify(path.resolve('prototypes/steroids-alpha',file+'.ts'))};`).join('\n');
const out=await build({stdin:{contents,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false});
const S=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));
for(let l=0;l<5;l++)assert.deepEqual(S.policy.tutorialPolicy(l),{shop:l===2||l===4,minerals:l===2||l===4,fire:l===1||l===3||l===4,warp:l===4});
assert.equal(S.policy.missileOutcome(5,true,true),'hit');assert.equal(S.policy.missileOutcome(1,false,false),'outran');
assert.equal(S.policy.missileOutcome(9,false,true),'mined');assert.equal(S.policy.missileOutcome(9,false,false),'shot');
// Lesson 4 on the real room: a launcher's missile homes on the learner; a mine behind them destroys it;
// a missile that reaches them never kills (the lesson restarts the moment instead).
for(const mined of [true,false]){
 const room=new S.room.Room();room.setPlanet('tutorial');room.setManualBots(true);const w=room.sim;
 const me=w.addShipNear(50,2000,2000,0);Object.assign(me,{heading:0,travelHeading:0,arrival:0,speed:0,mineTier:1,mineCharges:2});
 const bot=room.addTutorialBot('target',1200,2000,'LAUNCHER');
 if(mined){w.stepShip(50,{seq:1,turn:0,aim:NaN,thrust:0,dash:false,fire:false,missile:false,mine:true,warp:false});for(let i=0;i<25;i++)w.step();}
 me.hp=1;me.shield=0;w.drain();
 const m=w.spawnTutorialMissile(bot,50);assert(m>0&&w.ordnance.get(m).target===50);
 let mine=false,hit=false;
 for(let i=0;i<60&&w.ordnance.has(m);i++){w.step();const ev=w.drain();mine||=ev.blasts.some(b=>b.kind==='mine');hit||=ev.hits.some(h=>h.id===50&&h.by===bot);}
 assert(!w.ordnance.has(m),'missile resolved');
 if(mined)assert(mine&&!hit,'a mine behind the learner stops the missile');
 else{assert(hit,'the missile reaches a learner who does nothing');assert.equal(me.hp,1,'tutorial hits never kill the learner');}
}
for(const x of [420,570,720])assert(S.policy.crossedTutorialGate({x:0,y:0},{x:800,y:0},{x,y:0},8000,8000));
assert(S.policy.crossedTutorialGate({x:7900,y:100},{x:200,y:100},{x:20,y:100},8000,8000));
assert(!S.policy.crossedTutorialGate({x:0,y:0},{x:800,y:0},{x:420,y:200},8000,8000));
// Crash: dark from the first frame, shrinks onto its shadow (landing scale) and slides on, slowing.
const look={deathBrightness:.35,deathDriftSeconds:.35};
assert.equal(S.death.shipDestructionPose(0,look).brightness,.35,'the rig darkens instantly');
for(const age of [0,200,400,600,799]){const a=S.death.shipDestructionPose(age,look),b=S.death.shipDestructionPose(age+1,look);assert(b.progress>=a.progress&&b.drift>a.drift&&b.brightness===a.brightness);assert(!a.finished);}
{const p=age=>S.death.shipDestructionPose(age,look).drift;assert(p(100)-p(0)>p(800)-p(700),'the slide slows down');assert(p(800)<look.deathDriftSeconds,'the slide is bounded by the decay');}
{const end=S.death.shipDestructionPose(800,look);assert.equal(end.progress,1);assert(end.finished);}
// Every crash rolls its own spin, tilt, blast times/spots and part blow-offs.
{const tune=JSON.parse(fs.readFileSync('prototypes/steroids-alpha/client.tune.json','utf8')).render;
 let seed=7;const rand=()=>(seed=(seed*16807)%2147483647)/2147483647;
 const a=S.death.rollDeathCrash(tune,rand,1),b=S.death.rollDeathCrash(tune,rand,1);
 for(const c of [a,b]){
  assert.equal(c.heading0,1);assert(Math.abs(c.spin)>=tune.deathSpinMin&&Math.abs(c.spin)<=tune.deathSpinMax,'spin in range');
  assert(Math.abs(c.pitch)<=tune.deathPitch&&Math.abs(c.bank)<=tune.deathBank&&Math.abs(c.bank)>=tune.deathBank/2,'tilt in range');
  assert.equal(c.blastAt.length,S.death.SHIP_SMALL_BLASTS.length);assert.equal(c.blastSpots.length,c.blastAt.length);
  for(let i=0;i<c.blastAt.length;i++){assert(c.blastAt[i]>=30&&c.blastAt[i]<S.death.SHIP_DESTRUCTION_MS,'blasts land inside the crash');if(i)assert(c.blastAt[i]>=c.blastAt[i-1]);}
  assert.deepEqual(c.blown,[]);
  assert(c.openPicks.length===tune.deathOpenParts||c.openPicks.length===tune.deathOpenParts+1,'two or three parts tear off at once');assert(!c.opened&&c.burstAt===undefined);
 }
 assert(a.spin!==b.spin&&a.blastAt.join()!==b.blastAt.join(),'two crashes differ');
 let blows=0;for(let i=0;i<200;i++)blows+=S.death.rollDeathCrash(tune,rand,0).blastSpots.filter(s=>s.blowOff).length;
 assert(Math.abs(blows/1000-tune.deathPartChance)<.06,'parts blow off at about deathPartChance');}
assert.equal(S.death.SHIP_SMALL_BLASTS.length,5);
// This is the actual local room input path, not only the lesson's hidden buttons.
class Sock{sent=[];accept(){}send(x){this.sent.push(x)}close(){}addEventListener(){}}
for(const planet of ['tutorial','alpha']){
 const room=new S.room.Room();room.setPlanet(planet);room.setManualBots(true);room.setLockstep(true);
 const sock=new Sock();room.join(sock,'TEST');room.stop();const p=[...room.players.values()][0];
 room.setTutorialRules({shop:false,fire:false,minerals:false,warp:false});
 room.handleBuffer(p,S.protocol.encodeBuy(3,0));assert.equal(room.buys.length,planet==='tutorial'?0:1);room.buys=[];
 p.last={...p.last,fire:true,missile:true,mine:true,warp:true};p.queue=[{...p.last}];p.owedWarp=true;
 room.setTutorialRules({shop:false,fire:false,minerals:false,warp:false});
 assert.equal(p.last.fire,planet!=='tutorial');assert.equal(p.queue[0].missile,planet!=='tutorial');
 assert.equal(p.last.warp,planet!=='tutorial');assert.equal(p.owedWarp,planet!=='tutorial');assert.equal(room.sim.quiet.has(p.id),planet==='tutorial');
 room.sim.spillMinerals(100,100,20,10);assert.equal(room.sim.pickups.size>0,planet!=='tutorial');
 room.setTutorialRules({shop:true,fire:true,minerals:true});room.sim.spillMinerals(100,100,20,10);assert(room.sim.pickups.size>0);
 room.handleBuffer(p,S.protocol.encodeBuy(3,0));assert.equal(room.buys.length,1,'buy message allowed after the upgrade lesson');
}
// A collision still bounces the pilot, but only a gun hit mines the authored practice rock.
{
 const room=new S.room.Room();
 room.setPlanet('tutorial');
 const w=room.sim;
 const pilot=w.addShipNear(1,1000,1000,0);
 Object.assign(pilot,{heading:0,travelHeading:0,arrival:0,speed:220});
 const rockId=w.setTutorialRock(1050,1000,5);
 w.step();
 assert(w.asteroids.has(rockId),'collision cannot mine the practice rock');
 assert.equal(w.pickups.size,0);
 Object.assign(pilot,{x:750,y:1000,kx:0,ky:0});
 w.drain();
 for(let tick=0;tick<18&&w.asteroids.has(rockId);tick++){
  w.stepShip(1,{seq:tick,turn:0,aim:0,thrust:-1,dash:false,fire:true,missile:false,mine:false,warp:false});
  w.step();
 }
 assert(!w.asteroids.has(rockId),'a real gun shot mines the practice rock');
 assert.deepEqual([...w.pickups.values()].map(p=>[p.kind,p.value,p.x,p.y]),[['mineral',5,1050,1000]]);
 assert.equal(w.asteroids.size,0,'practice rock has no stray fragments');
}
const model=new S.tips.TipState(),state={hp:50,hullMax:50,shieldCd:0,overheated:false,missileTier:0,mineTier:0};
assert.equal(model.update(state,0,false),null);
assert.equal(model.update({...state,overheated:true},10,false,false),null,'hidden hints are not consumed');
assert.equal(model.update({...state,overheated:true},20,false),'overheat');
assert.equal(model.update({...state,missileTier:1},100,false),'overheat','one active hint at a time');
assert.equal(model.update(state,6000,false),null);assert.equal(model.update({...state,missileTier:1},7000,false),null,'reading gap');
assert.equal(model.update({...state,missileTier:1},10000,false),'missile');
const restored=new S.tips.TipState([...model.seen]);assert.equal(restored.update({...state,overheated:true,missileTier:1},0,false),null,'seen hints stay quiet across runs');
const calls=[],g=new Proxy({},{get:(_,name)=>(...args)=>{calls.push({name,args});return g}});
S.effects.drawRamAttack(g,{x:0,y:0,scale:1},0,100,25,0);
// Check shape and attack state, independent of the graphics primitive used for the strips.
const triangles=()=>calls.filter(c=>c.name==='fillTriangle').map(c=>c.args);
const hot=()=>calls.some(c=>c.name==='fillStyle'&&c.args[0]===0xff5914);
const wake=()=>triangles().some(([x,y,,y2,tail])=>x<0&&tail<-100&&Math.abs(y-y2)<20);
assert(hot()&&wake(),'armed ram has a hot edge and long rear speed trails');
assert(triangles().every(([x,y,x2,y2,tail])=>x===x2&&tail<x&&Math.abs(y-y2)<20),'individual streaks taper aft, no forward arrow');
calls.length=0;
S.effects.drawRamAttack(g,{x:0,y:0,scale:1},0,100,25,200,.55,false);
assert(!hot()&&wake(),'after impact only the speed effect remains');
for(const [w,h] of [[844,390],[640,360],[568,320],[480,600]]){
 const controls=S.layout.flightControls(w,h,34,46,46),boxes=Object.values(controls);
 for(const b of boxes){assert(b.hw*2>=44&&b.hh*2>=44);assert(b.x-b.hw>=0&&b.x+b.hw<=w&&b.y-b.hh>=0&&b.y+b.hh<=h);}
 for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j];assert(Math.abs(a.x-b.x)>=a.hw+b.hw||Math.abs(a.y-b.y)>=a.hh+b.hh,'independent combat hit areas');}
}
console.log('PASS: five-lesson rules, lesson 4 missile outcomes (mined, hit without death), room-held weapon suppression, online isolation, staged mineral drops, swept multi-ring/wrapped crossing, orange bow cue and 800ms collapse');
