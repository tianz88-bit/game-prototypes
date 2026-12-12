import {MathUtils} from 'three'

export function navigate(camera, walls, people) {
  const keys = new Set(), stick = document.querySelector('#stick')
  let yaw=0, pitch=-.078, walk=0, turn=0, stride=0, speed=0, look, pad, x0,y0
  const start=()=>document.body.classList.add('play')
  window.onkeydown=e=>{
    if (/^(Key[WASDQE]|Arrow(Left|Right|Up|Down))$/.test(e.code)) {
      keys.add(e.code); start(); e.preventDefault()
    }
  }
  window.onkeyup=e=>keys.delete(e.code)
  const clear=()=>{walk=turn=speed=0;pad=look=null;keys.clear();stick.querySelector('i').style.transform=''}
  window.onblur=clear
  document.addEventListener('visibilitychange',clear)
  function move(e){
    if(e.pointerId===pad){
      const r=stick.getBoundingClientRect(), dx=(e.clientX-r.x)/r.width-.5, dy=(e.clientY-r.y)/r.height-.5
      const scale=Math.max(.34,Math.hypot(dx,dy))
      const axis=v=>Math.sign(v)*Math.max(0,Math.abs(v/scale)-.14)/.86
      turn=-axis(dx); walk=-axis(dy)
      stick.querySelector('i').style.transform='translate('+(-turn*82)+'%,'+(-walk*82)+'%)'
    } else if(e.pointerId===look){
      yaw-=(e.clientX-x0)*3.1/Math.max(innerWidth,500)
      pitch=MathUtils.clamp(pitch-(e.clientY-y0)*2/innerHeight,-1.12,1.3)
      x0=e.clientX;y0=e.clientY
    }
  }
  window.onpointerdown=e=>{
    start()
    const r=stick.getBoundingClientRect()
    if(r.width && e.clientX<r.right+30 && e.clientY>r.top-30 && pad==null) pad=e.pointerId
    else if(look==null){look=e.pointerId;x0=e.clientX;y0=e.clientY}
    e.target.setPointerCapture(e.pointerId);move(e)
  }
  window.onpointermove=move
  window.onpointercancel=window.onpointerup=e=>{
    if(e.pointerId===look)look=null
    if(e.pointerId===pad){pad=null;turn=walk=0;stick.querySelector('i').style.transform=''}
  }
  function pass(x,z){
    return Math.abs(x)<3.73 && Math.abs(z)<13.45 &&
      !walls.some(([a,b,w,d])=>Math.abs(a-x)<w/2+.29 && Math.abs(b-z)<d/2+.29) &&
      !people.some(p=>Math.hypot(p.position.x-x,p.position.z-z)<.88)
  }
  const held=(k,a)=>Number(keys.has('Key'+k)||keys.has('Arrow'+a))
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  return dt=>{
    const p=camera.position
    const slide=Number(keys.has("KeyE"))-Number(keys.has("KeyQ"))-(look!=null?turn:0)
    yaw+=MathUtils.clamp((look==null?turn:0)+held('A','Left')-held('D','Right'),-1,1)*2.05*dt
    speed=MathUtils.damp(speed,MathUtils.clamp(walk+held('W','Up')-held('S','Down'),-1,1)*3.1,17,dt)
    const scale=dt/Math.max(1,Math.hypot(speed/3.1,slide))
    const dx=(-Math.sin(yaw)*speed+Math.cos(yaw)*slide*3.1)*scale
    const dz=(-Math.cos(yaw)*speed-Math.sin(yaw)*slide*3.1)*scale
    if(pass(p.x+dx,p.z))p.x+=dx
    if(pass(p.x,p.z+dz))p.z+=dz
    stride+=Math.abs(speed)*dt
    p.y=1.49+(reduced?0:Math.sin(stride*5)*.007*speed)
    camera.rotation.set(pitch,yaw,0,'YXZ')
  }
}
