import Phaser from 'phaser'
import {Pane} from 'tweakpane'
import {Run, type Intent} from './run'
import tune from '../tune.json'
import {VERSION_STAMP} from './version.generated'

const run=new Run()
const ink='#090e25', white='#f8fbff', pale='#a4b2d5'
const routes=[
  ['SUNPORT','#ffb54f','#bc415b','#ffac71','#ce5359','#84354e','#431e42','#ffe695'],
  ['TIDELINE','#4cf5dc','#155090','#64ebe3','#318eaf','#1d587c','#112c51','#b7fff6'],
  ['MOONBASE','#db9cff','#351d72','#cf80dd','#8548a3','#542d82','#261850','#ffe0ff']
]
let c:CanvasRenderingContext2D,w=800,ratio=1
const box=(x:number,y:number,b:number,h:number,color:string)=>{
  c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),Math.round(b),Math.round(h))
}
function panel(x:number,y:number,b:number,h:number,r:number,color:string){
  c.fillStyle=color;c.beginPath();c.roundRect(x,y,b,h,r);c.fill()
}
function dot(x:number,y:number,r:number,color:string){
  c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()
}
function label(s:string,x:number,y:number,size:number,color=white,align:CanvasTextAlign='left',logo=false){
  c.fillStyle=color;c.font=logo?'italic 1000 '+size+'px "Arial Black",Arial':'bold '+size+'px Consolas,monospace'
  c.textAlign=align;c.textBaseline='middle';c.fillText(s,x,y)
}
const rnd=(n:number)=>Math.abs(Math.sin(n*73.37)*32761)%1
function world(i:number,t:number){
  const [,accent,sky,base,far,mid,near,sun]=routes[i]
  const wash=c.createLinearGradient(0,0,0,140)
  wash.addColorStop(0,sky);wash.addColorStop(1,base)
  c.fillStyle=wash;c.fillRect(0,0,w,141)
  const x=w*[.71,.43,.79][i],y=[68,53,47][i],r=[41,27,31][i]
  const glow=c.createRadialGradient(x,y,r,x,y,112)
  glow.addColorStop(0,sun+'66');glow.addColorStop(1,sun+'00')
  c.fillStyle=glow;c.fillRect(0,0,w,140)
  dot(x,y,r,sun)
  if(!i)for(let j=0;j<6;j++)box(x-r,y+j*6,2*r,j+1,base)
  if(i===2){
    dot(x-9,y-7,26,'#995ac6')
    c.beginPath();c.ellipse(x,y,52,8,-.35,0,Math.PI*2);c.strokeStyle=sun;c.lineWidth=2;c.stroke()
  }
  for(let j=1;j<w/10;j++){
    const a=rnd(j+i)*w,b=rnd(j+23)*89
    if(i===2){
      box(a,b,2,2,sun)
      if(j%6===0){box(a-2,b,6,1,sun);box(a,b-2,1,6,sun)}
    }else box((a+w-t*4%w)%w,b,12+rnd(j)*54,2+j%4,sun+'44')
  }
  // Three scrolling city layers with windows, towers and water tanks.
  ;[far,mid,near].forEach((color,k)=>{
    const step=[29,48,66][k],scroll=t*[6,14,32][k]
    for(let j=-1;j<w/step+2;j++){
      const n=j+Math.floor(scroll/step)+100*k+2000*i
      const left=Math.floor(j*step-scroll%step),top=Math.floor(119+k*9-rnd(n)*(79-k*19))
      const width=Math.floor(step*.95)
      box(left,top,width,141-top,color)
      if(n%3===0){
        box(left+5,top-9,width/2,10,color);box(left+11,top-25,2,19,color)
        box(left+10,top-26,4,3,sun)
      }
      if(i===1 && n%3===1)dot(left+width/2,top,width/2,color)
      if(i===2 && n%4===1){
        box(left+12,top-23,5,24,color)
        c.save();c.translate(left+14,top-22);c.rotate(-.48)
        c.beginPath();c.arc(0,0,14,0,Math.PI);c.fillStyle=color;c.fill();c.restore()
      }
      if(k)for(let a=5;a<width-4;a+=9)for(let b=top+7;b<138;b+=9)
        if(rnd(n+a+b)>.57)box(left+a,b,5,3,rnd(b+n)>.6?sun+'99':base+'66')
    }
  })
  box(0,138,w,26,ink);box(0,138,w,4,accent)
  for(let j=0;j<w+90;j+=90){
    const a=j-t*225%90
    box(a,144,85,9,near);box(a+3,145,36,2,accent+'88')
    for(let k=0;k<3;k++)box(a+59+k*7,146,4,5,ink)
    box(a,156,87,2,mid)
  }
}

function bot(i:number,x:number,t:number){
  const color=routes[i][1],h=run.height(i)
  const stride=Math.sin(t*tune.stepRate)
  c.save();c.translate(x,138)
  panel(-22,0,45,4,2,'#00000066')
  c.translate(0,-h-(h?0:Math.abs(stride)*3))
  if(run.safe && Math.floor(run.time*12)%2)c.globalAlpha=.5
  if(run.rush || h){
    for(let j=0;j<4;j++)box(-32-j*8,-12-j*4,18,3,white+'aa')
  }
  for(const side of [-1,1]){
    const foot=side*(h?13:stride*13)
    box(foot-5,-11,9,10,ink);box(foot-5,-6,13,6,ink);box(foot-3,-5,9,3,color)
  }
  c.rotate(h?(.5-(run.time-run.jumps[i])/tune.airTime)*.55:.06)
  box(-18,-28,32,20,ink);box(-14,-23,23,11,color)
  box(-27,-29,16,20,ink);box(-24,-26,10,14,'#ed8950');box(-21,-26,4,6,'#fff5b9')
  box(-12,-22,12,10,ink);box(-9,-20,7,5,white)
  box(-33,-32,24,6,color);box(-42,-32+stride*3,12,5,color)
  if(i===0){box(-8,-56,4,13,ink);dot(-6,-56,5,ink);dot(-6,-56,3,color)}
  if(i===1)for(const a of [-11,11]){box(a,-57,8,17,ink);box(a+2,-54,4,11,color)}
  if(i===2){box(-19,-51,8,17,ink);box(11,-51,8,17,ink)}
  panel(-17,-47,42,28,8,ink);panel(-14,-44,36,22,6,color)
  box(-10,-43,18,3,white)
  panel(-5,-40,28,15,5,ink)
  for(const a of [3,15])box(a,-37,4,8,white)
  dot(-12,-32,6,ink);dot(-12,-32,3,white)
  c.restore()
}

function hazard(x:number,drone:boolean,t:number){
  c.save();c.translate(x,drone?65+Math.sin(t*6)*2:121)
  if(drone){
    for(const a of [-20,20]){
      box(a-12,-12,24,4,ink);box(a-2,-12,4,13,ink);box(a-9,-13,18,2,white)
    }
    panel(-23,-7,46,20,8,ink);panel(-19,-4,38,13,6,'#f63c61')
    box(-9,0,18,5,white);box(-2,0,5,5,ink)
  }else{
    panel(-19,-18,38,35,4,ink);box(-16,-15,32,28,'#e52450')
    box(-14,-12,28,21,'#590d36')
    for(const d of [-6,5])for(let a=-9;a<=9;a++)box(a,d+Math.abs(a)*.65,2,4,'#fff4c5')
    box(-13,11,26,3,'#ff8090');box(-13,-15,26,2,'#ffac99')
  }
  c.restore()
}

const host=document.getElementById('arcade')!
const rail=260
function measure(){
  const width=Math.max(1,host.clientWidth),height=Math.max(1,host.clientHeight)
  const aspect=width/height
  const side=aspect>=1.38 && (height<600 || aspect>1.65 || navigator.maxTouchPoints>0)
  const h=side?528:Math.round(Phaser.Math.Clamp(384/aspect,720,1020))
  const total=Math.round(Phaser.Math.Clamp(h*aspect,384,side?1640:1200))
  const scale=Math.min(width/total,height/h)
  const density=Math.min(3,Math.max(1,Math.ceil(devicePixelRatio*scale)))
  const extra=Math.floor(Math.max(0,h-772)/3)
  return {side,h,total,scale,density,extra,top:side?8:92,footer:614+3*extra}
}
let layout=measure()
const row=(i:number)=>layout.top+(174+layout.extra)*i
const gold='#ffda67'
function drawRail(){
  const active=run.mode==='run'
  label(VERSION_STAMP,17,14,13,pale)
  label('SKYLINE',16,58,42,white,'left',true)
  label('SHIFT',16,101,42,gold,'left',true)
  label(pad(run.score),16,164,48)
  label('BEST '+pad(run.best),18,203,22,pale)
  label('STAGE '+String(run.stage).padStart(2,'0'),18,251,21)
  for(let j=0;j<3;j++)label('♥',155+j*32,251,29,j<run.lives?'#ff567b':'#343852')
  label(run.rush?'RUSH   ×2':'RUSH',18,299,21,gold)
  meter(18,318,228)
  label(run.rush?'INVINCIBLE':'JUMP RED BLOCKS',130,369,20,white,'center')
  label(run.stage>1?'STAY LOW FOR DRONES':'TAP A LANE TO JUMP',130,399,19,pale,'center')
  panel(12,435,236,80,12,active?'#303657':gold)
  label(active?'PAUSE  Ⅱ':run.mode==='paused'?'RESUME  ▶':run.mode==='over'?'RUN AGAIN':'START RUN',130,476,25,active?white:ink,'center',true)
}
function meter(x:number,y:number,width:number){
  const part=run.rush?run.rush/tune.rushTime:run.charge/tune.rushGoal
  const unit=width/10
  for(let j=0;j<10;j++)box(x+j*unit,y,unit-3,12,j<part*10?gold:'#303657')
}
function footer(){
  const {h,footer}=layout
  label(run.rush?'2× RUSH':'RUSH',16,footer+19,16,gold)
  meter(79,footer+13,w-96)
  const tall=h>760
  const y=footer+(tall?65:39)
  const help=run.rush?'INVINCIBLE   ×2':run.stage===1?'JUMP THE RED BLOCKS':'JUMP BLOCKS  •  STAY LOW FOR DRONES'
  if(tall)label(help,w/2,footer+46,15,white,'center')
  if(run.mode!=='run'){
    panel(9,y,w-18,h-y-9,10,gold)
    label(run.mode==='ready'?'START RUN   ▶':run.mode==='paused'?'RESUME   ▶':'RUN AGAIN   ↻',w/2,(y+h-9)/2,23,ink,'center',true)
  }else if(navigator.maxTouchPoints || w<570){
    const unit=(w-12)/3
    for(let i=0;i<3;i++){
      const pressed=run.height(i)>0
      panel(9+i*unit,y+(pressed?4:0),unit-6,h-y-9-(pressed?4:0),10,pressed?white:routes[i][1])
      label(['↑ TOP','↑ MID','↑ LOW'][i],6+(i+.5)*unit,(y+h-9)/2,19,ink,'center')
    }
  }else{
    label(help,w/2,673,18,white,'center')
    label('Tap a lane  /  A  S  D     •     P pause',w/2,699,15,pale,'center')
  }
}

function touch(x:number,y:number){
  const {side,footer,h,extra}=layout
  if(run.mode==='paused'){run.intent('pause');return}
  if(side && x<rail){
    if(y>=425)run.intent(run.mode==='run'?'pause':'start')
    return
  }
  if(!side && y<90 && x>w-62){run.intent('pause');return}
  if(!side && y>=footer+(h>760?60:35)){
    if(run.mode!=='run')run.intent('start')
    else if(navigator.maxTouchPoints || w<570)run.intent(Math.min(2,Math.floor(x*3/w)) as Intent)
    return
  }
  const lane=Math.floor((y-row(0))/(174+extra))
  if(lane>=0 && lane<3)run.intent(lane as Intent)
}
const pad=(n:number)=>String(n).padStart(5,'0')
function draw(){
  const t=run.time,compact=w<570,ready=run.mode==='ready'
  const {side,h,total,extra}=layout
  box(0,0,total,h,ink)
  c.save()
  if(side){
    drawRail()
    c.translate(rail,0)
  }else{
  label(VERSION_STAMP,14,10,10,'#647499')
  const size=compact?22:36
  label('SKYLINE',13,42,size,white,'left',true)
  label('SHIFT',20+c.measureText('SKYLINE').width,42,size,gold,'left',true)
  label('STAGE '+String(run.stage).padStart(2,'0'),16,73,14,pale)
  for(let j=0;j<3;j++){
    const color=j<run.lives?'#ff567b':'#343852'
    const x=108+j*23
    for(const [k,s] of [0b11011,31,31,14,4].entries())
      for(let b=0;b<5;b++)if(s&(1<<b))box(x+b*3,65+3*k,3,3,color)
  }
  label(pad(run.score),w-69,38,compact?26:35,white,'right')
  label('BEST '+pad(run.best),w-69,70,14,pale,'right')
  if(!ready && run.mode!=='over'){
  panel(w-53,24,42,46,10,'#252d50')
  if(run.mode==='paused')label('▶',w-32,47,19,white,'center')
  else for(const a of [0,10])box(w-40+a,38,6,18,white)
  }else for(let n=0;n<3;n++)box(w-45+n*8,31+n*9,24,5,routes[n][1])
  }
  const player=Math.max(84,w*.18)
  for(let i=0;i<3;i++){
    c.save();c.translate(8,row(i))
    c.beginPath();c.roundRect(0,0,w-16,164+extra,12);c.clip()
    const [name,color]=routes[i]
    box(0,0,w,extra,routes[i][2])
    c.save()
    c.translate(0,extra)
    world(i,t)
    if(ready){
      hazard((w-16)*[.53,.74,.88][i],false,t)
    }else for(const h of run.hazards){
      if(h.lane!==i)continue
      const age=t-h.contact
      const x=player-age*(w+12-player)/h.flight
      if(!h.result || h.result>0)hazard(x,h.drone,t)
      if(h.result && age<.62){
        label(h.result<0?'×':'+'+h.result,player+32,94-age*94,21,white,'center')
        for(let a=0;a<10;a++)box(player+Math.cos(a*5)*age*110,115-Math.sin(a*5)*age*100,4,4,color)
      }
    }
    bot(i,player,t)
    if(run.rush)box(0,0,w,164,'#ffd94f28')
    if(t-run.hurt[i]<tune.flashTime)box(0,0,w,164,'#ff17466b')
    c.restore()
    const showName=ready || player>190
    panel(10,9,showName?(compact?124:146):35,33,7,ink+'dc')
    panel(14,13,27,25,5,color)
    label('ASD'[i],27,26,18,ink,'center')
    if(showName)label(name,49,26,compact?14:17,white)
    if(ready){
      panel(w-133,10,105,30,7,ink+'cb');label('↑ TAP JUMP',w-81,26,15,white,'center')
    }
    c.restore()
  }
  if(!side)footer()
  if(run.mode==='paused'||run.mode==='over'){
    const center=row(1)+(164+extra)/2
    box(0,row(0),w,512+3*extra,ink+'aa')
    panel(w/2-164,center-71,328,142,18,ink)
    label(run.mode==='over'?'SHIFT OVER':'PAUSED',w/2,center-30,34,gold,'center',true)
    label(run.mode==='over'?'SCORE '+pad(run.score)+'   BEST '+pad(run.best):'Tap to resume',w/2,center+25,18,white,'center')
  }
  c.restore()
}

class Skyline extends Phaser.Scene {
  surface!:Phaser.Textures.CanvasTexture
  create(){
    this.surface=this.textures.createCanvas('sky',this.scale.width,this.scale.height)!
    c=this.surface.context
    c.setTransform(ratio,0,0,ratio,0,0)
    this.add.image(0,0,'sky').setOrigin(0)
    this.input.addPointer(2)
    this.input.on('pointerdown',(p:Phaser.Input.Pointer)=>{
      touch(p.x/ratio,p.y/ratio)
    })
    const keys:Record<string,Intent>={KeyA:0,KeyS:1,KeyD:2,Digit1:0,Digit2:1,Digit3:2,Space:'start',KeyP:'pause',Escape:'pause'}
    this.input.keyboard?.on('keydown',(e:KeyboardEvent)=>{
      if(!e.repeat && e.code in keys)run.intent(keys[e.code])
    })
    this.game.events.on('blur',()=>{if(run.mode==='run')run.intent('pause')})
  }
  update(_:number,ms:number){
    if(dirty){
      dirty=false
      layout=measure()
      ratio=layout.density
      w=layout.total-(layout.side?rail:0)
      const width=layout.total*ratio,height=layout.h*ratio
      if(width!==this.surface.width || height!==this.surface.height){
        this.scale.resize(width,height)
        this.surface.setSize(width,height)
        c.setTransform(ratio,0,0,ratio,0,0)
        const screen=this.children.getAt(0) as Phaser.GameObjects.Image
        screen.setSizeToFrame()
      }
      const canvas=this.game.canvas
      canvas.style.width=layout.total*layout.scale+'px'
      canvas.style.height=layout.h*layout.scale+'px'
      this.scale.refresh()
    }
    for(let left=Math.min(ms,100)/1000;left>0;left-=1/120)run.tick(Math.min(left,1/120))
    draw()
  }
}

let dirty=true
ratio=layout.density
w=layout.total-(layout.side?rail:0)
new Phaser.Game({type:Phaser.CANVAS,parent:'arcade',width:layout.total*ratio,height:layout.h*ratio,
  scene:Skyline,backgroundColor:ink,transparent:false,banner:false,audio:{noAudio:true}})
new ResizeObserver(()=>{dirty=true}).observe(host)
window.addEventListener('resize',()=>{dirty=true})
if(new URLSearchParams(location.search).get('debug')==='1'){
  const pane=new Pane({title:'Skyline Shift'})
  for(const key of Object.keys(tune) as (keyof typeof tune)[])
    pane.addBinding(tune,key,{min:.01})
  pane.addButton({title:'Copy JSON'}).on('click',()=>navigator.clipboard.writeText(JSON.stringify(tune,null,2)))
}
