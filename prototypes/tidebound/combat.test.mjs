import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {fileURLToPath} from 'node:url'

const vite=await createServer({root:fileURLToPath(new URL('.',import.meta.url)),configFile:false,server:{middlewareMode:true,hmr:false}})
const {Combat,order,lines}=await vite.ssrLoadModule('/src/combat.ts')
await vite.close()
const start=()=>new Combat(()=>0.5)
const act=(b,kind,index)=>b.act({kind,index})
const assign=(b,...ids)=>ids.forEach(i=>act(b,'attack',i))

test('orders must be complete, revisable and limited by reach',()=>{
  const b=start()
  assign(b,2,1,2)
  assert.equal(b.ready,false)
  assert.equal(act(b,'engage').length,0)
  assign(b,0)
  assert.equal(b.ready,true)
  act(b,'hero',1);act(b,'home',1)
  assert.equal(lines(b.s.party).length,0)
  act(b,'clear')
  assert.ok(b.s.party.every(h=>!h.order))
})
test('tile reservations, dodge and chain-breaking guard',()=>{
  const b=start()
  act(b,'home',5);act(b,'home',5)
  assert.equal(b.s.party[1].order,null)
  act(b,'home',1);act(b,'attack',0)
  const frames=act(b,'engage')
  assert.equal(frames[0].lines.length,1)
  assert.equal(frames[3].lines.length,0)
  assert.deepEqual(b.s.party.map(h=>h.hp),[15,17,14])
  assert.equal(b.s.supply,11)
})
test('per-target damage, killing a contributor, no marks carried over',()=>{
  const b=start()
  b.s.foes[0].hp=1
  assign(b,2,1,0)
  const frames=act(b,'engage')
  assert.deepEqual(frames[2].hits.map(h=>h.amount),[7,8,8])
  assert.equal(frames[3].lines.length,0)
  assert.equal(frames[3].hits.length,2)
  assert.equal(lines(b.s.party).length,0)
  assert.equal(b.s.chains,1)
})
test('stacked strikes hit individually without a line',()=>{
  const b=start();assign(b,0,0,0)
  const frames=act(b,'engage')
  assert.deepEqual(frames[2].hits.map(h=>h.amount),[3,4,5])
  assert.equal(b.s.chains,0)
})
test('one defending enemy cancels the whole line, only its own impact gets blocked',()=>{
  const b=start()
  b.s.foes[1].order=order('guard',[1])
  assign(b,2,1,0)
  const frames=act(b,'engage')
  assert.deepEqual(frames[2].hits.map(h=>h.amount),[3,2,5])
})
test('full HP, temporary boosts, provisions and exhaustion',()=>{
  const b=start()
  act(b,'item',0);assert.equal(b.s.stock[0],2)
  act(b,'item',1);assert.equal(b.power(0),6)
  b.s.supply=1
  act(b,'item',2);assert.equal(b.s.supply,5)
  b.s.supply=1
  assign(b,2,1,0);act(b,'engage')
  assert.equal(b.phase,'lost');assert.equal(b.power(0),3)
  act(b,'reset');assert.equal(b.s.supply,12)
})
test('wave clear with one supply revives a fallen hero and preserves provisions',()=>{
  const b=start()
  b.s.party[0].hp=0;b.s.hero=1;b.s.supply=1
  b.s.foes[0].hp=1;b.s.foes[1].hp=0;b.s.foes[2].hp=0
  assign(b,0,0);act(b,'engage')
  assert.equal(b.phase,'loot')
  act(b,'buy',3);act(b,'gear',0)
  assert.equal(b.s.party[0].hp,1);assert.equal(b.s.stock[3],2)
  assert.equal(b.s.supply,1)
})
test('full campaign with two relics, shared boss health and replay',()=>{
  const b=start()
  for(let turn=0;turn<15 && b.phase==='play';turn++){
    if(b.s.wave===2 && b.s.turn===1){
      act(b,'hero',1);act(b,'item',0)
      act(b,'hero',0);act(b,'item',0)
    }
    assign(b,2,1,0)
    act(b,'engage')
    if(b.phase==='loot')act(b,'gear',0)
  }
  assert.equal(b.phase,'won')
  act(b,'reset');assert.equal(b.s.wave,0)
})
test('the boss shares HP, armor halves damage, and its hollow square misses',()=>{
  const b=start()
  b.s.wave=1;b.s.foes.forEach(f=>f.hp=0)
  act(b,'gear',0)
  assign(b,4,1,0)
  const hits=act(b,'engage')[2].hits
  assert.deepEqual(hits.map(h=>h.amount),[0,5,3])
  assert.equal(b.s.foes[0].hp,38)
  const attack=b.s.foes[0].order
  assert.equal(attack.zone.length,9)
  assert.equal(new Set(attack.tiles).size,5)
})
test('a revived hero needs a fresh order and cannot be revived twice',()=>{
  const b=start()
  b.s.party[1].hp=0
  assign(b,2,0)
  assert.equal(b.ready,true)
  act(b,'hero',1);act(b,'item',3)
  assert.equal(b.ready,false)
  assert.equal(b.s.party[1].hp,9)
  assert.equal(b.s.stock[3],0)
})
test('the last supply is spent on an unfinished round only',()=>{
  const b=start()
  b.s.supply=1
  b.s.foes.forEach(u=>u.hp=1)
  assign(b,2,1,0)
  const frames=act(b,'engage')
  assert.equal(frames.length,3)
  assert.equal(b.phase,'loot')
  assert.equal(b.s.supply,1)
})
