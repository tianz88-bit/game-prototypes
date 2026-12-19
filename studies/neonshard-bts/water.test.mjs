import test from 'node:test'
import assert from 'node:assert/strict'
import {tank,capacity,responses,defense} from './squirt.js'
import {readFileSync} from 'node:fs'
test('tank cooldown, last shot and interruptible refill',()=>{
 const t=tank()
 assert.equal(t.fill(0),false)
 for(let i=0;i<capacity;i++){
   assert.ok(t.fire(i))
   assert.equal(t.fire(i+.05),false)
 }
 assert.equal(t.fire(9),false)
 assert.ok(t.fill(9))
 assert.ok(t.progress(9.5)<.5)
 assert.equal(t.fire(10),false)
 t.cancel()
 assert.equal(t.rounds,0)
 t.fill(11)
 assert.equal(t.progress(12.3),1)
 assert.ok(t.fire(12.3))
})
test('nine separate transparent water reactions, bilingual retorts and two defences',()=>{
 assert.equal(responses.length,9)
 for(let i=0;i<9;i++){
   assert.ok(readFileSync(new URL('./art/acting/'+i+'-2.webp',import.meta.url)).includes(Buffer.from('ALPH')))
   assert.ok(responses[i].every(([jp,en])=>jp&&en))
   assert.equal(defense(i),i===1?'PARRY':i===4?'NULL FIELD':'SPLASH')
 }
})