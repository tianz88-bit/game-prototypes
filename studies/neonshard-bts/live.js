import {stageDepth} from './atmosphere.js'
import {shows} from './solos.js'
import {sceneCut} from './sceneCut.js'
import {soloCamera,soloStage} from './soloStage.js'
import soloTrack from './slip.mp3?url'
import soloEnvelope from './slip.bin?url'
import {slip,period,chorus} from './slip.js'
import {discs} from './jukebox.js'
import {nullField} from './nullField.js'
import {duet} from './duet.js'
import * as T from 'three'
import {cast,headings,hero} from './cast.js'
import {ending} from './tomorrow.js'
import masterB from './tomorrow.mp3?url'
import envelopeB from './tomorrow.bin?url'
import {lyrics as express} from './express.js'
import track from './express.mp3?url'
import envelope from './express.bin?url'
import './live.css'

const $=s=>document.querySelector(s)
const leads={M:4,P:1,C:2,G:0,I:8,S:3}, colors={M:'#d1acff',P:"#b5ceff",C:"#ffb775",G:'#ffabe9',I:'#ffc770',S:'#6de6ff'}
for(const [key,s] of Object.entries(shows)){leads[key]=s.id;colors[key]=s.color}
const names=k=>cast[leads[k]][0]
const preference=matchMedia('(prefers-reduced-motion: reduce)')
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
    rigs[key]={group,wash,beams,bars,depth:stageDepth(group,soft,colors[key],id)}
  }
  const animateSolo=soloStage(rigs,soft,people)
  let special=null
  const field=nullField(rigs.M.group)
  let solo=false,active=false,levels,idx=-1,keys='',start=0,lastT=-1,panels=[],ready=false
  let lyrics=express,disc=0,ed=false,beat=.4379
  const autoplay=$('#autoplay')
  try{autoplay.checked=localStorage.getItem('ns-autoplay')==='on'}catch{}
  autoplay.onchange=()=>{
    try{localStorage.setItem('ns-autoplay',autoplay.checked?'on':'off')}catch{}
  }
  const cache=new Map()
  const stageToggle=$('#stageToggle')
  function playback(label,paused=false){
    $('#liveUI').classList.toggle('paused',paused)
    play.textContent=paused?'Play':'Pause'
    stageToggle.setAttribute('aria-label',play.textContent+' performance')
    stageToggle.firstElementChild.textContent=song.error?'Retry':label
    status.textContent=label
  }
  function resume(){
    playback('Tuning in…')
    song.play().catch(err=>{if(active&&err.name!=='AbortError'){playback('Tap Play to retry',true)}})
  }
  function prepareTrack(id){
    const src=shows[id]?.audio??(id==='M'?soloTrack:id===true?masterB:track)
    if(song.getAttribute('src')!==src||song.error){
      song.preload='auto'
      song.src=src
    }
    ready=song.readyState>=1
  }
  function startTrack(second){
    if(active)return
    enter()
    active=rig.visible=true
    loadDisc(discs.findIndex(([id])=>id===second))
  }
  function changeDisc(step){
    if(!active)return
    const paused=song.paused&&!song.ended&&!song.error
    sceneCut(()=>loadDisc((disc+step+discs.length)%discs.length,paused||document.hidden))
  }
  function loadDisc(index,paused=false){
    disc=index
    const [second,,,,duration]=discs[disc]
    solo=second==='M'
    ed=second===true
    special=shows[second]
    lyrics=special?special.lyrics:solo?slip:ed?ending:express
    $('#liveUI').classList.toggle('solo',solo)
    beat=special?special.beat:solo?period:ed?.8:.4379
    $('#liveUI').classList.toggle('ed',ed)
    $('#ticket strong').textContent=special?special.number:solo?'03':ed?'ED 01':'8:17'
    $('#trackTitle').textContent=special?special.title:solo?'　すり抜ける · Slip Through':ed?'　明日を忘れても':'　EXPRESS TO SUMMER'
    prepareTrack(second)
    // 50 Hz pairs of bass and vocal-band energy measured from the master.
    const selected=lyrics
    const url=special?special.env:solo?soloEnvelope:ed?envelopeB:envelope
    levels=cache.get(url)
    vocal=makeScore(levels,lyrics)
    if(!levels)fetch(url).then(r=>r.ok?r.arrayBuffer():null).then(data=>{
      if(!data)return
      cache.set(url,new Uint8Array(data))
      if(active&&lyrics===selected){
        levels=cache.get(url)
        vocal=makeScore(levels,lyrics)
      }
    }).catch(()=>{})
    song.currentTime=0
    $('#stamp').textContent='0:00 / '+duration
    seek.value=0
    idx=lastT=-1
    keys=''
    if(paused){song.pause();playback('Paused',true)}
    else resume()
  }
  function stop(){
    if(active)sceneCut(endShow)
  }
  function endShow(){
    active=rig.visible=false
    song.pause()
    for(const {group} of Object.values(rigs))group.visible=false
    for(const actor of Object.values(doubles))actor.pose(false,0,0,0)
    for(const [light,v] of lights)light.intensity=v
    $('#panels').replaceChildren()
    exit(disc)
  }
  song.onended=()=>{if(song.ended)autoplay.checked?changeDisc(1):stop()}
  song.onplaying=()=>{if(active&&!song.paused)playback('Playing')}
  song.onpause=()=>{if(active&&song.paused&&!song.ended&&!song.error)playback('Paused',true)}
  song.onwaiting=()=>{if(active&&!song.paused)playback('Buffering…')}
  song.onerror=()=>{if(active)playback('Audio unavailable · tap Play to retry',true)}
  song.onloadedmetadata=()=>{seek.max=song.duration;ready=true}
  $('#liveExit').onclick=stop
  stageToggle.onclick=()=>play.click()
  play.onclick=()=>{if(song.paused||song.error){if(song.error)song.load();resume()}else song.pause()}
  seek.oninput=()=>{if(ready)song.currentTime=+seek.value}
  $('#livePrev').onclick=()=>changeDisc(-1)
  $('#skip').onclick=()=>changeDisc(1)
  document.addEventListener('visibilitychange',()=>{if(active&&document.hidden)song.pause()})
  addEventListener('keydown',e=>{
    if(!active)return
    if(e.key==='Escape')stop()
    if(e.code==='Space'&&e.target.tagName!=='BUTTON'&&e.target!==autoplay){e.preventDefault();if(!e.repeat)play.click()}
    if(e.target!==seek&&!e.repeat&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){
      e.preventDefault()
      changeDisc(e.key==='ArrowLeft'?-1:1)
    }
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
    if(special)$('#caption').hidden=!jp||t>lyrics[n][5]+.33
    if(shot==='T')ambience.depart(time-(t-start)-.57)
    lastT=t
    seek.value=t
    $('#stamp').textContent=stamp(t)+' / '+(ready&&song.duration?stamp(Math.round(song.duration)):discs[disc][4])
    const j=Math.floor(t*50)*2
    const pulse=gentle?0:levels?Math.max(levels[j]||0,(levels[j-6]||0)*.7)/255:Math.exp(-6*((t+.03)%beat)/beat)
    const sway=gentle?0:Math.sin((t-(solo?40.06:ed?88:2.16))*Math.PI/beat)
    const intensity=special?(special.hot(t)?1:.45):solo?(chorus(t)?1:.5):ed?(t>165&&t<178?.04:shot.length===2?.66:.32):1
    for(const [light,v] of lights)light.intensity=v*(.84+.85*pulse*intensity)
    for(const k of Object.keys(leads)){
      const {group,wash,beams,bars}=rigs[k]
      const on=shot.includes(k)
      group.visible=on
      if(!on){
        doubles[k].pose(false,0,0)
        continue
      }
      rigs[k].depth(t,pulse,gentle)
      bars.forEach((bar,i)=>{
        const v=gentle ? .55:Math.max(0,1-Math.abs(i%7-6*pulse)*.31)
        bar.material.opacity=ed||solo||special&&k!=='D'?0:.18+.81*v
        bar.scale.x=.38+v
      })
      wash.material.opacity=.31+.42*pulse*intensity
      beams.forEach((b,i)=>{
        b.rotation.z=(i?1:-1)*(.29+.14*sway)
        b.material.opacity=(.44+.52*pulse)*intensity
      })
      const [open,round,weights]=vocal(n,t,k)
      doubles[k].pose(on,group.rotation.y,t,n,open,round,special?special.hot(t):solo?chorus(t):shot.length===(ed?2:3),gentle,weights,pulse)
      if(special)animateSolo(k,t,pulse,gentle,doubles[k].mark)
      if(solo)field(t,gentle?(levels?.[j]??0)/255:pulse,gentle,doubles.M.close)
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
      const phase=gentle||special===shows.D?0:Math.sin((t-start)*(ed?.28:.47)+i*2-.95)
      if(key==='T'){
        cam.fov=38
        cam.position.set(phase*1.7,3.58,2.4)
        cam.lookAt(0,6.36,-4)
      }else if(special){
        // Frame the stage mark independently of the alley sprite.
        soloCamera(cam,key,rigs[key].group.position,doubles[key],t,gentle)
      }else{
        const id=leads[key],p=people[id].position
        const angle=headings[id]+hero[id]*Math.PI/4+.21*phase
        const dx=Math.sin(angle),dz=Math.cos(angle)

        const {center,y,close,mark}=doubles[key]
        // Wide silhouettes need room on the gesture side in narrow panels.
        const reach={G2:.14,I2:-.15,S2:.058}[mark]??0
        const span=mark==='I2'?.87:mark==='G2'?.82:.68
        const prop=mark==='P1'||mark==='C1'
        const frame=solo?(close?Math.min(1.28,Math.max((mark==='M1'?.78:.91)-.05*phase,(mark==='M2'?.65:.57)/cam.aspect)):Math.max(1.86-.14*phase,1.01/cam.aspect)):prop?1.31-.025*phase:close?Math.min(1.54,Math.max((stacked?.81:.99)*(1-.05*phase),span/cam.aspect))
          :Math.max(stacked?.66:count>1?1.11:1.15,.56/cam.aspect)*(1-.13*phase)
        const drift=phase*Math.min(.12,frame*cam.aspect*.1)
        const offset=center+(solo?(mark==='M2'?-.105:0):0)+(mark==='P1'?.065:mark==='C2'?.105:0)+drift*(close?.15:.72)+reach*T.MathUtils.smoothstep(1/cam.aspect,1,1.63)
        const dist=(solo?1.64:ed?1.03:1.42)+.15*phase
        cam.fov=360/Math.PI*Math.atan(frame/(2*dist))
        cam.position.set(p.x+dx*dist,y+.05*phase,p.z+dz*dist)
        cam.lookAt(p.x+dz*offset,y-frame*(solo?(close?(frame>1.16?.063:.119):.16):prop?.20:ed&&close?.14:close?(frame>1.25?-.01:.04):stacked ? .105:.14),p.z-dx*offset)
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
  return {prepareTrack,startTrack,update,render,active:()=>active,paused:()=>active&&song.paused}
}
