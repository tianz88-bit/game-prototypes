import test from 'node:test'
import assert from 'node:assert/strict'
import {readdirSync} from 'node:fs'
import {layerRig,follow,idleKey,concertKey} from './planes.js'
import * as T from 'three'
import {illuminate} from './relief.js'
test('depth coverage for alley, reactions and concert cels',()=>{
 const keys=new Set()
 ;[7,1,1,0,0,7,7,0,7].forEach((hero,i)=>{
  for(let j=0;j<8;j++)keys.add(idleKey(i,j,hero))
  for(let j=0;j<3;j++){
   keys.add('a'+i+j)
   keys.add(concertKey(i,j?'X'+j:'X'))
  }
 })
 assert.equal(keys.size,119)
 assert.deepEqual(keys,new Set(readdirSync(new URL('./art/depth/',import.meta.url)).map(f=>f.split('.')[0])))
})
test('lighting and reprojection retain continuous texture gradients',()=>{
 const m=new T.MeshBasicMaterial()
 illuminate(m,0)
 layerRig(m,1,2)
 const s={...T.ShaderLib.basic,uniforms:{}}
 m.onBeforeCompile(s)
 assert.match(s.fragmentShader,/artUV=reproject/)
 assert.match(s.fragmentShader,/textureGrad\(map,artUV/)
 assert.doesNotMatch(s.fragmentShader,/else discard;/)
})
test('secondary motion freezes and resets on seek',()=>{
 const state={}
 assert.equal(follow(state,1,0,53),0)
 const lag=follow(state,1.1,1,53)
 assert.ok(lag>0&&lag<1)
 assert.equal(follow(state,1.1,0,53),lag)
 assert.equal(follow(state,0,0,53),0)
})
