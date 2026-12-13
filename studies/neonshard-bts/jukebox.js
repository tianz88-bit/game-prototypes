import * as T from 'three'
import {fronts} from '../neonshard-cards/cards.js'
import './jukebox.css'

export const deck=new T.Vector3(-2.48,1.36,7.82)
const discs=[
 [false,'夏行き急行','8:17 • Express to Summer','Gemma, Ginni & D. Seeker','2:50','#70f7ed',[['Gemma',51,20],['Ginni',36,21],['D. Seeker',65,35]]],
 [true,'明日を忘れても','Even If I Forget Tomorrow','G.P. Tee & Claudia','4:09','#ffb27f',[['G.P. Tee',33,19],['Claudia',48,11]]],
 ['M','すり抜ける','Slip Through','Myuse','2:52','#d6a0ff',[['Myuse',61,28]]],
 ['R','重力のせい','Blame Gravity','Roxxy','2:54','#ff7397',[['Roxxy',85,14]]],
 ['K','月の数え方','How to Count Moons','Kimi','3:02','#92bcff',[['Kimi',50,25]]],
 ['D','一拍早い','One Beat Early','Cid','2:11','#52f6ff',[['Cid',50,26]]]
]
export function buildJukebox(scene,walls,paint){
 const g=new T.Group()
 scene.add(g);g.position.set(deck.x,0,deck.z);g.rotation.y=.89
 walls.push([deck.x,deck.z,1.36,1.36])
 function add(geo,x,y,z,color,map){
   const m=new T.Mesh(geo,new T.MeshBasicMaterial({color,map:map||null}))
   m.position.set(x,y,z);g.add(m);return m
 }
 const box=(x,y,z,w,h,d,c)=>add(new T.BoxGeometry(w,h,d),x,y,z,c)
 box(0,.69,0,1.25,1.38,.72,0x211730)
 add(new T.CylinderGeometry(.625,.625,.72,36),0,1.38,0,0x211730).rotation.x=Math.PI/2
 for(const [r,c] of [[.59,0xff557f],[.534,0xffd090],[.487,0x69faf0]]){
   add(new T.TorusGeometry(r,.018,6,32,Math.PI),0,1.38,.375,c)
   for(const s of [-1,1])box(s*r,.746,.375,.033,1.27,.032,c)
 }
 const label=paint(512,128,c=>{
   c.fillStyle='#230d2d';c.fillRect(0,0,512,128)
   c.fillStyle='#ffe4aa';c.font='italic 900 88px Arial';c.textAlign='center';c.fillText('JUKEBOX',256,97)
 })
 add(new T.PlaneGeometry(.94,.235),0,.948,.397,0xffffff,label)
 const cd=add(new T.RingGeometry(.065,.36,64),0,1.425,.385,0xffffff)
 const colors=[],pos=cd.geometry.attributes.position
 for(let i=0;i<pos.count;i++)colors.push(...new T.Color().setHSL((Math.atan2(pos.getY(i),pos.getX(i))/Math.PI+1)%1,.85,.69).toArray())
 cd.geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));cd.material.vertexColors=true
 for(let i=-6;i<=6;i++)box(i*.066,.415,.38,.024,.47,.033,0x655279)
 for(let i=-4;i<=4;i++)box(i*.095,.735,.41,.075,.055,.06,i%2?0xff758d:0x73fbed)
 box(0,.07,0,1.3,.14,.8,0x483553)
 return t=>{cd.rotation.z=t*.85}
}

export function browse(play,exit){
 const d=document.createElement('dialog')
 d.id='changer';d.setAttribute('aria-label','Live CD jukebox')
 d.innerHTML='<div class="jbTop"><b>NEONSHARD  //  CD-09</b><button aria-label="Close jukebox">✕</button></div><div class="rack"></div><div class="readout" aria-live="polite"><div></div><strong></strong><span></span></div><div class="keys"><button aria-label="Previous disc">◀◀</button><button>▶　Play show</button><button aria-label="Next disc">▶▶</button></div><div class="hint">SWIPE　/　SCROLL　/　← →</div>'
 document.body.append(d)
 const rack=d.querySelector('.rack'),[close,prev,start,next]=d.querySelectorAll('button')
 const [info,title,cast]=d.querySelector('.readout').children
 let index=0,down=null,last=0
 const cds=discs.map(([,jp,en,, ,color,art],i)=>{
   const el=document.createElement('button')
   el.className='compact';el.setAttribute('aria-label',en)
   el.style.setProperty('--ink',color)
   for(const [name,x,y] of art){
     const img=document.createElement('i')
     img.style.backgroundImage='url("'+Object.entries(fronts).find(([key])=>key.startsWith(name+' -'))[1]+'")'
     img.style.backgroundPosition=x+'% '+y+'%'
     el.append(img)
   }
   el.insertAdjacentHTML('beforeend','<b>'+jp+'</b><em>NS • 00'+(i+1)+'</em>')
   el.onclick=()=>{if(!dragged)i===index?start.click():select(i)}
   rack.append(el);return el
 })
 function select(n){
   index=(n+cds.length)%cds.length
   const [,,en,who,time,color]=discs[index]
   d.style.setProperty('--lit',color)
   info.textContent='DISC 0'+(index+1)+' / 0'+cds.length+'     ◉  STEREO     '+time
   title.textContent=en;cast.textContent=who
   cds.forEach((el,i)=>{
     const offset=(i-index+cds.length+3)%cds.length-3
     el.style.setProperty('--offset',Math.sign(offset))
     el.hidden=Math.abs(offset)>1
     el.classList.toggle('current',!offset)
     el.setAttribute('aria-pressed',String(!offset))
   })
 }
 prev.onclick=()=>select(index-1);next.onclick=()=>select(index+1)
 start.onclick=()=>{d.close();play(discs[index][0])}
 close.onclick=()=>{d.close();exit()}
 d.oncancel=e=>{e.preventDefault();close.click()}
 d.onkeydown=e=>{
   e.stopPropagation()
   if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();select(index+(e.key==='ArrowLeft'?-1:1))}
 }
 d.onwheel=e=>{
   e.preventDefault()
   const delta=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY
   if(delta&&performance.now()-last>245){select(index+Math.sign(delta));last=performance.now()}
 }
 let dragged=false
 rack.onkeydown=()=>{dragged=false}
 rack.onpointerdown=e=>{down=e.clientX;dragged=false;e.target.setPointerCapture(e.pointerId)}
 rack.onpointerup=e=>{
   if(down!==null&&Math.abs(e.clientX-down)>26){dragged=true;select(index+Math.sign(down-e.clientX))}
   down=null
 }
 rack.onpointercancel=()=>{down=null}
 return ()=>{select(index);d.showModal();start.focus()}
}
