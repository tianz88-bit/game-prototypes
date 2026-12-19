import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {impacts,runoff} from './splash.js'
import {crown,dressed,viewScale,streetHero} from './angles.js'

test('front cel occupancy matches directional height, including seated Myuse',()=>{
 assert.deepEqual(crown,[1.62,1.68,1.75,1.58,1.65,1.70,1.72,1.64,1.62])
 const occupied=[.992,.991,.992,.986,.917,.992,.989,.992,.993]
 for(let i=0;i<9;i++)for(let j=0;j<8;j++){
   const size=dressed[i]*viewScale(i,j)*(streetHero[i]===j?occupied[i]:1)
   assert.ok(Math.abs(size-dressed[i])<.002)
 }
})
test('burst precedes puddle, parry displaces it, holster clears the pool',()=>{
 const scene=new T.Scene(),camera=new T.Camera(),fx=impacts(scene)
 const visible=()=>scene.children.filter(m=>m.visible)
 fx.hit(new T.Vector3(0,1,2),1,camera,false)
 fx.update(.06)
 assert.equal(visible().length,1)
 assert.ok(visible()[0].position.y>.8)
 fx.update(.48)
 assert.equal(visible().length,1)
 assert.ok(visible()[0].position.x>.5)
 fx.hit(new T.Vector3(0,1,2),4,camera,true)
 fx.update(.1)
 assert.equal(visible().length,2)
 fx.update(10)
 assert.equal(visible().length,0)
})
test('droplets use the hit material only and retain its original shader',()=>{
 const m=new T.MeshBasicMaterial()
 m.onBeforeCompile=s=>{s.uniforms.base=true}
 const wet=runoff(m),shader={fragmentShader:'#include <opaque_fragment>',uniforms:{}}
 m.onBeforeCompile(shader)
 assert.equal(shader.uniforms.base,true)
 assert.equal(shader.uniforms.wet.value,wet)
 assert.ok(shader.fragmentShader.includes('vMapUv'))
})
