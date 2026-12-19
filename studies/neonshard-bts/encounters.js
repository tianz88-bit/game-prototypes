import {cast} from './cast.js'
import {dialogue} from './dialogue.js'
import './memories.css'

const actions=[
 ['Share noodles','はい、あーん！','Here, try a bite!','Midnight snack'],
 ['Feed the cat','声を落として。やっと来た。','Easy. She finally came over.','A soft spot'],
 ['Take coffee','熱いから、気をつけて。','Careful. I just poured it.','Off duty'],
 ['Listen together','電車の音、聞こえる？','Hear the train under that high note?','Field recording'],
 ['Step into the field','ここだけ、雨が降らない。','See? The rain stops here.','Borrowed second'],
 ['Call the coin','表？　裏？','Heads or tails?','Against gravity'],
 ['Touch the moon','水面を見て。','Look down. The sky is under our feet.','Second sky'],
 ['Race Cid','合図でタップ！','Tap on GO!','Quick draw'],
 ['Pose for Ginni','三、二、一、笑って！','Three, two, one… smile!','Caught on film']
]
const stories=[
 ['Delete that!', [8,'撮れた！','Got it!'],[0,'ちょっと、口に麺が！','Wait, I still had noodles in my mouth!'],[8,'一枚だけ残すね。','I’m keeping just one.']],
 ['Classified',[2,'ミルク、おかわり？','More milk, Captain Whiskers?'],[1,'その名前、誰から聞いた？','Who told you that name?'],[2,'君の無線、入ってたわ。','You left your radio on.']],
 ['House rules',[7,'勝ったら一曲選ばせて。','If I win, I pick the next song.'],[5,'落ちてきたらね。','Sure. When the coin lands.'],[7,'浮かせるの禁止！','No levitating it!']],
 ['The sound of stillness',[3,'雨を止めて。あと四拍。','Hold the rain for four more beats.'],[4,'……今。','…Now.'],[3,'静けさにも音がある。','Even silence has a sound.']],
 ['Last train',[6,'窓の月が動き出した。','The moon in the window just started moving.'],[2,'乗らなくていいの？','Aren’t you getting on?'],[6,'今夜はここで見送るわ。','Tonight I’ll watch it leave.']]
]
const links=[0,1,1,3,3,2,4,2,0]
const urls=import.meta.glob(['./art/memories/*.webp','./art/acting/*.webp'],{eager:true,query:'?url',import:'default'})
const $=s=>document.querySelector(s)

export function encounters(people,ambience,sound,print,shots){
 const action=$('#act'),story=$('#story'),choice=$('#answer'),album=$('#memories'),grid=$('#collection')
 let seen=new Set(),images={}
 try{seen=new Set(JSON.parse(localStorage.getItem('ns-stories')||'[]'));images=JSON.parse(localStorage.getItem('ns-snaps')||'{}')||{}}catch{}
 let now=0,busy=null,nearest=-1,ready=0,returnAt=0
 function unlock(key){
   if(seen.has(key))return
   seen.add(key)
   try{localStorage.setItem('ns-stories',JSON.stringify([...seen]))}catch{}
   $('#kept').textContent='✦  Memory saved  /  '+(key<9?actions[key][3]:stories[key-9][0])
   $('#kept').hidden=false;returnAt=now+2.6
 }
 function record(i,canvas){
   if(i<0)return
   const c=document.createElement('canvas')
   c.width=284;c.height=Math.round(284*Math.min(2,canvas.height/canvas.width))
   c.getContext('2d').drawImage(canvas,0,0,c.width,c.height)
   images[i]=c.toDataURL('image/jpeg',.78)
   try{localStorage.setItem('ns-snaps',JSON.stringify(images))}catch{}
 }
 function open(){
   grid.replaceChildren()
   const visit=document.createElement('h3');visit.textContent='Visit a cast member';grid.append(visit)
   cast.forEach(([name],i)=>{
     const b=document.createElement('button');b.className='visit';b.textContent=name
     b.onclick=()=>{album.close();$('#walk').click();window.dispatchEvent(new CustomEvent('visit-cast',{detail:i}))}
     grid.append(b)
   })
   const total=seen.size+shots.size
   $('#count').textContent=total+' / 23'
   for(const [title,list] of [['Street encounters',actions.map((a,i)=>[a[3],i,seen.has(i),a[0]])],['Overheard',stories.map((a,i)=>[a[0],a[1][0],seen.has(9+i),a.slice(1,3).map(l=>cast[l[0]][0]).join(' + ')])],['Contact sheet',cast.map(([name],i)=>[name,i,shots.has(i),'Photo / '+name])]]){
     const heading=document.createElement('h3');heading.textContent=title==='Street encounters'?'Street encounters · Maid collection':title==='Contact sheet'?'Photo rewards · Elemental heroes':title;grid.append(heading)
     list.forEach(([label,i,got,hint],k)=>{
       const tile=document.createElement('button'),img=new Image(),caption=document.createElement('span')
       const photo=title==='Contact sheet'
       img.src=photo&&images[i]||urls['./art/memories/'+(photo?9+i:i)+'.webp']
       caption.textContent=got?label:hint;tile.disabled=!got;tile.append(img,caption)
       tile.onclick=()=>{
         if(title==='Overheard'){album.close();$('#walk').click();runStory(k);return}
         $('#print img').src=photo?urls['./art/memories/'+(9+i)+'.webp']:img.src;$('#print b').textContent=photo?label+' / Elemental Heroes':cast[i][0]+' / '+label;const flip=$('#flipPrint')
         flip.hidden=!photo||!images[i];flip.textContent='See my photo'
         flip.onclick=()=>{
           const own=flip.textContent==='See my photo'
           $('#print img').src=own?images[i]:urls['./art/memories/'+(9+i)+'.webp']
           $('#print b').textContent=label+(own?' / My photo':' / Elemental Heroes')
           flip.textContent=own?'See artwork':'See my photo'
         }
         $('#print').showModal()
       };grid.append(tile)
     })
   }
   album.showModal()
 }
 $('#book').onclick=open
 for(const el of [album,$('#print')])el.querySelector('button').onclick=()=>el.close()
 function line(i,jp,en){print(i,jp,en);people[i].userData.actAt=now}
 function finish(){choice.hidden=true;choice.replaceChildren();busy=null;$('#exchange').hidden=true;$('#exchange').replaceChildren()}
 function buttons(entries){
   choice.replaceChildren();choice.hidden=false
   for(const [text,fn] of entries){
     const b=document.createElement('button');b.textContent=text;b.onclick=()=>{choice.hidden=true;fn()};choice.append(b)
   }
 }
 function runStory(k){
   finish()
   window.dispatchEvent(new Event('suspend-walk'))
   busy={k,start:now,until:now+9,part:-1};action.hidden=story.hidden=true
   const el=$('#exchange');el.hidden=false
   for(const [id] of stories[k].slice(1,3)){
     const img=new Image();img.src=urls['./art/acting/'+id+'-1.webp'];img.alt=cast[id][0];img.style.setProperty('--crop',[.82,1,1,1,.62,1,1,.91,1][id]);el.append(img)
   }
   if(k===4)ambience.depart(now)
 }
 story.onclick=()=>{if(nearest>=0)runStory(links[nearest])}
 action.onclick=()=>{
   const i=nearest
   if(i<0||busy)return
   const [,jp,en]=actions[i]
   busy={i,start:now,until:now+4.1}
   action.hidden=story.hidden=true
   line(i,jp,en)
   if(i===3){ambience.depart(now);sound.sample()}
   if(i===5){
     busy.until=now+9
     buttons(['Heads','Tails'].map((s,j)=>[s,()=>{
       const win=Math.random()<.5
       busy.flip=now;busy.until=now+3.3
       line(i,win?'……当たり。':'残念。もう一回？',(win?s:j?'Heads':'Tails')+(win?'! You called it.':'! Try again?'));unlock(i)
     }]))
   }else if(i===7){
     const go=performance.now()+1700+Math.random()*1800
     busy.until=now+7;busy.go=go
     buttons([['Wait…',()=>{
       const ms=busy.shown===undefined?-1:Math.round(performance.now()-busy.shown)
       busy.until=now+2.7;busy.go=0;busy.success=ms>=0
       if(ms>=0){unlock(i);line(i,ms<330?'速い！':'もう一回！',ms+' ms · '+(ms<330?'You beat me!':'Rematch?'))}
       else line(i,'早すぎ！','False start! Try again.')
     }]])
   }else unlock(i)
 }
 function cancel(){finish();story.hidden=action.hidden=$('#kept').hidden=true;nearest=-1}
 function tick(t,near,free){
   now=t
   if(near!==nearest){nearest=near;ready=t+.22}
   if(t>=returnAt)$('#kept').hidden=true
   if(busy){
     if(busy.go&&!busy.shown&&performance.now()>=busy.go){busy.shown=performance.now();choice.firstChild.textContent='GO!'}
     if(busy.k!==undefined){
       const part=Math.min(2,Math.floor((t-busy.start)/3))
       if(part!==busy.part){
         busy.part=part
         const l=stories[busy.k][1+part];line(...l)
         for(const img of $('#exchange').children)img.classList.toggle('speaking',img.alt===cast[l[0]][0])
         if(part===2)unlock(9+busy.k)
       }
     }
     if(t>=busy.until)finish()
   }
   const on=free&&near>=0&&near<9&&!busy&&now>=ready
   action.hidden=story.hidden=!on
   if(on){
     action.textContent=actions[near][0]
     story.textContent='◈  '+stories[links[near]][0]
   }
   return busy
 }
 return {tick,record,cancel,active:()=>busy}
}
