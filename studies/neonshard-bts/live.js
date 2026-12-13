import {duet} from './duet.js'
import * as T from 'three'
import {cast,headings,hero} from './cast.js'
import {lyrics} from './express.js'
import track from './express.mp3?url'
import envelope from './express.bin?url'
import './live.css'

const $=s=>document.querySelector(s)
const leads={G:0,I:8,S:3}, colors={G:'#ffabe9',I:'#ffc770',S:'#6de6ff'}
const names=k=>cast[leads[k]][0]
const stops=[0,19.62,37.08,44.08,71.12,85.88,103.65,117.65,147.12,161.36]
const preference=matchMedia('(prefers-reduced-motion: reduce)')
const beat=.4379
import {makeScore} from './phrasing.js'
export function concert({scene,people,renderer,soft,ambience},enter,exit){
  const motion=$('#motion')
  let gentle=preference.matches
  try{
    const saved=localStorage.getItem('expressMotion')
    if(saved)gentle=saved==='gentle'
  }catch{}
  function showMotion(){
    motion.textContent=gentle?'Motion · Soft':'Motion · Full'
    motion.setAttribute('aria-pressed',String(!gentle))
  }
  motion.onclick=()=>{
    gentle=!gentle
    showMotion()
    try{localStorage.setItem('expressMotion',gentle?'gentle':'full')}catch{}
  }
  showMotion()
  let vocal=makeScore()
  const doubles=duet(scene,people)
  const song=new Audio(), play=$('#livePlay'), seek=$('#seek'), status=$('#liveStatus')
  const cams=Array.from({length:3},()=>new T.PerspectiveCamera(42,1,.035,80))
  const lights=scene.children.filter(o=>o.isPointLight).map(o=>[o,o.intensity])
  const rig=new T.Group()
  scene.add(rig)
  rig.visible=false
  // Soft pools behind each singer and a pair of swept shafts per mark.
  const rigs={}
  for(const [key,id] of Object.entries(leads)){
    const p=people[id].position, angle=headings[id]+hero[id]*Math.PI/4
    const group=new T.Group()
    group.position.copy(p)
    group.position.y=0
    group.rotation.y=angle
    rig.add(group)
    const bars=[]
    for(const side of [-1,1])for(let k=0;k<7;k++){
      const bar=new T.Mesh(new T.PlaneGeometry(.11,.012),new T.MeshBasicMaterial({
        color:colors[key],transparent:true,depthWrite:false,blending:T.AdditiveBlending
      }))
      bar.position.set(side*(.39+k*.018),1.11+k*.077,-.18)
      bar.rotation.z=side*.28
      group.add(bar)
      bars.push(bar)
    }
    const wash=new T.Sprite(new T.SpriteMaterial({map:soft,color:colors[key],blending:T.AdditiveBlending,depthWrite:false}))
    wash.position.set(0,1,-.48)
    wash.scale.set(3.7,3.45,1)
    group.add(wash)
    const beams=[-1,1].map(dir=>{
      const beam=new T.Mesh(new T.PlaneGeometry(.78,5),new T.MeshBasicMaterial({
        map:soft,color:colors[key],transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide
      }))
      beam.position.set(dir*.43,1.53,-.39)
      group.add(beam)
      return beam
    })
    rigs[key]={group,wash,beams,bars}
  }
  let active=false,levels,idx=-1,keys='',start=0,lastT=-1,panels=[],ready=false
  const button=$('#setlist')
  function message(s){status.textContent=s}
  function resume(){
    message('Tuning in…')
    song.play().catch(err=>{if(active&&err.name!=='AbortError'){play.textContent='Play';message('Playback unavailable · tap Play to retry')}})
  }
  button.onclick=()=>{
    if(active)return
    enter()
    active=rig.visible=true
    if(!song.src)song.src=track
    play.textContent='Pause'
    // 50 Hz pairs of bass and vocal-band energy measured from the master.
    if(!levels)fetch(envelope).then(r=>{if(r.ok)return r.arrayBuffer()})
      .then(data=>{if(data){levels=new Uint8Array(data);vocal=makeScore(levels)}}).catch(()=>{})
    song.currentTime=0
    seek.value=0
    idx=lastT=-1
    keys=''
    resume()
  }
  function stop(){
    if(!active)return
    active=rig.visible=false
    song.pause()
    for(const actor of Object.values(doubles))actor.pose(false,0,0,0)
    for(const [light,v] of lights)light.intensity=v
    $('#panels').replaceChildren()
    exit()
  }
  song.onended=stop
  song.onplaying=()=>{message('');play.textContent='Pause'}
  song.onpause=()=>{play.textContent='Play';message('Paused')}
  song.onwaiting=()=>message('Buffering…')
  song.onerror=()=>{message('Audio unavailable · tap Play to retry');play.textContent='Play'}
  song.onloadedmetadata=()=>{seek.max=song.duration;ready=true}
  $('#liveExit').onclick=stop
  play.onclick=()=>{if(song.paused){if(song.error)song.load();resume()}else song.pause()}
  seek.oninput=()=>{if(ready)song.currentTime=+seek.value}
  $('#skip').onclick=()=>{if(ready)song.currentTime=stops.find(t=>t>song.currentTime+.4)??0}
  document.addEventListener('visibilitychange',()=>{if(active&&document.hidden)song.pause()})
  addEventListener('keydown',e=>{
    if(!active)return
    if(e.key==='Escape')stop()
    if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();if(!e.repeat)play.click()}
    if(e.key==='ArrowRight'&&e.target!==seek)$('#skip').click()
  })
  const stamp=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
  function update(time){
    const t=song.currentTime
    let n=lyrics.length-1
    while(n>0&&lyrics[n][0]>t)n--
    const [,shot,jp,en]=lyrics[n]
    if(idx!==n||Math.abs(t-lastT)>1){
      idx=n
      let first=n
      while(first>0&&lyrics[first-1][1]===shot)first--
      start=lyrics[first][0]
      $('#caption').hidden=!jp
      $('#caption b').textContent=jp?[...shot].map(names).join('  ×  '):''
      $('#caption').style.setProperty('--tone',colors[shot]||'#74ffe6')
      $('#ja').textContent=jp
      $('#en').textContent=en
      if(keys!==shot){
        keys=shot
        panels=shot.length===1?[]:[...shot].map(key=>{
          const el=document.createElement('div')
          el.style.setProperty('--ink',colors[key])
          el.textContent=names(key)
          return el
        })
        $('#panels').replaceChildren(...panels)
      }
    }
    if(shot==='T')ambience.depart(time-(t-start)-.57)
    lastT=t
    seek.value=t
    $('#stamp').textContent=stamp(t)+' / '+stamp(Math.round(song.duration||169.6))
    const j=Math.floor(t*50)*2
    const pulse=gentle?0:levels?Math.max(levels[j]||0,(levels[j-6]||0)*.7)/255:Math.exp(-6*((t+.03)%beat)/beat)
    const sway=gentle?0:Math.sin((t-2.16)*Math.PI/beat)
    for(const [light,v] of lights)light.intensity=v*(.84+.85*pulse)
    for(const k of Object.keys(leads)){
      const {group,wash,beams,bars}=rigs[k]
      const on=shot.includes(k)
      group.visible=on
      bars.forEach((bar,i)=>{
        const v=gentle ? .55:Math.max(0,1-Math.abs(i%7-6*pulse)*.31)
        bar.material.opacity=.18+.81*v
        bar.scale.x=.38+v
      })
      wash.material.opacity=.31+.42*pulse
      beams.forEach((b,i)=>{
        b.rotation.z=(i?1:-1)*(.29+.14*sway)
        b.material.opacity=.44+.52*pulse
      })
      const [open,round]=vocal(n,t,k)
      doubles[k].pose(on,group.rotation.y,t,n,open,round,shot.length===3,gentle)
    }
  }
  function render(){
    if(!active)return false
    const t=song.currentTime, count=keys.length
    const stacked=innerWidth<innerHeight*.86&&count>1
    const W=innerWidth,H=innerHeight
    const pad=stacked?Math.round(H*.065):0
    const usable=stacked?H-pad-Math.min(153,Math.round(H*.23)):H
    renderer.setScissorTest(true)
    renderer.setScissor(0,0,W,H)
    renderer.setViewport(0,0,W,H)
    renderer.clear()
    for(let i=0;i<count;i++){
      const key=keys[i],cam=cams[i]
      const x=stacked?0:Math.round(W*i/count),top=stacked?pad+Math.round(usable*i/count):0
      const w=stacked?W:Math.round(W*(i+1)/count)-x,h=stacked?pad+Math.round(usable*(i+1)/count)-top:H
      const panel=panels[i]
      if(panel)Object.assign(panel.style,{left:x+'px',top:top+'px',width:w+'px',height:h+'px'})
      cam.aspect=w/h
      const phase=gentle?0:Math.sin((t-start)*.47+i*2-.95)
      if(key==='T'){
        cam.fov=38
        cam.position.set(phase*1.7,3.58,2.4)
        cam.lookAt(0,6.36,-4)
      }else{
        const id=leads[key],p=people[id].position
        const angle=headings[id]+hero[id]*Math.PI/4+.21*phase
        const dx=Math.sin(angle),dz=Math.cos(angle)

        const {center,y,close,mark}=doubles[key]
        // Wide silhouettes need room on the gesture side in narrow panels.
        const reach={G2:.14,I2:-.15,S2:.058}[mark]??0
        const span=mark==='I2'?.87:mark==='G2'?.82:.68
        const frame=close?Math.min(1.54,Math.max((stacked?.81:.99)*(1-.05*phase),span/cam.aspect))
          :Math.max(stacked?.66:count>1?1.11:1.15,.56/cam.aspect)*(1-.13*phase)
        const drift=phase*Math.min(.12,frame*cam.aspect*.1)
        const offset=center+drift*(close?.15:.72)+reach*T.MathUtils.smoothstep(1/cam.aspect,1,1.63)
        const dist=1.42+.15*phase
        cam.fov=360/Math.PI*Math.atan(frame/(2*dist))
        cam.position.set(p.x+dx*dist,y+.05*phase,p.z+dz*dist)
        cam.lookAt(p.x+dz*offset,y-frame*(close?(frame>1.25?-.01:.04):stacked ? .105:.14),p.z-dx*offset)
      }
      cam.updateProjectionMatrix()
      renderer.setViewport(x,H-top-h,w,h)
      renderer.setScissor(x,H-top-h,w,h)
      renderer.render(scene,cam)
    }
    renderer.setScissorTest(false)
    renderer.setViewport(0,0,W,H)
    return true
  }
  return {update,render,active:()=>active,paused:()=>active&&song.paused}
}
