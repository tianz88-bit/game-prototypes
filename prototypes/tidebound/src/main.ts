import Phaser from 'phaser'
import {Pane} from 'tweakpane'
import t from '../tune.json'
import {Combat,crew,relics,rivals,type Action,type Impact} from './combat'
import {portrait} from './art'
import {VERSION_STAMP} from './version.generated'

const battle=new Combat()
const host=document.getElementById('game')!
const ink='#071827',aqua='#6df2d5',gold='#ffce73',red='#ff8877',white='#fff6dd',dim='#9db9c9'
let c:CanvasRenderingContext2D,wide=false,W=450,H=810,dpr=1,dirty=true
let fx:Impact|undefined,started=0,now=0
type Hit={x:number,y:number,w:number,h:number,action:Action}
const hits:Hit[]=[]
function button(x:number,y:number,w:number,h:number,action:Action){
  const m=c.getTransform()
  hits.push({x:x+m.e/dpr,y:y+m.f/dpr,w,h,action})
}
function rect(x:number,y:number,w:number,h:number,col:string,r=0){
  c.fillStyle=col;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()
}
function text(s:string,x:number,y:number,size:number,col=white,align:CanvasTextAlign='center',serif=false){
  c.font='bold '+size+'px '+(serif?'Georgia,serif':'Arial,sans-serif')
  c.fillStyle=col;c.textAlign=align;c.textBaseline='middle';c.fillText(s,x,y)
}
function ring(x:number,y:number,r:number,col:string,weight=2){
  c.strokeStyle=col;c.lineWidth=weight;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.stroke()
}
function diamond(x:number,y:number,r:number,col:string){
  c.save();c.translate(x,y);c.rotate(Math.PI/4);rect(-r,-r,2*r,2*r,col,2);c.restore()
}
function meter(x:number,y:number,w:number,n:number,col:string){
  rect(x,y,w,8,ink,4);rect(x,y,w*n,8,col,4)
}
function harbour(){
  const s=battle.s
  const sky=c.createLinearGradient(0,0,0,195)
  sky.addColorStop(0,'#101c36');sky.addColorStop(.7,['#326175','#60436d','#975143'][s.wave]);sky.addColorStop(1,ink)
  c.fillStyle=sky;c.fillRect(0,0,450,195)
  for(let j=0;j<36;j++)diamond((j*79)%447,36+j*31%70,1,'#fbe5a475')
  for(let j=0;j<11;j++){
    const x=j*45,y=133-(j*19%38)
    rect(x,y,31,44,'#112a3b')
    rect(x+13,y-15,3,18,'#112a3b')
    for(let k=0;k<3;k++)rect(x+5+k*8,y+6,3,6,'#ffdb8c99')
  }
  for(let j=0;j<4;j++){
    c.fillStyle=['#205065','#183c51','#102e40',ink][j]
    c.beginPath();c.moveTo(0,196)
    for(let x=0;x<=452;x+=4)c.lineTo(x,137+j*13+Math.sin(x*.042+now*.001*t.pulse+j)*5)
    c.lineTo(452,196);c.fill()
  }
  text(VERSION_STAMP,12,8,10,dim,'left')
  text('T I D E B O U N D',14,32,19,gold,'left',true)
  text('WAVE  0'+(s.wave+1)+' / 03',430,30,15,white,'right')
  ring(86,106,55,gold,2);ring(86,106,49,'#ffd09270')
  portrait(c,86,105+Math.sin(now*.001*t.pulse)*3,110,s.wave,true)
  rect(155,61,278,102,'#071827dd',12)
  text(rivals[s.wave],169,85,23,white,'left',true)
  meter(170,108,247,s.enemy/battle.maxEnemy,red)
  text(s.enemy+' / '+battle.maxEnemy+' HP',170,137,15,white,'left')
  text('Turn '+(s.turn+Number(s.enemy>0)),415,137,15,dim,'right')
}
const px=(i:number)=>93+i%3*132
const py=(i:number)=>67+Math.floor(i/3)*122
function board(){
  const s=battle.s
  for(let i=0;i<9;i++){
    const x=px(i),y=py(i),danger=i%3===battle.warning
    const on=s.marks.includes(i),combo=!on && battle.line(i).length>0
    const rim=combo?gold:on?aqua:danger?'#ba615e':'#35657a'
    rect(x-62,y-56,124,112,rim,15)
    rect(x-60,y-54,120,108,on?'#135859':combo?'#4c3b24':danger?'#422937':'#102f43',13)
    if(on){
      ring(x,y,33,aqua,3);ring(x,y,27,'#5cb9af')
      diamond(x,y,13,aqua);diamond(x,y,6,ink)
    }else{
      button(x-62,y-56,124,112,{kind:'attack',index:i})
      ring(x,y,23,rim)
      if(combo){
        ring(x,y,30+Math.sin(now*.001*t.pulse)*3,gold)
        text('+'+battle.bonus,x,y,20,gold)
        text('CHAIN',x,y+41,13,gold)
      }else{
        diamond(x,y,6,rim)
        for(const a of [-1,1]){
          rect(x-1,y+a*22-6,2,12,rim);rect(x+a*22-6,y-1,12,2,rim)
        }
      }
    }
    if(danger && !on)text('×2',x+46,y-39,14,red,'right')
  }
  if(fx){
    const {tile,line,damage}=fx
    const u=(now-started)/t.effectMs
    if(line.length){
      c.strokeStyle=gold;c.lineWidth=6;c.beginPath()
      for(const n of line)c.lineTo(px(n),py(n))
      c.stroke()
    }
    const x=px(tile),y=py(tile)
    ring(x,y,12+u*40,white,3)
    rect(x-58,y-16-u*22,116,32,ink,9)
    text((line.length?'CHAIN ':'')+'−'+damage,x,y-u*22,18,gold)
  }
}
function roster(){
  const s=battle.s
  for(let i=0;i<3;i++){
    const x=13+i*143,active=s.hero===i
    rect(x,0,137,101,active?aqua:'#27475a',12)
    rect(x+2,2,133,97,active?'#143d45':'#10283b',10)
    portrait(c,x+34,39,59,i)
    text(crew[i],x+65,25,17,active?aqua:white,'left')
    text(s.hp[i]?s.hp[i]+' HP':'OUT',x+65,50,15,s.hp[i]?white:red,'left')
    meter(x+11,76,115,s.hp[i]/t.health,active?aqua:'#74aac8')
    if(s.hp[i])button(x,0,137,101,{kind:'hero',index:i})
    if(fx?.target===i && fx.retaliation)text('−'+fx.retaliation,x+110,65,18,red)
  }
  const canHeal=battle.phase==='play' && s.potions>0 && s.hp[s.hero]<t.health
  rect(13,112,173,54,canHeal?'#20475b':'#10283b',12)
  text('Heal +'+t.heal+'   ×'+s.potions,99,139,18,canHeal?aqua:dim)
  if(canHeal)button(13,112,173,54,{kind:'heal'})
  text('LV '+battle.level+'    '+s.xp+' XP    ◆ '+s.gold,202,127,16,gold,'left')
  text('ATK '+battle.power+'   •   Chain +'+battle.bonus,202,152,16,dim,'left')
}

function result(){
  const s=battle.s,loot=battle.phase==='loot',lost=battle.phase==='lost'
  rect(0,0,450,380,ink)
  text(loot?'Choose a relic':lost?'Crew defeated':'Harbour secured',225,38,31,gold,'center',true)
  text(lost?'Try a new formation':('Wave cleared    +'+t.reward+' gold    +'+t.experience+' XP'),225,76,17,white)
  if(loot){
    const buffs=['+'+t.gearPower+' attack','−'+t.armor+' damage taken','+'+t.gearChain+' chain power']
    relics.forEach((name,i)=>{
      const y=100+64*i
      rect(20,y,410,56,'#20475b',10)
      diamond(49,y+28,10,[gold,aqua,red][i])
      text(name,74,y+28,19,white,'left')
      text(buffs[i],412,y+28,16,aqua,'right')
      button(20,y,410,56,{kind:'gear',index:i})
    })
    rect(20,300,410,58,'#142e42',10)
    text('Buy potion    ◆ '+t.price,225,329,18,s.gold>=t.price?gold:dim)
    button(20,300,410,58,{kind:'buy'})
  }else{
    portrait(c,225,163,126,2,lost)
    text(s.chains+' chains   •   '+s.gold+' gold   •   '+s.xp+' XP',225,250,18)
    rect(36,286,378,65,gold,12)
    text('Play again',225,319,23,ink)
    button(36,286,378,65,{kind:'reset'})
  }
}
function draw(){
  hits.length=0
  if(fx && now-started>=t.effectMs)fx=undefined
  rect(0,0,W,H,ink)
  harbour()
  const play=battle.phase==='play'
  const s=battle.s
  const hint=play?'Tap a tile to strike. Line up 3 for a chain.':
    battle.phase==='loot'?'Pick a relic to sail on. All heroes heal +'+t.heal+'.':'Expedition complete'
  text(hint,225,204,19,white)
  text(play?crew[s.hero]+' loses '+battle.incoming+' HP  •  ×2 tiles cost '+(2*battle.incoming)+' HP':
    'Crew level '+battle.level+'    •    '+s.chains+' chains',225,231,16,play?red:aqua)
  c.save();c.translate(wide?450:0,wide?31:248)
  if(play||fx)board()
  else result()
  c.restore()
  c.save();c.translate(0,wide?260:630);roster();c.restore()
}
function measure(){
  wide=host.clientWidth>host.clientHeight*1.12
  W=wide?900:450;H=wide?440:810
  const scale=Math.min(host.clientWidth/W,host.clientHeight/H)
  dpr=Math.min(3,Math.max(1,Math.ceil(scale*devicePixelRatio)))
  return scale
}
class Match extends Phaser.Scene{
  surface!:Phaser.Textures.CanvasTexture
  create(){
    this.surface=this.textures.createCanvas('harbour',W*dpr,H*dpr)!
    c=this.surface.context
    this.add.image(0,0,'harbour').setOrigin(0)
    this.input.on('pointerdown',(p:Phaser.Input.Pointer)=>{
      if(fx)return
      const x=p.x/dpr,y=p.y/dpr
      const hit=hits.find(r=>x>=r.x && x<r.x+r.w && y>=r.y && y<r.y+r.h)
      if(hit){
        fx=battle.act(hit.action)
        started=now
      }
    })
  }
  update(time:number){
    now=time
    if(dirty){
      dirty=false
      const scale=measure()
      this.scale.resize(W*dpr,H*dpr)
      this.surface.setSize(W*dpr,H*dpr)
      c.setTransform(dpr,0,0,dpr,0,0)
      const screen=this.children.getAt(0) as Phaser.GameObjects.Image
      screen.setSizeToFrame()
      this.game.canvas.style.width=W*scale+'px'
      this.game.canvas.style.height=H*scale+'px'
      this.scale.refresh()
    }
    draw()
  }
}
measure()
new Phaser.Game({type:Phaser.CANVAS,width:W*dpr,height:H*dpr,parent:'game',scene:Match,audio:{noAudio:true},banner:false})
new ResizeObserver(()=>{dirty=true}).observe(host)
if(new URLSearchParams(location.search).get('debug')==='1'){
  const pane=new Pane({title:'Tidebound'})
  for(const k of Object.keys(t) as (keyof typeof t)[])pane.addBinding(t,k,{min:1,step:1})
  pane.addButton({title:'Copy JSON'}).on('click',()=>navigator.clipboard.writeText(JSON.stringify(t,null,2)))
}
