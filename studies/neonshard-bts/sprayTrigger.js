// Capture a single firing finger. The movement stick owns its own pointer.
// Navigation also reads the firing finger's drag to steer the camera.
export function sprayTrigger(button,shoot){
 let owner=null
 function stop(){
   const id=owner
   owner=null
   button.classList.remove('held')
   if(id!==null&&button.hasPointerCapture(id))button.releasePointerCapture(id)
 }
 button.addEventListener('pointerdown',e=>{
   if(owner!==null||e.button!==0)return
   owner=e.pointerId
   button.setPointerCapture(owner)
   button.classList.add('held')
   shoot()
 })
 for(const name of ['pointerup','pointercancel','lostpointercapture']){
   button.addEventListener(name,e=>{if(e.pointerId===owner)stop()})
 }
 // Keyboard / assistive activation only. Pointer taps fired on press.
 button.addEventListener('click',e=>{if(e.detail===0)shoot()})
 return {stop,tick(){if(owner!==null)shoot()}}
}
