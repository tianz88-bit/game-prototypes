import {warm,foil,stopFoil} from './arcadeFoil.js'
import {sceneCut} from './sceneCut.js'
import {cue,unlock,toggleSound,soundLabel} from './clashAudio.js'
import '@fontsource/tomorrow/latin-800-italic.css'
import '@fontsource/tomorrow/latin-800.css'
import '@fontsource/barlow-semi-condensed/latin-600.css'
const portraits=import.meta.glob('./rivals/*.webp',{eager:true,query:'?url',import:'default'})
const rivalArt=id=>portraits['./rivals/'+id+'.webp']
import {fronts,reverse} from '../neonshard-cards/cards.js'
import {rifflePose} from '../neonshard-cards/riffle.js'
import {castCards,rivals,deal,resolve,choose,margin} from './clash.js'
import './arcade.css'

const images=castCards.map(([name])=>Object.entries(fronts).find(([title])=>title.startsWith(name==='Tee'?'G.P. Tee':name))[1])
const reduced={matches:matchMedia('(prefers-reduced-motion: reduce)').matches}
try{const v=localStorage.getItem('clash-fx');if(v!==null)reduced.matches=v==='lite'}catch{}
const fxLabel=()=>reduced.matches?'FX lite':'FX full'
const key='neonshard.signal-clash.1'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const digits=n=>String(n).padStart(4,'0')
const rules=`<h2>How to play</h2>
<p>Take turns placing four cards each. The centre starts neutral. Control more tiles after eight plays to win.</p>
<p>Pick a card, then tap an empty socket. Compare touching numbers up, right, down and left. A higher number takes the neighbouring tile. Equal numbers hold.</p>
<p><b>Resonance</b> · Each captured card attacks its new neighbours using its printed numbers. Abilities apply only on placement, except Myuse, who stops a chain when captured.</p>
<p>Each deal rolls 20 points per card. Both hands are visible. Your placement preview includes chains.</p>
<p>A win banks 100 per tile held plus 25 per capture, multiplied by difficulty (×1 to ×4). A draw, defeat or forfeit ends your streak.</p>`
function card(c){
 const [name,power,desc]=castCards[c.id]
 return `<span class="ccard${c.id===1?' mirrorBreak':''}" style="background-image:url('${images[c.id]}')" title="${name} · ${power} — ${desc}">${c.s.map((v,i)=>'<i class="edge e'+i+'">'+v+'</i>').join('')}<em>${name}</em></span>`
}
function label(c){
 return castCards[c.id][0]+', top right bottom left '+c.s.join(' ')
}
export function arcade(leave){
 const ui=document.createElement('section')
 ui.id='clash';ui.hidden=true;ui.setAttribute('aria-label','Signal Clash')
 document.body.append(ui)
 const $=s=>ui.querySelector(s)
 let level=0,state,selected=0,busy=false,token=0,flips=0,last='',record={best:0,wins:0,streak:0,longest:0},saved=true
 function load(){
   try{const data=JSON.parse(localStorage.getItem(key))
     for(const k of Object.keys(record))if(Number.isSafeInteger(data?.[k])&&data[k]>=0)record[k]=data[k]
   }catch{saved=false}
 }
 function save(){try{localStorage.setItem(key,JSON.stringify(record))}catch{saved=false}}
 function ribbon(){
   return `<div class="records"><span>HI-SCORE <b>${digits(record.best)}</b></span><span>WINS <b>${record.wins}</b></span><span>STREAK <b>${record.streak}</b></span><span>BEST RUN <b>${record.longest}</b></span></div>${saved?'':'<div>Storage unavailable · session only</div>'}`
 }
 function shell(content){
   ui.innerHTML=`<div class="cabBar"><div class="mark">SIGNAL <span>CLASH</span></div><button data-do="motion" title="Toggle full or reduced card motion">${fxLabel()}</button><button data-do="sound">${soundLabel()}</button><button data-do="help">Rules</button><button data-do="exit">Exit</button></div>${content}<div class="veil" hidden></div>`
 }
 function overlay(content){
   const v=$('.veil');v.hidden=false
   v.innerHTML='<div class="clashPanel">'+content+'</div>'
   v.querySelector('button')?.focus({preventScroll:true})
 }
 function lobby(){
   state=null;token++;load()
   shell(`<div class="lobby"><div class="sc-label">NEONSHARD　 /　 ARCADE 01</div>
     <h2>Select rival</h2>${ribbon()}
     <div class="rivals">${rivals.map(([id,diff,text],i)=>`<button data-rival="${i}" style="--art:url('${rivalArt(id)}')"><strong>${castCards[id][0]}</strong><b>${diff} · ×${i+1}</b><span>${text}</span></button>`).join('')}</div>
     <p>Four cards each. Capture adjacent cards with higher edges. Own the most tiles to win.</p>
     <div class="sc-label">9 CARDS　 /　 RANDOM STATS　 /　 LOCAL RECORDS</div></div>`)
 }
 function highlight(i){
   if(state.turn!==1||busy||state.board[i])return
   clearPreview()
   const result=resolve(state,selected,i)
   stats($('[data-hand][aria-pressed="true"]'),state.hands[1][selected],result.boosts)
   for(const f of result.flips)$('[data-cell="'+f.i+'"]').classList.add('target')
   $('[data-cell="'+i+'"]').classList.add('aim')
   $('.tip').textContent=result.flips.length?'Capture '+result.flips.map(f=>castCards[state.board[f.i].id][0]).join(' → '):'Place here · no capture'
 }
 function clearPreview(){
   for(const e of ui.querySelectorAll('.target,.aim'))e.classList.remove('target','aim')
   if(state?.hands[1][selected]&&$('[data-hand][aria-pressed="true"]'))stats($('[data-hand][aria-pressed="true"]'),state.hands[1][selected])
   if($('.tip'))$('.tip').textContent=last
 }
 function render(){
   const {hands,turn,board}=state
   const count=s=>board.filter(c=>c?.owner===s).length
   const hand=hands[1],rival=castCards[rivals[level][0]][0]
   const active=hand[selected]
   const canPlay=!busy&&turn===1
   const a=active?castCards[active.id]:null
   const rack=(cards,mine)=>cards.map((c,i)=>`<button data-hand="${mine?1:-1}" data-i="${i}" aria-label="${label(c)}" aria-pressed="${mine&&i===selected}" style="--delay:${i*65}ms">${card(c)}</button>`).join('')
   $('.arena').innerHTML=`
    <div class="portrait foe"><div style="background-image:var(--rival)"></div><b>${rival} · ${rivals[level][1]}</b>${rivals[level][2]}</div>
    ${active?`<div class="portrait player"><div class="activeArt" style="background-image:url('${images[active.id]}')"></div><b>${a[0]} · ${a[1]}</b>${a[2]}</div>`:''}
    <div class="actionText" aria-live="polite" hidden></div><div class="score"><span>YOU　${count(1)}</span><b>${canPlay?'Your move':turn===-1?'Rival turn':'Resolving…'}</b><span>${rival}　${count(-1)}</span></div>
    <div class="rack rivalHand">${rack(hands[-1],false)}</div>
    <div class="grid">${board.map((c,i)=>c?`<button class="tile" data-owner="${c.owner}" data-cell="${i}" aria-label="${label(c)}, ${c.owner>0?'yours':c.owner<0?'rival':'neutral'}">${card(c)}</button>`:
    `<button class="socket" data-cell="${i}" aria-label="Place at row ${1+Math.floor(i/3)}, column ${1+i%3}" ${canPlay?'':'disabled'}><span>${canPlay?'+':'·'}</span>${canPlay?'<b>'+('+ '+resolve(state,selected,i).flips.length)+'</b>':''}</button>`).join('')}</div>
    <div class="tip" aria-live="polite">${last}</div>
    <div class="rack mine">${rack(hand,true)}</div>
    <div class="turnCount">Turn ${Math.min(8,board.filter(Boolean).length)} / 8</div><div class="power">${a?`<b>${a[0]} · ${a[1]}</b>　${a[2]}`:'Final signal…'}</div>`
   if(active&&canPlay)foil($('.activeArt')?.offsetWidth?$('.activeArt'):$('.mine [aria-pressed=true] .ccard'),images[active.id])
 }
 function detail(c){
   const [name,power,desc]=castCards[c.id]
   overlay(`<div class="large">${card(c)}</div><h2>${name}</h2><b>${power}</b><p>${desc}</p><button data-do="resume">Back to game</button>`)
   foil($('.large .ccard'),images[c.id],0,true);cue('pick')
 }
 function finish(){
   const diff=margin(state.board),won=diff>0,held=state.board.filter(c=>c?.owner===1).length
   const score=won?(held*100+flips*25)*(level+1):0
   const high=score>record.best
   record.best=Math.max(score,record.best);record.wins+=+won
   record.streak=won?record.streak+1:0;record.longest=Math.max(record.longest,record.streak)
   save();state=null;cue(won?'win':'lose')
   overlay(`<div class="sc-label">${high?'NEW HIGH SCORE':'MATCH COMPLETE'}</div><h2>${won?'Victory':diff?'Defeat':'Draw'} · ${held} – ${held-diff}</h2>
    <p>${held} tiles held　 /　 ${flips} captured　 /　 ${digits(score)} pts</p>${ribbon()}
    <button class="go" data-do="rematch">Rematch</button> <button data-do="lobby">Change rival</button>`)
 }
 function stats(node,c,boosts){
   node.querySelectorAll('.edge').forEach((el,i)=>{
     const bonus=boosts?.[i]||0
     el.classList.toggle('raised',!!bonus)
     el.innerHTML=bonus? (c.s[i]+bonus)+'<small>+'+bonus+'</small>':c.s[i]
   })
 }
 function flare(node,side){
   if(reduced.matches)return
   const burst=document.createElement('div')
   burst.className='burst';burst.dataset.owner=side
   node.append(burst)
   burst.animate([{opacity:1,transform:'scale(.76)'},{opacity:0,transform:'scale(1.5)'}],410).onfinish=()=>burst.remove()
 }
 function announce(text,hint,side){
   const msg=$('.actionText')
   msg.dataset.owner=side
   msg.innerHTML='<small>'+hint+'</small>'+text
   msg.hidden=false
   if(!reduced.matches)msg.animate([{transform:'translateX(-25px)',opacity:0},{transform:'none',opacity:1}],150)
 }
 async function play(index,tile){
   const id=token,side=state.turn,c=state.hands[side][index]
   busy=true
   const next=resolve(state,index,tile),power=next.effects.includes(c.id)
   const origin=$('[data-hand="'+side+'"][data-i="'+index+'"]')
   const from=origin.getBoundingClientRect()
   origin.style.visibility='hidden'
   clearPreview()
   const dest=$('[data-cell="'+tile+'"]'),to=dest.getBoundingClientRect()
   const grid=$('.grid').getBoundingClientRect()
   const float=document.createElement('div')
   float.className='fly';float.dataset.owner=side
   float.innerHTML=card(c)
   $('.arena').append(float)
   const width=Math.min(innerHeight*.24,innerWidth*.43),height=width*1.5
   const x=grid.x+grid.width/2-width/2,y=grid.y+grid.height/2-height/2
   Object.assign(float.style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px'})
   const at=r=>'translate('+(r.x+r.width/2-x-width/2)+'px,'+(r.y+r.height/2-y-height/2)+'px) scale('+r.width/width+','+r.height/height+')'
   const duration=reduced.matches?power?920:360:power?1420:780
   const face=float.querySelector('.ccard')
   $('.score b').textContent=side===1?'Your play':'Rival play'
   $('.tip').textContent=castCards[c.id][0]+' · '+(power?castCards[c.id][2]:'Deploying')
   $('.arena').classList.add('casting')
   cue('lift')
   foil(face,images[c.id],duration,power)
   if(!reduced.matches)float.animate([
     {transform:at(from)+' rotateZ('+side*8+'deg)',offset:0,easing:'cubic-bezier(.16,.78,.22,1)'},
     {transform:'perspective(750px) rotateY(-14deg) rotateX(6deg) scale(1.04)',offset:.31},
     {transform:'perspective(750px) rotateY(9deg) translateY(-5px)',offset:.76,easing:'cubic-bezier(.65,0,.92,.48)'},
     {transform:at(to),offset:1}],{duration,fill:'forwards'})
   const rise=Math.round(duration*.24)
   await delay(rise,id)
   if(id!==token)return
   if(power){
     stats(face,c,next.boosts)
     announce(castCards[c.id][1],castCards[c.id][0]+' / Ability',side)
     cue('skill')
   }
   await delay(duration-rise,id)
   if(id!==token)return
   float.remove();stopFoil()
   state.board[tile]=next.board[tile];state.hands=next.hands
   if(side===1){flips+=next.flips.length;selected=0}
   last=(side===1?'You':'Rival')+' played '+castCards[c.id][0]+(power?' · '+castCards[c.id][1]:'')
   render()
   $('.arena').classList.remove('casting')
   const placed=$('[data-cell="'+tile+'"]')
   stats(placed,c,next.boosts)
   flare(placed,side);cue('land')
   await delay(power?420:180,id)
   if(id!==token)return
   for(const [n,f] of next.flips.entries()){
     const src=$('[data-cell="'+f.pos+'"]'),target=$('[data-cell="'+f.i+'"]')
     const caught=next.board[f.i],name=castCards[caught.id][0]
     const isChain=f.pos!==tile
     announce(isChain?'Chain ×'+(n+1):n?'Capture ×'+(n+1):'Capture',name+' / '+f.a+(f.boost?' + '+f.boost:'')+' > '+f.b,side)
     $('.tip').textContent=castCards[next.board[f.pos].id][0]+' → '+name
     const speed=reduced.matches?400:Math.max(430,710-n*59)
     src.classList.add('emitting')
     target.classList.add('turnover')
     target.querySelector('.ccard').insertAdjacentHTML('afterend','<span class="backFace" style="background-image:url('+reverse+')"></span>')
     cue('flip',n)
     if(!reduced.matches)target.animate([
       {transform:'rotateY(0deg)'},{transform:'translateZ(80px) translateY(-9px) rotateY(18deg)',offset:.23},
       {transform:'translateZ(105px) rotateY(180deg)',offset:.47},
       {transform:'translateZ(105px) rotateY(180deg)',offset:.59},
       {transform:'translateZ(38px) rotateY(350deg)',offset:.86},
       {transform:'rotateY(360deg)'}],{duration:speed,easing:'ease-in-out'})
     await delay(speed*.51,id)
     if(id!==token)return
     target.dataset.owner=side
     await delay(speed*.49,id)
     if(id!==token)return
     target.classList.remove('turnover');target.querySelector('.backFace').remove()
     src.classList.remove('emitting')
     cue('link',n);flare(target,side)
     state.board[f.i]=caught
     for(const team of [1,-1])$('.score span:'+(team===1?'first':'last')+'-child').textContent=(team===1?'YOU':castCards[rivals[level][0]][0])+'　'+state.board.filter(k=>k?.owner===team).length
     if(caught.id===4){
       announce('Null Field','Myuse / Chain stopped',side)
       foil(target.querySelector('.ccard'),images[4],850,true);cue('skill')
       await delay(870,id)
       if(id!==token)return
       stopFoil()
     }
   }
   if(next.flips.length)last+=' · '+next.flips.length+' captured'
   await delay(290,id)
   if(token!==id)return
   state=next
   if(!state.board.includes(null)){render();finish();return}
   await turn()
 }
 async function turn(){
   const id=token
   busy=state.turn===-1
   render()
   if(busy){
     await delay(790,id)
     if(id!==token)return
     const {index,tile}=choose(state,level)
     await play(index,tile)
   }
 }

 async function delay(ms,id){
   await wait(ms)
   while(id===token&&!$('.veil').hidden)await wait(90)
 }
 async function start(){
   const id=++token
   state=deal()
   for(const item of [...state.hands[1],...state.hands[-1],state.board[4]])warm(images[item.id])
   cue('deal');busy=true;selected=flips=0;last='Pick a card · +N shows captures'
   ui.style.setProperty('--rival',"url('"+rivalArt(rivals[level][0])+"')")
   shell('<div class="arena" hidden></div><div class="shuffle"></div>')
   if(!reduced.matches){
     const stack=i=>[0,i*.005,i*.022,0,Math.PI,-.07,1]
     for(let i=0;i<9;i++){
       const back=document.createElement('div'),rank=i<5?2*i:2*(i-5)+1,end=(rank+5)%9
       back.style.backgroundImage='url("'+reverse+'")'
       $('.shuffle').append(back)
       back.animate(Array.from({length:61},(_,n)=>{
         const p=rifflePose(n*1.18/60,i,rank,5,4,end,stack(i),stack(end),1)
         return {transform:'translate('+p[0]*100+'%,'+(-p[1]*66)+'%) rotate('+(-p[5])+'rad)',zIndex:Math.round(10+p[2]*50)}
       }),{duration:1180,fill:'forwards'})
     }
     await delay(1210,id)
     if(id!==token)return
   }
   $('.shuffle').remove();$('.arena').hidden=false
   turn()
   if(!reduced.matches)for(const e of ui.querySelectorAll('[data-hand]')){
     e.animate([{opacity:0,transform:'translateY('+(-e.dataset.hand*120)+'%) rotate(-10deg)'},{opacity:1,transform:'none'}],{duration:305,delay:e.dataset.i*60,fill:'backwards'})
   }
 }
 function resume(){
   $('.veil').hidden=true
   if($('.large')){stopFoil();if(state&&!busy)render()}
   $('.veil').replaceChildren()
 }
 function exit(){
   if(state)return overlay('<h2>Leave match?</h2><p>Forfeiting ends your current streak.</p><button data-do="resume">Keep playing</button> <button data-do="quit">Forfeit</button>')
   sceneCut(()=>{token++;stopFoil();ui.hidden=true;ui.replaceChildren();leave()})
 }
 ui.onclick=e=>{
   const b=e.target.closest('button')
   if(!b||b.disabled||(!$('.veil').hidden&&!b.closest('.veil')))return
   unlock()
   const d=b.dataset
   if(d.rival!=null){level=+d.rival;return start()}
   switch(d.do){
     case 'motion':
       reduced.matches=!reduced.matches
       b.textContent=fxLabel();ui.classList.toggle('lite',reduced.matches)
       try{localStorage.setItem('clash-fx',reduced.matches?'lite':'full')}catch{}
       if(!busy&&state)render()
       return
     case 'sound':toggleSound();b.textContent=soundLabel();return
     case 'help':return overlay(rules+'<button data-do="resume">Back</button>')
     case 'exit':return exit()
     case 'quit':record.streak=0;save();state=null;return exit()
     case 'resume':resume();return
     case 'lobby':return lobby()
     case 'rematch':return start()
   }
   if(!state||busy)return
   if(d.cell!=null)return state.board[d.cell]?detail(state.board[d.cell]):play(selected,+d.cell)
   if(d.hand){
     if(+d.hand===1&&+d.i!==selected){cue('pick');selected=+d.i;last='Choose a socket · tap selected card for details';render()}
     else detail(state.hands[d.hand][d.i])
   }
 }
 ui.onpointerover=ui.onfocusin=e=>{
   const b=e.target.closest('.socket')
   if(state&&b&&!b.disabled)highlight(+b.dataset.cell)
 }
 ui.onpointerout=ui.onfocusout=e=>{if(e.target.closest('.socket')&&!busy)clearPreview()}
 addEventListener('keydown',e=>{
   if(ui.hidden||e.key!=='Escape'||e.repeat)return
   if($('.veil').hidden)exit()
   else if($('[data-do="resume"]'))resume()
   else lobby()
 })
 return ()=>{ui.hidden=false;ui.classList.toggle('lite',reduced.matches);lobby()}
}
