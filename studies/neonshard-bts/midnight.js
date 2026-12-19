import {water} from './water.js'
import {encounters} from './encounters.js'
import {sceneCut} from './sceneCut.js'
import {arcade} from './arcade.js'
import {machine,facing} from './cabinet.js'
import {browse,deck} from './jukebox.js'
import {concert} from './live.js'
import {Vector3} from 'three'
import {cast,headings} from './cast.js'
import {streetHero as hero} from './angles.js'

import {streetSound} from './streetSound.js'
import {dialogue} from './dialogue.js'
const $=s=>document.querySelector(s)
function soundtrack(){
  let ctx, enabled=true, street, blocked=false, wet=true, timer, beat=0, when=0
  function note(freq,volume,at,length,type='sine'){
    const osc=ctx.createOscillator(),env=ctx.createGain()
    osc.type=type;osc.frequency.value=freq
    env.gain.setValueAtTime(0,at)
    env.gain.linearRampToValueAtTime(volume,at+.025)
    env.gain.exponentialRampToValueAtTime(.0001,at+length)
    osc.connect(env).connect(ctx.destination)
    osc.start(at);osc.stop(at+length)
  }
  function loop(){
    if(ctx.state!=='running')return
    when=Math.max(when,ctx.currentTime)
    while(when<ctx.currentTime+.15){
      const key=[0,-5,-3,-7][Math.floor(beat/8)%4]
      const hz=n=>110*2**((key+n)/12)
      if(beat%4===0)note(hz(-12),.067,when,1.2,'triangle')
      const n=[12,19,22,26,19,15,22,31][beat%8]
      note(hz(n),.031,when,.84)
      note(hz(n+12),.01,when+.47,1.12)
      when+=.31;beat++
    }
  }
  const stop=()=>street?.stop()
  function sync(){
    if(!ctx)return
    if(!enabled||blocked||document.hidden)ctx.suspend()
    else if(ctx.state!=='running')ctx.resume()
  }
  function unlock(){
    if(!enabled||blocked||!window.AudioContext)return
    if(!ctx){
      ctx=new AudioContext()
      street=streetSound(ctx)
      street.weather(wet)
    }
    sync()
  }
  for(const name of ['pointerdown','keydown','touchend','click']){
    addEventListener(name,()=>{if(ctx?.state!=='running')unlock()},{capture:true,passive:true})
  }
  document.addEventListener('visibilitychange',sync)
  return {
    stop,get on(){return enabled},
    enable(on){
      enabled=on
      if(on)unlock()
      else{stop();sync()}
      $('#sound').textContent=on?'Sound on':'Sound off'
    },
    score(play){clearInterval(timer);if(play&&ctx){when=ctx.currentTime;timer=setInterval(loop,75)}},
    pause(paused){blocked=paused;if(!paused&&!ctx)unlock();else sync()},
    weather(on){wet=on;street?.weather(on)},
    walk(delta,dt){if(enabled&&ctx?.state==='running')street.walk(delta,dt)},
    fx(kind){
      if(!enabled||!ctx||blocked)return
      const t=ctx.currentTime
      if(kind==='parry'||kind==='field'){
        const hz=kind==='parry'?1320:440
        note(hz,.04,t,.24);note(hz*1.5,.029,t+.044,.36)
      }else if(kind==='fill'){
        for(let j=0;j<8;j++)note(290+j*72,.027,t+j*.132,.116,'triangle')
      }else if(kind==='equip')note(630,.03,t,.1,'triangle')
      else{
        const len=kind==='shoot'?.17:.11,b=ctx.createBuffer(1,Math.floor(ctx.sampleRate*len),ctx.sampleRate)
        const data=b.getChannelData(0)
        for(let j=0;j<data.length;j++)data[j]=(Math.random()-.5)*.21*(1-j/data.length)**2
        const src=ctx.createBufferSource(),band=ctx.createBiquadFilter()
        band.type='bandpass';band.frequency.setValueAtTime(kind==='shoot'?3900:1300,t)
        band.frequency.exponentialRampToValueAtTime(380,t+len)
        src.buffer=b;src.connect(band).connect(ctx.destination);src.start()
        note(kind==='shoot'?640:290,.03,t,.087)
      }
    },
    sample(){if(enabled&&ctx)[220,330,440,493.88,330].forEach((f,i)=>note(f,.036,ctx.currentTime+i*.33,.83))},
    speak(i,text){if(enabled&&i>=0)street?.speak(i,text)}
  }
}
export function midnight(camera,people,ambience,stage){
  const body=document.body,menu=$('dialog'),caption=$('#caption'),sound=soundtrack()
  const order=[0,7,5,3,8,6,2,1,4],duration=4.4
  const forward=new Vector3(),delta=new Vector3(),saved=camera.position.clone()
  let index=0,elapsed=0,paused=false,shown=-1,hold=0,near=-1,dwell=0,first=true
  const talk=$('#talk'),roll=$('#roll'),rail=$('#rail'),tools=$('#tools')
  let photo=false,frozen=false,rain=true,capture=false,clock=0,subject=-1,notice=0
  const shots=new Set()
  try{for(const i of JSON.parse(localStorage.getItem('ns-contact')||'[]'))shots.add(i)}catch{}
  const memories=encounters(people,ambience,sound,(i,jp,en)=>{
    $('#caption b').textContent=cast[i][0];$('#ja').textContent=jp;$('#en').textContent=en
    caption.style.setProperty('--tone',dialogue[i][0]);caption.hidden=false;shown=i;hold=3.1;sound.speak(i,jp)
  },shots)
  const toy=water(camera,stage,sound,(i,jp,en)=>{
    $('#caption b').textContent=cast[i][0];$('#ja').textContent=jp;$('#en').textContent=en
    caption.style.setProperty('--tone',dialogue[i][0]);caption.hidden=false;shown=i;hold=2.1;sound.speak(i,jp)
  },()=>!!memories.active())
  function toggle(){
    toy.hide()
    memories.cancel()
    photo=!photo
    body.classList.toggle('photo',photo)
    tools.hidden=!photo;$('#camera').textContent=photo?'Done':'Photo'
    caption.hidden=true;sound.stop();hold=0;notice=0
    if(!photo){
      frozen=false;$('#freeze').textContent='Freeze'
      camera.zoom=1;camera.updateProjectionMatrix()
      $('#lens').textContent='1×'
    }
    window.dispatchEvent(new Event('suspend-walk'))
  }
  $('#camera').onclick=toggle
  $('#weather').onclick=()=>{rain=!rain;sound.weather(rain);$('#weather').textContent=rain?'Rain on':'Rain off'}
  $('#freeze').onclick=()=>{frozen=!frozen;$('#freeze').textContent=frozen?'Resume':'Freeze'}
  $('#lens').onclick=()=>{
    camera.zoom=camera.zoom===1?1.5:camera.zoom===1.5?2:1
    camera.updateProjectionMatrix()
    $('#lens').textContent=camera.zoom+'×'
  }
  rail.onclick=()=>ambience.depart(clock)
  $('#snap').onclick=()=>{capture=true}
  talk.onclick=()=>{if(near>=0&&!photo&&caption.hidden)near===people.length+1?music():near===people.length?launch():display(near)}
  function save(canvas){
    if(!capture)return
    capture=false
    const id=subject
    memories.record(id,canvas)
    canvas.toBlob(blob=>{
      notice=performance.now()+1600
      if(!blob){roll.textContent='Capture failed';return}
      const a=document.createElement('a')
      a.download='NEONSHARD-'+(cast[id]?.[0]||'Street')+'-'+Date.now()+'.png'
      a.href=URL.createObjectURL(blob);a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),30000)
      if(id>=0){
        shots.add(id)
        try{localStorage.setItem('ns-contact',JSON.stringify([...shots]))}catch{}
      }
      roll.textContent='Captured  /  '+shots.size+' of 9'
    },'image/png')
  }
  function mode(value){
    toy.hide()
    memories.cancel()
    if(photo)toggle()
    talk.hidden=true
    if(value)body.dataset.mode=value
    else delete body.dataset.mode
    window.dispatchEvent(new Event('suspend-walk'))
    caption.hidden=true;sound.stop();near=shown=-1;hold=dwell=0
  }
  const before=camera.position.clone(),rotation=camera.quaternion.clone()
  const approachEnd=machine.clone().add(new Vector3(Math.sin(facing)*1.26,0,Math.cos(facing)*1.26))
  let approach=0
  const openClash=arcade(()=>{
    camera.position.copy(before);camera.quaternion.copy(rotation);mode('');sound.pause(false)
  })
  function launch(){
    menu.close();first=false;before.copy(camera.position);rotation.copy(camera.quaternion)
    sound.pause(true);mode('arcade');approach=0
  }
  $('#playClash').onclick=launch
  const live=concert(stage,()=>{
    first=false
    menu.close()
    mode('live')
    sound.pause(true)
    try{localStorage.setItem('neonshard-express','seen')}catch{}
  },index=>{
    music(index)
  })
  let fromMenu=false
  const picker=browse(id=>live.startTrack(id),()=>{
    sound.pause(false)
    if(fromMenu)show()
    else mode('')
  },live.prepareTrack)
  function music(index){
    if(!live.active()&&body.dataset.mode!=='live')fromMenu=menu.open
    menu.close();mode('music');sound.pause(true);picker(index)
  }
  $('#music').onclick=()=>music()
  const turns=dialogue.map(([, ...options],i)=>{
    try{return Math.abs(parseInt(localStorage.getItem('ns-line-'+i),10))%options.length||0}catch{return 0}
  })
  function display(i){
    const [color,...options]=dialogue[i]
    const opening=body.dataset.mode==='film'
    const [jp,en]=options[opening?0:turns[i]]
    turns[i]=((opening?0:turns[i])+1)%options.length
    try{localStorage.setItem('ns-line-'+i,turns[i])}catch{}
    $('#caption b').textContent=cast[i][0]
    $('#ja').textContent=jp;$('#en').textContent=en
    caption.style.setProperty('--tone',color);caption.hidden=false
    if(!opening)people[i].userData.actAt=clock
    sound.speak(i,jp);shown=i;hold=Math.max(3.2,en.length*.084)
  }
  function show(){mode('menu');menu.showModal()}
  function enter(film){
    try{localStorage.setItem('midnight22','seen')}catch{}
    sound.enable(sound.on)
    first=false
    try{localStorage.setItem('neonshard-express','seen')}catch{}
    menu.close()
    mode(film?'film':'')
    if(film){
      saved.copy(camera.position)
      elapsed=index=0;paused=false;$('#pause').textContent='Pause'
      sound.score(true)
    }
  }
  function leave(){
    sceneCut(endOpening)
  }
  function endOpening(){
    sound.pause(false);sound.score(false)
    camera.position.copy(saved);mode('')
  }
  function next(){
    if(index===order.length-1)return leave()
    index++
    elapsed=0;shown=-1;caption.hidden=true;sound.stop()
  }
  $('#pause').onclick=()=>{
    paused=!paused;sound.pause(paused)
    $('#pause').textContent=paused?'Play':'Pause'
  }
  $('#sound').onclick=()=>{sound.enable(!sound.on);if(sound.on&&!caption.hidden)sound.speak(shown,$('#ja').textContent)}
  $('#news').onclick=show
  $('#exit').onclick=leave;$('#next').onclick=next
  $('#walk').onclick=()=>enter(false);$('#intro').onclick=()=>sceneCut(()=>enter(true))
  menu.oncancel=e=>{e.preventDefault();first=false;enter(false)}
  addEventListener('keydown',e=>{
    if(!body.dataset.mode&&!e.repeat){
      if(e.code==='KeyP'||(photo&&e.key==='Escape'))toggle()
      if(e.code==='KeyF'&&!talk.hidden)talk.click()
      if(photo&&e.code==='Space'){e.preventDefault();capture=true}
    }
    if(body.dataset.mode!=='film')return
    if(e.key==='Escape')leave()
    if(e.key==='ArrowRight')next()
    if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();$('#pause').click()}
  })
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&body.dataset.mode==='film'&&!paused)$('#pause').click()
    else if(document.hidden)sound.stop()
  })
  try{first=!localStorage.getItem('midnight22')}catch{}
  camera.rotation.set(-.078,0,0,'YXZ')
  if(location.hash==='#arcade')launch()
  else if(location.hash==='#jukebox')music()
  else if(first)show()
  const tick=(dt,time)=>{
    clock=time
    if(menu.open||body.dataset.mode==='music')return true
    if(body.dataset.mode==='arcade'){
      if(approach<1){
        approach=Math.min(1,approach+dt*1.65)
        const u=1-(1-approach)**3
        camera.position.lerpVectors(before,approachEnd,u)
        camera.lookAt(machine);camera.quaternion.slerp(rotation,1-u)
        if(approach===1)sceneCut(openClash)
      }
      return true
    }
    if(live.active()){live.update(time);return true}
    if(body.dataset.mode==='film'){
      if(paused&&shown>=0)return true
      if(!paused)elapsed+=dt
      if(elapsed>=duration){next();if(!body.dataset.mode)return false}
      const i=order[index],p=people[i].position,f=elapsed/duration
      const v=f*f*(3-2*f),side=index%2?1:-1
      const a=headings[i]+hero[i]*Math.PI/4+side*(v-.5)*.52
      const h=cast[i][3],y=p.y+h*(h>1.5?.747:.69)
      const d=(1.38-.26*v)*Math.max(1,1.05/camera.aspect**.45)
      camera.position.set(p.x+Math.sin(a)*d,y+(.17-.34*v)*side,p.z+Math.cos(a)*d)
      camera.lookAt(p.x+Math.cos(a)*.105,y,p.z-Math.sin(a)*.105)
      $('#cue').textContent='MIDNIGHT SHIFT　/　0'+(index+1)+'　⁄　09'
      $('#progress').style.transform='scaleX('+((index+f)/9)+')'
      if(!paused&&elapsed>.38&&shown!==i)display(i)
      return true
    }
    camera.getWorldDirection(forward)
    let target=-1,best=.83
    people.forEach(({position},i)=>{
      delta.copy(position).sub(camera.position);delta.y+=cast[i][3]*.77
      const d=delta.length(),score=delta.normalize().dot(forward)
      if(d<2.5&&score>best){target=i;best=score}
    })
    delta.copy(machine).sub(camera.position)
    if(delta.length()<2.95&&delta.normalize().dot(forward)>best)target=people.length
    delta.copy(deck).sub(camera.position)
    if(delta.length()<3.25&&delta.normalize().dot(forward)>best)target=people.length+1
    if(target!==near){near=target;dwell=0}
    dwell+=dt;hold-=dt
    if(hold<=0)caption.hidden=true
    people[7].userData.waiting=near===7||memories.active()?.i===7
    const active=memories.tick(time,near,!toy.armed&&!photo&&caption.hidden)
    talk.hidden=toy.armed||!!active||photo||near<0||dwell<.16||!caption.hidden
    if(!talk.hidden)talk.textContent=near===people.length+1?'Browse  /  Jukebox  ·  F':near===people.length?'Play  /  Signal Clash  ·  F':'Talk  /  '+cast[near][0]
    if(photo){
      rail.disabled=frozen||ambience.crossing(clock)
      rail.textContent=frozen?'Paused':rail.disabled?'In transit':'Call train'
      subject=-1
      camera.updateMatrixWorld()
      let min=.31
      for(const [i,p] of people.entries()){
        delta.copy(p.position)
        delta.y+=cast[i][3]*.78
        if(delta.distanceTo(camera.position)>6)continue
        delta.project(camera)
        const d=delta.x**2+delta.y**2
        if(delta.z>0&&delta.z<1&&d<min){min=d;subject=i}
      }
      if(performance.now()>notice)roll.textContent=(shots.size===9?'SET COMPLETE':shots.size+' / 9')+'   '+(subject<0?'STREET':cast[subject][0]+(shots.has(subject)?' ✓':''))
    }
    return false
  }
  tick.toy=toy
  tick.activity=memories.active
  tick.walk=sound.walk
  tick.playing=()=>body.dataset.mode==='arcade'&&approach===1
  tick.afterRender=save
  tick.renderLive=live.render
  tick.inConcert=live.active
  tick.frozen=()=>frozen||live.paused()
  tick.raining=()=>rain
  return tick
}
