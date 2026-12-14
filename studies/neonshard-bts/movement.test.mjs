import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {district} from './district.js'
import {navigate} from './controls.js'

function alley(reduced=false){
  globalThis.matchMedia=()=>({matches:reduced})
  const people=Array.from({length:9},()=>{
    const actor=new T.Group()
    actor.position.set(-3,0,-10)
    actor.add(new T.Mesh())
    actor.userData.shadow=new T.Group()
    return actor
  })
  people[7].position.set(1.46,0,6.32)
  const camera=new T.PerspectiveCamera()
  camera.position.set(1.28,1.49,6.4)
  const player=camera.position.clone()
  const scene=new T.Scene()
  const tick=district({scene,people,player,windows:null,soft:null})
  return {people,camera,player,tick,trail:scene.getObjectByName('Cid wheel sparks')}
}

test('music suspends skating and sparks, then resumes from the same wheel position',()=>{
  const {people,player,tick,trail}=alley()
  const cid=people[7]
  player.x=0
  for(let i=1;i<=30;i++)tick(i/60,1/60)
  assert.ok(trail.visible)
  const z=cid.position.z
  for(let i=1;i<=131*30;i++)tick(.5+i/30,1/30,true)
  assert.equal(cid.position.z,z)
  assert.equal(cid.userData.shadow.position.z,z)
  assert.equal(trail.visible,false)
  tick(131.52,1/60)
  assert.ok(Math.abs(cid.position.z-(6.32+.94*Math.sin(.69*31/60)))<1e-9)
  assert.equal(trail.visible,false)
})

test('wheel sparks fade when blocked and stay off for reduced motion',()=>{
  for(const reduced of [false,true]){
    const {people,player,tick,trail}=alley(reduced)
    player.x=0
    for(let i=1;i<=60;i++){
      people[7].userData.sector=i%8
      tick(i/60,1/60)
    }
    assert.equal(trail.visible,!reduced)
    const geo=trail.children[0].geometry
    assert.ok(geo.attributes.position.array.every(Number.isFinite))
    player.copy(people[7].position)
    for(let i=1;i<=30;i++)tick(1+i/60,1/60)
    assert.equal(trail.visible,false)
  }
})

test('Cid respects the return position while the camera approaches Signal Clash',()=>{
  const {people,camera,player,tick}=alley()
  player.set(0,1.49,10)
  for(let i=0;i<505;i++)tick(i/69,1/69)
  player.copy(camera.position)
  const cid=people[7].position
  const clearance=()=>Math.hypot(player.x-cid.x,player.z-cid.z)
  assert.ok(clearance()>.98)
  const end=new T.Vector3(1.898,1.42,7.06)
  for(let i=1;i<=36;i++){
    camera.position.lerpVectors(player,end,1-(1-i*1.65/60)**3)
    tick(505/69+i/60,1/60)
    assert.ok(clearance()>=.98)
  }
  camera.position.copy(player)
  const z=cid.z
  player.x=0
  tick(8,1/60)
  assert.ok(cid.z>z,'Cid resumes skating once the player leaves')
})

test('overlap allows retreat but cannot be used to walk through Cid or a wall',()=>{
  const {camera,people}=alley()
  globalThis.window={addEventListener(){}}
  globalThis.document={getElementById(){},querySelector(){},addEventListener(){},
    body:{dataset:{},classList:{add(){}}}}
  const step=navigate(camera,[[0,6.4,.2,1]],people)
  const press=code=>window.onkeydown({code,preventDefault(){}})
  press('KeyD')
  step(1/60)
  assert.equal(camera.position.x,1.28)
  window.onkeyup({code:'KeyD'})
  press('KeyA')
  for(let i=0;i<60;i++)step(1/60)
  assert.ok(camera.position.x>=.39 && camera.position.x<.58)
  window.onkeyup({code:'KeyA'})
  press('KeyD')
  for(let i=0;i<60;i++)step(1/60)
  assert.ok(Math.hypot(camera.position.x-1.46,camera.position.z-6.32)>=.88)
})
