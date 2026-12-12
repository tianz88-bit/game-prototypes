import {Vector3} from 'three'
import {cast,headings,hero} from './cast.js'

// Locally rendered Japanese speech using Kokoro-82M (Hexgrad, Apache-2.0).
const clips=import.meta.glob('./voice/*.wav',{eager:true,query:'?url',import:'default'})
const lines=[
  ['ねえ、一口食べる？','Hey, want a bite?','#ffacf7'],
  ['静かに。誰か来る。','Quiet. Someone’s coming.','#ecefff'],
  ['みんな、揃ったわね。','Everyone’s here.','#ffca75'],
  ['聞こえる？ クジラの声。','Can you hear the whale?','#73dfff'],
  ['時が止まった。','Time stopped.','#cd9aff'],
  ['あら、見つかっちゃった。','Oh, you found me.','#ff89ac'],
  ['月が綺麗ね。','The moon is beautiful tonight.','#ff8879'],
  ['さあ、行くよ！','Come on, let’s go!','#47ffe9'],
  ['こっち見て。笑って！','Look this way. Smile!','#ffbf67']
]
const $=s=>document.querySelector(s)
function soundtrack(){
  let ctx, enabled=false, current, timer, beat=0, when=0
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
  const stop=()=>{current?.pause();current=null}
  function enable(on){
    if(on){
      if(!window.AudioContext)return
      ctx??=new AudioContext()
      ctx.resume()
    }else{stop();ctx?.suspend()}
    enabled=on
    $('#sound').textContent=on?'Sound on':'Sound off'
  }
  return {
    enable,stop,get on(){return enabled},
    score(play){clearInterval(timer);if(play&&ctx){when=ctx.currentTime;timer=setInterval(loop,75)}},
    pause(paused){if(enabled){if(paused){ctx.suspend();current?.pause()}else{ctx.resume();current?.play().catch(()=>{})}}},
    speak(i){
      stop()
      if(!enabled)return
      current=new Audio(clips['./voice/'+i+'.wav'])
      current.play().catch(()=>{})
    }
  }
}
export function midnight(camera,people){
  const body=document.body,menu=$('dialog'),caption=$('#caption'),sound=soundtrack()
  const order=[0,7,5,3,8,6,2,1,4],duration=4.4
  const forward=new Vector3(),delta=new Vector3(),saved=camera.position.clone()
  let index=0,elapsed=0,paused=false,shown=-1,hold=0,near=-1,dwell=0,first=true
  function mode(value){
    if(value)body.dataset.mode=value
    else delete body.dataset.mode
    window.dispatchEvent(new Event('suspend-walk'))
    caption.hidden=true;sound.stop();near=shown=-1;hold=dwell=0
  }
  function display(i){
    const [jp,en,color]=lines[i]
    $('#caption b').textContent=cast[i][0]
    $('#ja').textContent=jp;$('#en').textContent=en
    caption.style.setProperty('--tone',color);caption.hidden=false
    sound.speak(i);shown=i;hold=3.6
  }
  function show(){mode('menu');menu.showModal()}
  function enter(film){
    if(first||film)sound.enable(true)
    first=false
    try{localStorage.setItem('neonshard-midnight-1','seen')}catch{}
    menu.close()
    mode(film?'film':'')
    if(film){
      saved.copy(camera.position)
      elapsed=index=0;paused=false;$('#pause').textContent='Pause'
      sound.score(true)
    }
  }
  function leave(){
    sound.pause(false);sound.score(false)
    camera.position.copy(saved);mode('')
  }
  function next(){
    if(++index===order.length)return leave()
    elapsed=0;shown=-1;caption.hidden=true;sound.stop()
  }
  $('#pause').onclick=()=>{
    paused=!paused;sound.pause(paused)
    $('#pause').textContent=paused?'Play':'Pause'
  }
  $('#sound').onclick=()=>{sound.enable(!sound.on);if(sound.on&&!caption.hidden)sound.speak(shown)}
  $('#news').onclick=show
  $('#exit').onclick=leave;$('#next').onclick=next
  $('#walk').onclick=()=>enter(false);$('#intro').onclick=()=>enter(true)
  menu.oncancel=e=>{e.preventDefault();first=false;enter(false)}
  addEventListener('keydown',e=>{
    if(body.dataset.mode!=='film')return
    if(e.key==='Escape')leave()
    if(e.key==='ArrowRight')next()
    if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();$('#pause').click()}
  })
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&body.dataset.mode==='film'&&!paused)$('#pause').click()
    else if(document.hidden)sound.stop()
  })
  try{first=!localStorage.getItem('neonshard-midnight-1')}catch{}
  camera.rotation.set(-.078,0,0,'YXZ')
  if(first)show()
  return dt=>{
    if(menu.open)return true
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
    if(target!==near){near=target;dwell=0}
    dwell+=dt;hold-=dt
    if(hold<=0)caption.hidden=true
    if(target<0&&dwell>.85&&hold<=0)shown=-1
    if(target>=0&&dwell>.36&&shown!==target&&hold<=0)display(target)
    return false
  }
}
