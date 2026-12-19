import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {streetHero,slice,sector,nextViews} from './angles.js'

test('all 72 street views have an art source and both adjacent slots are ready to request',()=>{
  for(const [i,base] of streetHero.entries()){
    for(let j=0;j<8;j++){
      const file=j===base?i:'hd/'+i+'-'+j
      assert.ok(existsSync(new URL('./art/'+file+'.webp',import.meta.url)),file)
      const near=nextViews(j,base)
      assert.equal(near.includes(base),false)
      for(const k of [j,(j+7)%8,(j+1)%8])assert.ok(k===base||near.includes(k))
      if(base!==j)assert.equal(near[0],j)
    }
  }
})
test('sweep both ways around a full turn with stable sector boundaries',()=>{
 for(const sign of [-1,1]){
   let last=-1
   for(let i=0;i<=16;i++){
     last=sector(sign*i*slice,last)
     assert.equal(last,(16+sign*i)%8)
     assert.equal(sector(sign*(i+.52)*slice,last),last)
     assert.equal(sector(sign*(i+.61)*slice,last),(24+sign*(i+1))%8)
   }
 }
})
