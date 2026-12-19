import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {readFileSync} from 'node:fs'
import {relief} from './relief.js'
import {stageDepth} from './atmosphere.js'
import {navigate} from './controls.js'

test('all nine actors have two transparent action cels and both rewards',()=>{
  for(let i=0;i<9;i++)for(let j=0;j<2;j++){
    for(const path of ['acting/'+i+'-'+j,'memories/'+(i+9*j)]){
      const buf=readFileSync(new URL('./art/'+path+'.webp',import.meta.url))
      assert.equal(buf.toString('ascii',8,12),'WEBP')
      if(path.startsWith('acting'))assert.ok(buf.includes(Buffer.from('ALPH')))
    }
  }
})
test('facial centre stays still and relief preserves UV registration',()=>{
 const g=new T.PlaneGeometry(1,2,32,48).translate(0,1,0)
 const uv=g.attributes.uv.array.slice()
 relief(g,1,2,0,.18,.31,1)
 assert.deepEqual(uv,g.attributes.uv.array)
 const flow=g.attributes.layerFlow
 for(let i=0;i<flow.count;i++){
   if(Math.abs(g.attributes.position.getX(i))<.1&&g.attributes.position.getY(i)>1.7){
     assert.equal(flow.getX(i),0)
     assert.equal(flow.getY(i),0)
   }
 }
 assert.ok(g.attributes.position.getZ(16)>g.attributes.position.getZ(0))
})
test('each concert mark has foreground and background lights stationary on soft motion',()=>{
 for(let id=0;id<9;id++){
   const group=new T.Group(),update=stageDepth(group,null,0xffffff,id)
   update(0,0,true)
   const points=group.children.map(o=>o.position.clone())
   assert.ok(points.some(p=>p.z>0)&&points.some(p=>p.z<0))
   update(13,0,true)
   group.children.forEach((o,i)=>assert.deepEqual(o.position,points[i]))
 }
})
test('cast shortcut finds a clear alternative to an obstructed visit point',()=>{
 let visit
 globalThis.matchMedia=()=>({matches:true})
 globalThis.window={addEventListener(k,f){if(k==='visit-cast')visit=f}}
 globalThis.document={getElementById(){},querySelector(){},addEventListener(){},body:{dataset:{}}}
 const camera=new T.PerspectiveCamera()
 camera.position.set(0,1.49,10)
 navigate(camera,[[0,.87,.5,.5]],[{position:new T.Vector3(-1.48,0,0)}])
 visit({detail:0})
 assert.ok(Math.abs(camera.position.z-.87)>.54)
 assert.ok(camera.getWorldDirection(new T.Vector3()).x<-.8)
})
