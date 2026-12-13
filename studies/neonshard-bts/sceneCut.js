// Native dialogs sit above the document. Cover whichever layer is visible
// on each side of the cut and wait for the new scene's first paint.
const curtain=document.createElement('div')
curtain.setAttribute('aria-hidden','true')
curtain.style.cssText='position:fixed;inset:0;background:black;z-index:2147483647;pointer-events:auto'
const cover=()=> (document.querySelector('dialog[open]')||document.body).append(curtain)
const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
const block=e=>{e.preventDefault();e.stopImmediatePropagation()}

export async function sceneCut(swap){
  if(curtain.isConnected)return
  window.addEventListener('keydown',block,true)
  cover()
  try{
    await curtain.animate([{opacity:0},{opacity:1}],{duration:130,easing:'ease-in'}).finished
    swap()
    cover()
    await frame()
    await curtain.animate([{opacity:1},{opacity:0}],{delay:32,duration:180,easing:'ease-out',fill:'forwards'}).finished
  }finally{
    curtain.remove()
    for(const animation of curtain.getAnimations())animation.cancel()
    window.removeEventListener('keydown',block,true)
  }
}
