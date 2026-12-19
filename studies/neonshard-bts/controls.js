import {MathUtils} from 'three'

function axes(x,y){
  const radius=Math.hypot(x,y)
  if(radius<=.14)return [0,0]
  const gain=(Math.min(radius,1)-.14)/(.86*radius)
  return [x*gain,y*gain]
}

export function navigate(camera, walls, people) {
  const keys=new Set()
  const sticks=['stick','look'].map(id=>({
    el:document.getElementById(id),thumb:document.querySelector('#'+id+' i'),
    pointer:null,x:0,y:0
  }))
  const [move,look]=sticks
  let lateral=0,yaw=0,pitch=-.078,stride=0,speed=0,drag=null,x0,y0
  const start=()=>document.body.classList.add('play')
  window.onkeydown=e=>{
    if(document.body.dataset.mode)return
    if (/^(ShiftLeft|ShiftRight|Key[WASDQE]|Arrow(Left|Right|Up|Down))$/.test(e.code)) {
      keys.add(e.code); start(); e.preventDefault()
    }
  }
  window.onkeyup=e=>keys.delete(e.code)
  function reset(s){
    s.pointer=null;s.x=s.y=0;s.thumb.style.transform=''
  }
  function clear(){
    keys.clear();sticks.forEach(reset);drag=null;speed=lateral=0
  }
  window.onblur=clear
  window.addEventListener('suspend-walk',clear)
  document.addEventListener('visibilitychange',clear)
  function update(e){
    const s=sticks.find(s=>s.pointer===e.pointerId)
    if(s){
      const r=s.el.getBoundingClientRect()
      if(!r.width)return reset(s)
      const x=(e.clientX-r.left-r.width/2)/(.32*r.width)
      const y=(e.clientY-r.top-r.height/2)/(.32*r.height)
      ;[s.x,s.y]=axes(x,y)
      s.thumb.style.transform='translate('+s.x*82+'%,'+s.y*82+'%)'
    }else if(e.pointerId===drag){
      yaw-=(e.clientX-x0)*3.1/Math.max(innerWidth,500)
      pitch=MathUtils.clamp(pitch-(e.clientY-y0)*2/innerHeight,-1.12,1.3)
      x0=e.clientX;y0=e.clientY
    }
  }
  window.onpointerdown=e=>{
    const spraying=e.target.closest('#spray')
    if(document.body.dataset.mode||(!spraying&&e.target.closest("button,dialog,nav")))return
    start()
    const s=!spraying&&sticks.find(({el})=>{
      const r=el.getBoundingClientRect()
      return r.width && Math.hypot(e.clientX-r.x-r.width/2,e.clientY-r.y-r.height/2)<r.width/2+22
    })
    if(s && s.pointer==null)s.pointer=e.pointerId
    else if(!s && drag==null){drag=e.pointerId;x0=e.clientX;y0=e.clientY}
    else return
    e.target.setPointerCapture(e.pointerId);update(e)
  }
  window.onpointermove=update
  window.onpointercancel=window.onpointerup=window.onlostpointercapture=e=>{
    if(e.pointerId===drag)drag=null
    for(const s of sticks)if(s.pointer===e.pointerId)reset(s)
  }
  function pass(x,z){
    return Math.abs(x)<3.73 && Math.abs(z)<13.45 &&
      !walls.some(([a,b,w,d])=>Math.abs(a-x)<w/2+.29 && Math.abs(b-z)<d/2+.29) &&
      !people.some(({position:q})=>{
        const distance=Math.hypot(q.x-x,q.z-z)
        // Inside a moving character's radius, only allow steps outwards.
        return distance<.88 && distance<=Math.hypot(q.x-camera.position.x,q.z-camera.position.z)
      })
  }
  window.addEventListener('visit-cast',({detail:i})=>{
    const q=people[i]?.position
    if(!q)return
    for(const dz of [.87,0,-.87,1.2,-1.2]){
      const x=q.x*.04,z=q.z+dz
      if(!pass(x,z))continue
      camera.position.set(x,1.49,z)
      speed=lateral=0
      yaw=Math.atan2(x-q.x,z-q.z)
      pitch=Math.atan2((i===0?.84:i===4?1.26:1.02)-1.49,Math.hypot(x-q.x,dz))
      camera.rotation.set(pitch,yaw,0,'YXZ')
      break
    }
  })
  const held=(k,a)=>Number(keys.has('Key'+k)||keys.has(a))
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  let gamepads=()=>navigator.getGamepads?.()??[]
  return dt=>{
    const p=camera.position,x0=p.x,z0=p.z
    let pad
    try {
      pad=Array.from(gamepads()).find(g=>g?.mapping==='standard' && g.axes.length>=4)
    }catch{ gamepads=()=>[] } // Embedding pages can block gamepad access.
    const [mx,my]=pad?axes(pad.axes[0],pad.axes[1]):[0,0]
    const [rx,ry]=pad?axes(pad.axes[2],pad.axes[3]):[0,0]
    if(pad && (mx||my||rx||ry))start()
    const target=MathUtils.clamp(move.x+mx+held('D','KeyE')-held('A','KeyQ'),-1,1)
    const walk=MathUtils.clamp(-move.y-my+held('W','ArrowUp')-held('S','ArrowDown'),-1,1)
    const turn=look.x+rx+Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft'))
    yaw-=MathUtils.clamp(turn,-1,1)*2.35*dt
    pitch=MathUtils.clamp(pitch-MathUtils.clamp(look.y+ry,-1,1)*1.65*dt,-1.12,1.3)
    const pace=(keys.has("ShiftLeft")||keys.has("ShiftRight")||pad?.buttons[0]?.pressed)?4.9:3.1
    speed=MathUtils.damp(speed,walk*pace,18,dt)
    lateral=MathUtils.damp(lateral,target*pace,18,dt)
    const scale=dt/Math.max(1,Math.hypot(speed/pace,lateral/pace))
    const dx=(-Math.sin(yaw)*speed+Math.cos(yaw)*lateral)*scale
    const dz=(-Math.cos(yaw)*speed-Math.sin(yaw)*lateral)*scale
    if(pass(p.x+dx,p.z))p.x+=dx
    if(pass(p.x,p.z+dz))p.z+=dz
    const travel=Math.hypot(p.x-x0,p.z-z0)
    stride+=travel
    p.y=1.49+(reduced?0:Math.sin(stride*5)*.007*speed)
    camera.rotation.set(pitch,yaw,0,'YXZ')
    return travel
  }
}
