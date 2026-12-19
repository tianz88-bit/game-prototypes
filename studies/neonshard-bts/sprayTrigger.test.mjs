import test from 'node:test'
import assert from 'node:assert/strict'
import {sprayTrigger} from './sprayTrigger.js'
import {tank} from './squirt.js'

function setup(){
 const button=new EventTarget(),mag=tank()
 let id=null,t=0
 button.classList={add(){},remove(){}}
 button.setPointerCapture=p=>{id=p}
 button.hasPointerCapture=p=>id===p
 button.releasePointerCapture=()=>{id=null}
 const trigger=sprayTrigger(button,()=>{if(!mag.fire(t)&&!mag.rounds)mag.fill(t)})
 const send=(name,pointerId=2,detail=1)=>button.dispatchEvent(Object.assign(new Event(name),{pointerId,button:0,detail}))
 return {send,mag,trigger,tick(time){t=time;mag.progress(t);trigger.tick()}}
}
test('spray finger can fire while another finger moves and releases',()=>{
 const {send,mag,tick}=setup()
 send('pointerdown')
 send('pointerup',1)
 tick(.1);assert.equal(mag.rounds,7)
 tick(.4);assert.equal(mag.rounds,6)
 send('pointerup');tick(1);send('click');assert.equal(mag.rounds,6)
})
test('hold through refill, cancel or lose capture without stuck firing',()=>{
 for(const reason of ['pointercancel','lostpointercapture','suspend']){
   const {send,mag,tick,trigger}=setup()
   send('pointerdown')
   for(let i=1;i<=8;i++)tick(i*.4)
   assert.ok(mag.filling)
   tick(4.6);assert.equal(mag.rounds,7)
   if(reason==='suspend')trigger.stop();else send(reason)
   tick(5.2);assert.equal(mag.rounds,7)
 }
})
