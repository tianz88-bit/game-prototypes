import Phaser from 'phaser'
import {Pane} from 'tweakpane'
import t from '../tune.json'
import {Combat,crew,relics,rivals,type Action,type Frame, type Unit, cells, ranges, lines, occupies, alive, vacant, canChain} from './combat'
import {portrait} from './art'
import {VERSION_STAMP} from './version.generated'

const battle=new Combat()
const host=document.getElementById('game')!
const ink='#071827',aqua='#6df2d5',gold='#ffce73',red='#ff8877',white='#fff6dd',dim='#9db9c9'
let c:CanvasRenderingContext2D,wide=false,W=450,H=810,dpr=1,dirty=true
type Input=Action|{kind:"bag"|"help"|"close"}
let modal=""
const queue:Frame[]=[]
let previous:Frame|undefined
let fx:Frame|undefined,started=0,now=0
type Hit={x:number,y:number,w:number,h:number,action:Input}
const hits:Hit[]=[]
function button(x:number,y:number,w:number,h:number,action:Input){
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

const colors=[aqua,'#91c6ff',gold]
const names=['Remedy','Surge','Rations','Revive']
const coord=(i:number)=>'ABC'[i%3]+(1+Math.floor(i/3))
const X=(i:number)=>82+143*(i%3)
const Y=(i:number,home:boolean)=>69+81*(home?Math.floor(i/3):2-Math.floor(i/3))
function pill(x:number,y:number,w:number,h:number,label:string,action:Input,col:string,fg=white,size=18){
  rect(x,y,w,h,col,11);text(label,x+w/2,y+h/2+1,size,fg)
  button(x,y,w,h,action)
}
function caption(u:Unit){
  if(!alive(u))return 'Down'
  const a=u.order
  if(!a)return 'Choose'
  if(a.kind==='guard')return 'Guard'
  if(a.kind==='wait')return 'Wait'
  return (a.kind==='attack'?'Hit ':'Move ')+coord(a.tiles[0])
}
function board(home:boolean){
  const s=fx?.state??battle.s
  const team=home?s.party:s.foes,selected=s.party[s.hero]
  const paths=fx?(home===fx.enemy?fx.lines:[]):home?[]:lines(s.party)
  const other=s.party.filter((_,n)=>n!==s.hero)
  text(home?'YOUR CREW':rivals[s.wave].toUpperCase(),14,14,16,home?aqua:gold,'left')
  const hint=home?'! Locked    ? Possible':paths.length?'CHAIN  ×'+paths.length:'Tap a lit tile to attack'
  text(fx?'':hint,436,14,15,paths.length?gold:dim,'right')
  for(const i of cells){
    const x=X(i),y=Y(i,home)
    const id=team.findIndex(u=>(home||alive(u))&&occupies(u,i)),u=team[id]
    const active=home&&id===s.hero&&!fx
    const targeting=!fx&&!home&&alive(selected)&&ranges[s.hero].includes(i)
    const mark=s.party.flatMap((h,n)=>h.order?.kind===(home?'move':'attack')&&h.order.tiles.includes(i)?[n]:[])
    const danger=home?s.foes.filter(f=>alive(f)&&f.order?.kind==='attack'&&f.order.zone.includes(i)):[]
    const locked=danger.some(f=>f.order!.zone.length===f.order!.tiles.length)
    const threatened=fx?home&&s.foes.some(f=>alive(f)&&f.order?.kind==='attack'&&f.order.tiles.includes(i)):danger.length>0
    const inLine=paths.some(line=>line.includes(i))
    const link=targeting&&canChain(other,i)
    const movable=home&&vacant(team,i)&&alive(selected)
    const edge=inLine||link?gold:threatened?locked||fx?red:'#cea055':active?aqua:mark.length?colors[mark[0]]:targeting?'#5c9dad':'#24455b'
    rect(x-68,y-38,136,76,edge,11)
    rect(x-66,y-36,132,72,threatened?locked||fx?'#492833':'#3a3432':active?'#165258':inLine?'#453a2a':targeting?'#183f52':'#0e2639',10)
    text(coord(i),x-59,y-24,12,dim,'left')
    if(u){
      const armored=u.armor.includes(i-u.pos)
      const hero=home?id:s.wave===2?2:id
      const bob=Math.sin(now*.001*t.pulse+i)*1.5
      if(alive(u)){
        if(u.pos===i){
          const old=(home?previous?.state.party:previous?.state.foes)?.[id]?.pos??i
          if(!fx || old===i)portrait(c,x-13,y-4+bob,56,hero,!home)
        }
        else{
          diamond(x-13,y-3,17,armored?'#a9b9c4':'#f59871')
          diamond(x-13,y-3,12,ink)
          text(armored?'½':'◆',x-13,y-2,18,white)
        }
        if(armored && u.pos===i){
          rect(x-60,y-12,22,24,'#486274',5)
          text('½',x-49,y,17,white)
        }
        text(String(u.hp),x+27,y+3,18,white)
        meter(x-46,y+23,92,u.hp/u.max,home?colors[id]:red)
      }else text('KO',x,y,20,red)
      if(!home && u.pos===i && u.order && u.order.kind!=='attack')
        text(u.order.kind==='guard'?'Guard':u.order.kind==='move'?'Shift':'Idle',x+57,y-24,13,gold,'right')
      if(active)rect(x-65,y-34,5,68,aqua,3)
      if(home&&u.order?.kind==='guard')ring(x-13,y-4,27,aqua,3)
    }else if(!fx && (targeting||movable)){
      ring(x,y,13,edge);diamond(x,y,4,edge)
    }
    if(threatened){
      diamond(x+51,y-21,10,edge)
      text(locked||fx?'!':'?',x+51,y-20,17,ink)
    }
    if(link&&!mark.length)diamond(x-50,y,7,gold)
    if(!fx)mark.forEach((n,j)=>{
      rect(x-62+j*25,y+(u?.armor.includes(i-u.pos)?10:-15),23,24,colors[n],6)
      text(String(n+1),x-51+j*25,y+(u?.armor.includes(i-u.pos)?23:-2),15,ink)
    })
    button(x-68,y-38,136,76,{kind:home?'home':'attack',index:i})
  }
  if(fx && previous){
    const before=home?previous.state.party:previous.state.foes
    team.forEach((unit,i)=>{
      const from=before[i].pos,to=unit.pos
      if(from===to)return
      const p=1-Math.pow(1-Math.min(1,(now-started)/t.effectMs),3)
      const x=X(from)+(X(to)-X(from))*p
      const y=Y(from,home)+(Y(to,home)-Y(from,home))*p
      portrait(c,x-13,y-4-Math.sin(p*Math.PI)*15,56,home?i:s.wave===2?2:i,!home)
    })
  }
  for(const path of paths){
    const [a,,b]=path
    c.strokeStyle=home?red:gold;c.lineWidth=4;c.beginPath()
    c.moveTo(X(a),Y(a,home)+31);c.lineTo(X(b),Y(b,home)+31);c.stroke()
    for(const i of path)diamond(X(i),Y(i,home)+31,5,home?red:gold)
  }
  if(fx&&fx.enemy===home){
    const u=(now-started)/t.effectMs
    for(const i of cells){
      const strikes=fx.hits.filter(hit=>hit.tile===i)
      if(!strikes.length)continue
      const damage=strikes.reduce((sum,h)=>sum+h.amount,0)
      const x=X(i),y=Y(i,home)-u*19
      const col=strikes.some(hit=>hit.chain)?gold:white
      ring(x,y,12+u*32,col)
      rect(x-37,y-16,74,32,ink,9);text(damage?'−'+damage:'Miss',x,y,22,col)
    }
  }
}
function controls(){
  const s=fx?.state??battle.s
  const ready=s.party.every(h=>!alive(h)||h.order),hero=s.party[s.hero]
  const msg=fx?.title??(!alive(hero)?'Open Bag to revive, or select another hero':
    ready?'Ready! Select a hero to revise their order':
    crew[s.hero]+'  •  Target a foe, move or tap self to guard')
  text(msg,225,14,fx?20:16,fx?gold:white)
  s.party.forEach((u,i)=>{
    const x=10+i*144,active=i===s.hero
    rect(x,34,138,67,active?colors[i]:'#29445a',10)
    rect(x+2,36,134,63,active?'#164155':'#10273a',9)
    text((i+1)+'  '+crew[i]+(u.boost?' +':''),x+69,53,16,colors[i])
    text(caption(u),x+69,80,18,u.order?white:dim)
    button(x,34,138,67,{kind:'hero',index:i})
  })
  pill(10,111,91,53,'Bag '+s.stock.reduce((a,b)=>a+b,0),{kind:'bag'},'#215063')
  pill(110,111,91,53,'Clear',{kind:'clear'},'#1d374b')
  const done=s.party.filter(u=>u.order).length
  pill(210,111,226,53,fx?'Resolving…':ready?'ENGAGE  ▶':'Orders   '+done+' / '+s.party.filter(alive).length,{kind:'engage'},ready?gold:'#233b50',ready?ink:dim,19)
}

function overlay(){
  const s=battle.s,hero=s.party[s.hero],id=s.hero,phase=battle.phase
  hits.length=0
  rect(0,0,W,H,'#020b16de')
  c.save();c.translate((W-450)/2,(H-490)/2)
  rect(7,5,436,480,'#214659',20);rect(9,7,432,476,ink,18)
  if(modal==='help'){
    text('Plan the tide',225,44,30,gold,'center',true)
    const tips=[
      'Select a crew card to change an order.',
      'Tap a lit enemy tile to strike that spot.',
      'Tap a free crew tile to dodge, or your own',
      'tile to guard and break an incoming line.',
      'Line up 3 targets this round for a chain.',
      'Rows, columns and diagonals all count.',
      '! means locked.  ? marks a possible hit.',
      'Moves resolve first, then guards, then',
      'crew attacks. Surviving enemies hit last.',
      'Linked boss tiles share HP.  ½ is armor.',
      'Keep supplies above zero. Use Bag to refill.'
    ]
    tips.forEach((line,i)=>text(line,225,90+i*28,17,i===4?aqua:white))
    pill(28,410,394,52,'Back to planning',{kind:'close'},gold,ink)
  }else if(modal==='bag'){
    text(crew[id]+'  •  '+hero.hp+'/'+hero.max+' HP',225,40,25,colors[id])
    text('ATK '+battle.power(id)+'   ×'+battle.multi(id).toFixed(1)+' chain    •    Lv '+battle.level+'    ◆ '+s.gold,225,80,17)
    const allowed=[alive(hero)&&hero.hp<hero.max,alive(hero)&&!hero.boost,s.supply<t.supplies,!alive(hero)]
    const desc=['+'+t.heal+' HP','+'+t.boost+' ATK this round','+'+t.refill+' supplies','Restore '+t.heal+' HP']
    names.forEach((name,i)=>{
      const ok=allowed[i]&&s.stock[i]>0
      pill(25,113+i*70,400,60,name+' ×'+s.stock[i]+'    •    '+desc[i],{kind:'item',index:i},ok?'#235968':'#192d40',ok?white:dim,17)
    })
    pill(25,410,400,52,'Back',{kind:'close'},'#284457')
  }else if(phase==='loot'){
    text('Wave clear',225,42,29,gold,'center',true)
    text('Pick a relic to continue   •   ◆ '+s.gold+'   •   XP '+s.xp,225,79,17)
    const buffs=['+'+t.gearPower+' attack','−'+t.armor+' damage taken','+'+t.gearChain+' chain multiplier']
    relics.forEach((name,i)=>pill(25,106+i*62,400,54,name+'    '+buffs[i],{kind:'gear',index:i},'#214658',white,17))
    text('Restock for '+t.price+' gold each',225,317,16,gold)
    names.forEach((name,i)=>pill(25+i%2*205,340+Math.floor(i/2)*62,195,52,name+' ×'+s.stock[i],{kind:'buy',index:i},'#172f45',s.gold>=t.price?aqua:dim))
  }else{
    const won=phase==='won'
    text(won?'Harbour secured':s.supply?'Crew defeated':'Out of supplies',225,73,32,gold,'center',true)
    portrait(c,225,187,150,2,!won)
    text(s.chains+' chains    •    '+s.gold+' gold    •    '+s.xp+' XP',225,302,20)
    pill(32,383,386,65,'Play again',{kind:'reset'},gold,ink,23)
  }
  c.restore()
}
function draw(){
  hits.length=0
  if(fx && now-started>=t.effectMs){previous=fx;fx=queue.shift();started=now}
  const s=fx?.state??battle.s
  rect(0,0,W,H,ink)
  rect(0,0,W,62,'#112c40')
  text(VERSION_STAMP,13,9,10,dim,'left')
  text('TIDEBOUND',12,35,22,gold,'left',true)
  text('Wave '+(s.wave+1)+' / 3',W/2,21,16,white)
  text('Round '+s.turn,W/2,43,15,dim)
  text('SUPPLY',W-110,20,13,dim)
  text(s.supply+' / '+t.supplies,W-110,42,19,s.supply<=3?red:aqua)
  pill(W-58,8,47,46,'?',{kind:'help'},'#255065',white,22)
  c.save();c.translate(wide?450:0,67);board(false);c.restore()
  c.save();c.translate(0,wide?67:341);board(true);c.restore()
  c.save();c.translate((W-450)/2,wide?344:619);controls();c.restore()
  if(fx && fx.hits.length){
    const p=Math.min(1,(now-started)/t.effectMs)
    const point=(home:boolean,i:number)=>[X(i)+(wide&&!home?450:0),Y(i,home)+(wide||!home?67:341)]
    for(const actor of fx.enemy?s.foes:s.party){
      if(!actor.hp||actor.order?.kind!=='attack')continue
      const [x,y]=point(!fx.enemy,actor.pos)
      for(const tile of actor.order.tiles){
        const [tx,ty]=point(fx.enemy,tile)
        c.save()
        c.globalAlpha=1-p
        const col=fx.enemy?red:aqua
        c.strokeStyle=col;c.lineWidth=3;c.beginPath()
        c.moveTo(x,y);c.lineTo(tx,ty);c.stroke()
        diamond(x+(tx-x)*p,y+(ty-y)*p,7,white)
        c.restore()
      }
    }
  }
  if(!fx && (modal||battle.phase!=='play'))overlay()
}
function dispatch(action:Input){
  if(action.kind==='bag'||action.kind==='help'){modal=action.kind;return}
  if(action.kind==='close'){modal='';return}
  if(action.kind==='item'){
    const before=battle.s.stock[action.index]
    battle.act(action)
    if(battle.s.stock[action.index]<before)modal=''
    return
  }
  queue.push(...battle.act(action as Action))
  previous=undefined
  fx=queue.shift()
  started=now
}
function measure(){
  wide=host.clientWidth>host.clientHeight*1.12
  W=wide?900:450;H=wide?518:795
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
        dispatch(hit.action)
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
  for(const k of Object.keys(t) as (keyof typeof t)[])pane.addBinding(t,k,t[k]<1?{min:0,max:1,step:.01}:{min:1,step:Number.isInteger(t[k])?1:.05})
  pane.addButton({title:'Copy JSON'}).on('click',()=>navigator.clipboard.writeText(JSON.stringify(t,null,2)))
}
