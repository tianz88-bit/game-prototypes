import {midnight} from './midnight.js'
import {district} from './district.js'
import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {navigate} from './controls.js'
import {cast,idleSprite} from './cast.js'
import {streetActing} from './streetActing.js'
import {street} from './street.js'

async function boot(){
const canvas=document.querySelector('canvas')
const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
const scene=new T.Scene(),camera=new T.PerspectiveCamera(65,1,.045,85)
camera.position.set(0,1.49,innerWidth/innerHeight<.7?12:10.3)
scene.background=new T.Color(0x33224e)
scene.fog=new T.FogExp2(0x352250,.028)
const walls=[],people=[],glows=[],blocks=[],lit=[]
const pi=Math.PI, half=pi/2, V=T.Vector3
let seed=12345
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
const loader=new T.TextureLoader()
const paths=import.meta.glob('./art/*.webp',{eager:true,query:'?url',import:'default'})
const textures=await Promise.all([...Array(9).keys(),'night','district',...cast.map((_,i)=>'turn'+i),'train'].map(async name=>{
  const map=await loader.loadAsync(paths['./art/'+name+'.webp'])
  map.colorSpace=T.SRGBColorSpace; map.anisotropy=4
  return map
}))
function mesh(geo,mat,x,y,z,angle=0){
  const m=new T.Mesh(geo,mat);m.position.set(x,y,z);m.rotation.y=angle;scene.add(m);return m
}
// Batch static architecture and fixture geometry into two vertex-colour meshes.
function add(g,color,bright=false){
  if(g.index)g=g.toNonIndexed()
  const c=new T.Color(color),n=g.attributes.position.count, a=new Float32Array(n*3)
  for(let i=0;i<n;i++)c.toArray(a,i*3)
  g.setAttribute('color',new T.BufferAttribute(a,3))
  ;(bright?lit:blocks).push(g)
}
function box(x,y,z,w,h,d,c,b=false,angle=0){
  add(new T.BoxGeometry(w,h,d).rotateY(angle).translate(x,y,z),c,b)
}
function drum(x,y,z,r,h,c,top=r,b=false){
  add(new T.CylinderGeometry(top,r,h,12).translate(x,y,z),c,b)
}
function pipe(points,r,c){
  const curve=new T.CatmullRomCurve3(points.map(p=>new V(...p)))
  add(new T.TubeGeometry(curve,14,r,6,false),c)
}
function paint(w,h,fn){
  const cvs=document.createElement('canvas');cvs.width=w;cvs.height=h
  fn(cvs.getContext('2d'),w,h)
  const tex=new T.CanvasTexture(cvs);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;return tex
}
function plane(tex,x,y,z,w,h,a=0,color=0xffffff,extra={}){
  return mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:tex,color,...extra}),x,y,z,a)
}
const soft=paint(128,128,c=>{
  const g=c.createRadialGradient(64,64,0,64,64,64)
  for(const [f,a] of [[0,1],[.18,.6],[.48,.17],[1,0]])g.addColorStop(f,'rgba(255,255,255,'+a+')')
  c.fillStyle=g;c.fillRect(0,0,128,128)
})
function glow(x,y,z,w,h,c,opacity=.38){
  const s=new T.Sprite(new T.SpriteMaterial({map:soft,color:c,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity}))
  s.userData.base=opacity;s.position.set(x,y,z);s.scale.set(w,h,1);scene.add(s);glows.push(s)
}
function shadow(x,z,w,d){
  const blob=plane(soft,x,.012,z,w,d,0,0x05021a,{transparent:true,depthWrite:false,opacity:.98})
  blob.rotation.x=-half
  return blob
}
const steel=0x484667,ink=0x191931,trim=0x777299,pink=0xff298a,mint=0x28fff6,amber=0xff8335

function panel(id,x,y,z,w,h,a,tint){
  const atlas=textures[id<4?9:10]; id%=4
  const g=new T.PlaneGeometry(w,h),uv=g.attributes.uv
  for(let i=0;i<4;i++)uv.setXY(i,(id%2)*.5+.004+.492*uv.getX(i),(id<2?.5:0)+.006+.488*uv.getY(i))
  mesh(g,new T.MeshBasicMaterial({map:atlas,color:tint}),x,y,z,a)
}
const city=paint(768,1024,(c,w,h)=>{
  c.fillStyle='#15132a';c.fillRect(0,0,w,h)
  for(let y=0;y<h;y+=128)for(let x=0;x<w;x+=96){
    c.fillStyle='#25233b';c.fillRect(x,y,93,125)
    c.fillStyle=['#944375','#f58559','#539bca','#60599f'][Math.floor(4*rand())]
    if(rand()<.6)c.fillStyle='#0e1022'
    c.fillRect(x+9,y+22,72,75)
    c.fillStyle='#181631';c.fillRect(x+42,y+22,6,75)
    for(let j=0;j<4;j++)c.fillRect(x+9,y+25+j*6,72,2)
    c.fillRect(x,y+100,96,6)
  }
})
function sign(word,x,y,z,w,h,a,c,vertical=false){
  const W=vertical?192:1024,H=vertical?768:220
  const texture=paint(W,H,(p,u,v)=>{
    const hex='#'+c.toString(16).padStart(6,'0')
    p.fillStyle='#110e29';p.fillRect(0,0,u,v)
    p.strokeStyle=p.shadowColor=hex;p.shadowBlur=15;p.lineWidth=6;p.strokeRect(9,9,u-18,v-18)
    p.font='900 '+(vertical?129:137)+'px Arial, sans-serif';p.fillStyle=hex;p.textAlign='center';p.textBaseline='middle'
    function draw(){
      if(vertical)[...word].forEach((l,i)=>p.fillText(l,u/2,(i+.52)*v/word.length,155))
      else p.fillText(word,u/2,v*.53,u-64)
    }
    draw();p.shadowBlur=5;p.fillStyle='#fff5ed';p.lineWidth=3;draw()
  })
  const dx=Math.sin(a)*.09,dz=Math.cos(a)*.09
  box(x,y,z,w+.055,h+.055,.16,ink,false,a)
  plane(texture,x+dx,y,z+dz,w,h,a)
  plane(texture,x-dx,y,z-dz,w,h,a+pi)
  glow(x+dx*2,y,z+dz*2,w*2,h*1.75,c,.24)
}
scene.add(new T.HemisphereLight(0xffeaff,0x886ed9,1.5))
for(const [x,z,c] of [[-3,6,amber],[3,3,mint],[-3,-5,pink],[2,-11,0x975bff],[0,12,pink]]){
  const l=new T.PointLight(c,23,9,1.6);l.position.set(x,2.55,z);scene.add(l)
}
const floor=street(renderer);scene.add(floor)
const zones=[-12,-8,-4,0,4,8,12]
for(const side of [-1,1]){
  const a=-side*half,X=side*4.13
  for(const [i,z] of zones.entries()){
    const id=(side<0?[4,2,6,5,1,3,7]:[1,5,4,2,7,6,3])[i]
    const c=id===1?amber:id===2?mint:i%2?pink:0x6d62ff
    box(side*5.2,1.85,z,2,3.7,4,ink)
    panel(id,X,1.85,z,4,3.7,a,id===3?0xb9afd5:0xffeeff)

    box(side*3.88,3.67,z,.8,.22,4,steel)
    box(side*3.47,3.58,z,.045,.047,3.74,c,true)
    box(side*4.02,1.78,z-1.95,.29,3.6,.16,steel)
    drum(side*3.88,2.8,z-1.88,.071,5.6,trim)
    for(let j=0;j<4;j++)drum(side*3.88,j*1.22+.35,z-1.88,.093,.09,ink)
    glow(side*3.45,3.5,z,2.5,1.65,c)
    if(id===1){
      box(side*3.91,1.19,z,.52,.1,3.5,0x713736)
      walls.push([side*3.9,z,.55,3.5])
      for(const o of [-1.27,0,1.27]){
        drum(side*3.52,2.87,z+o,.2,.49,0xff873b,.2,true)
        for(let j=-3;j<=3;j++)drum(side*3.52,2.87+j*.064,z+o,.202,.009,0xc53c22,.202,true)
        for(const t of [-1,1])drum(side*3.52,2.87+.26*t,z+o,.15,.08,ink)
        glow(side*3.41,2.88,z+o,1.65,1.65,amber,.55)
      }
    }
    // Layered balconies, vent housings and a distant lit skyline.
    const H=12+rand()*19
    if(z===-4){
      // A full four-metre right of way through both sides of the block.
      for(const dir of [-1,1]){
        box(side*12,6,z+dir*1.82,16,4,.32,ink)
        box(side*3.96,6.3,z+dir*1.62,.28,3.5,.25,trim)
        box(side*3.81,6.3,z+dir*1.62,.035,3.18,.056,amber,true)
      }
      box(side*12,8.38,z,16,1,4,ink)
      box(side*3.97,7.94,z,.34,.35,3.97,steel)
      box(side*3.77,7.89,z,.08,.07,3.32,mint,true)
      box(side*5.2,10.58,z,2,5,4,ink)
      plane(city,X,10.58,z,4,5,a,0x9483b7)
      continue
    }
    box(side*5.2,8.36,z,2,9.32,4,ink)
    plane(city,X,8.4,z,4,9.4,a,0x9483b7)
    box(side*7,H/2,z,3,H,4,ink)
    plane(city,side*5.45,H-7,z,4.2,14,a)
    box(side*3.67,5.94,z,1,.16,4,steel)
    box(side*3.22,6.82,z,.065,.075,4,trim)
    for(let k=-2;k<2;k+=.45)box(side*3.22,6.36,z+k,.045,.9,.045,steel)
    box(side*3.91,4.44,z+.95,.57,.85,1.28,steel)
    for(let k=0;k<9;k++)box(side*3.61,4.15+k*.07,z+.95,.05,.038,1.1,ink)
    if(i%2===0){
      for(const y of [4.02,5.37])box(side*3.59,y,z-1,1.12,.08,.115,trim)
      sign((side<0?['電脳街','夜市','食堂','楽園']:['月光','音楽','ホテル','深夜'])[i/2],side*2.88,4.25,z-1,.86,2.78,0,c,true)
    }
  }
  for(let j=0;j<3;j++)pipe([[side*3.7,8.55+j*.15,-14],[side*3.7,8.38+j*.15,0],[side*3.7,8.55+j*.15,14]],.055,trim)
  box(side*3.98,.064,0,.43,.128,28,steel)
  for(let j=-13;j<=13;j++)box(side*3.753,.095,j,.03,.08,.44,j%3?ink:amber,j%3===0)
}
// Two backlit display cases on the entry wall. Cycle art only when nearby.
const prints=import.meta.glob('./art/memories/*.webp',{eager:true,query:'?url',import:'default'})
const cases=[-1,1].map((side,i)=>{
  const x=side*2.53
  box(x,1.89,13.86,1.21,1.82,.12,ink)
  box(x,2.83,13.77,1.19,.022,.03,i?mint:pink,true)
  const mat=new T.MeshBasicMaterial({color:0xbeb9dc})
  const frame=mesh(new T.PlaneGeometry(1.12,1.72),mat,x,1.89,13.78,pi)
  frame.visible=false
  let last=-1
  return t=>{
    if(camera.position.z<4||document.body.dataset.mode)return
    const n=(Math.floor(t/14)+i*4)%9+9*i
    if(last===n)return
    last=n
    loader.load(prints['./art/memories/'+n+'.webp'],tex=>{
      if(n!==last){tex.dispose();return}
      tex.colorSpace=T.SRGBColorSpace
      mat.map?.dispose();mat.map=tex;mat.needsUpdate=true
      frame.visible=true
    })
  }
})
for(let i=0;i<15;i++){
  const z=rand()*26-13,y=9.5+rand()*4
  if(z>-8.4&&z<-1.6)continue
  pipe([[-4.2,y,z],[0,y-1.9*rand()-1,z+1],[4.2,y-.4,z+2]],.018+rand()*.025,ink)
}
for(const s of [-1,1]){
  box(0,5.7,s*14.25,9,11.4,.5,ink)
  plane(city,0,8.2,s*13.97,8.4,6.6,s===1?pi:0)
  panel(s<0?0:4,0,2.45,s*13.94,7.9,4.9,s===1?pi:0,0xffffff)
  box(0,4.94,s*13.78,8.4,.27,.5,steel)
  sign(s<0?'NEONSHARD':'STAGE  09',0,5.85,s*13.45,5.6,1.12,0,s<0?pink:mint)
  for(const x of [-3.86,3.86]){
    drum(x,2.4,s*13.6,.18,4.8,steel)
    box(x,2.5,s*13.4,.084,3.8,.08,mint,true)
  }
  glow(0,4.55,s*13.48,7,2.4,pink,.47)
}
function crate(x,z,n){
  walls.push([x,z,.88,.79]);shadow(x,z,1.85,1.52)
  for(let j=0;j<n;j++){
    const y=j*.7+.35
    box(x,y,z,.84,.68,.75,j%2?steel:0x35324d)
    for(const q of [-1,1]){
      box(x,y+q*.27,z,.9,.075,.79,trim)
      box(x+q*.31,y,z,.06,.7,.8,ink)
      box(x+q*.43,y,z,.022,.12,.32,ink)
      box(x,y,z+q*.38,.27,.11,.02,0xeee4b8)
    }
  }
}
for(const data of [[-3.22,12,2],[-2.25,12,1],[3.25,9,1],[-3.27,1.4,2],[-3.34,.53,1],[3.22,-5,2],[2.36,-5,1],[-3.27,-10.6,1],[3.27,-13,2]])crate(...data)
for(const [x,z] of [[2.9,8],[-2.46,1.43],[3,-6.1],[-2.96,-9.6],[-2.46,11.1],[2.4,-13]]){
  walls.push([x,z,.39,.39]);shadow(x,z,.98,.8)
  box(x,.04,z,.42,.08,.42,ink)
  drum(x,.34,z,.185,.6,0xff5223,.044)
  drum(x,.39,z,.12,.098,0xffdfca,.095)
}
for(const [x,z] of [[-3.45,8.6],[3.45,-2.87],[-3.45,-12.44]]){
  walls.push([x,z,.85,1.28])
  box(x,1.09,z,.8,2.18,1.27,0x9d304b)
  panel(2,x-Math.sign(x)*.409,1.35,z,1.16,1.53,-Math.sign(x)*half,0xd2eaff)
  for(const t of [-1,1]){
    box(x,1,z+t*.643,.62,1.79,.028,ink)
    for(let j=0;j<6;j++)box(x,.35+j*.057,z+t*.67,.48,.023,.023,steel)
    box(x,1.68,z+t*.67,.48,.046,.023,mint,true)
  }
  box(x-Math.sign(x)*.42,.32,z,.05,.18,.84,ink)
  box(x-Math.sign(x)*.44,.45,z,.03,.022,.81,mint,true)
  glow(x*.83,1.55,z,1.6,2.1,mint,.23)
}
for(let i=0;i<65;i++){
  const x=(rand()>.5?1:-1)*(2.4+rand()*1.28),z=rand()*26-13
  if(i%4===0)drum(x,.081,z,.057,.16,i%8?0xcb4155:trim)
  else box(x,.006,z,.09+rand()*.17,.005,.13,i%3?0x9c8b9b:0xe3a46b,false,rand()*pi)
}
for(const [list,mat] of [[blocks,new T.MeshLambertMaterial({vertexColors:true})],[lit,new T.MeshBasicMaterial({vertexColors:true})]]){
  mesh(mergeGeometries(list),mat,0,0,0)
  list.length=0
}
cast.forEach(([,x,z],i)=>{
  const person=idleSprite(i,textures[i],textures[11+i])
  scene.add(person)
  people.push(person)
  person.userData.shadow=shadow(x,z,i===6?2.02:1.54,.92)
})
const rainGeometry=new T.BufferGeometry()
const drops=new Float32Array(680*6)
for(let i=0;i<drops.length;i+=6){
  drops[i]=rand()*6.8-3.4;drops[i+1]=rand()*9;drops[i+2]=rand()*28-14
  drops[i+3]=drops[i]+.009;drops[i+4]=drops[i+1]+rand()*.115+.04;drops[i+5]=drops[i+2]
}
rainGeometry.setAttribute('position',new T.BufferAttribute(drops,3))
const rain=new T.LineSegments(rainGeometry,new T.LineBasicMaterial({color:0xabccff,transparent:true,opacity:.24,depthWrite:false}))
scene.add(rain)
// Mirroring falling streaks makes them appear to rise from the pavement.
const renderReflection=floor.onBeforeRender
floor.onBeforeRender=function(...args){
  const visible=rain.visible
  rain.visible=false
  try{return renderReflection.apply(this,args)}
  finally{rain.visible=visible}
}
// The arcade and opening borrow the camera. Keep the walker's return
// position occupied until control actually returns to the player.
const player=camera.position.clone()
const ambience=district({scene,people,player,windows:textures[20],soft})
const attract=cabinet(scene,walls,soft)
const spin=buildJukebox(scene,walls,paint,soft)
shadow(deck.x,deck.z,1.72,1.32)
shadow(2.69,6.08,1.55,1.65)
const mode=midnight(camera,people,ambience,{scene,people,renderer,soft,ambience})
const act=streetActing(scene,people,soft)
const step=navigate(camera,walls,people)
function size(){
  const ratio=innerWidth/innerHeight
  camera.aspect=ratio;camera.fov=T.MathUtils.clamp(70/Math.sqrt(ratio),62,91)
  camera.updateProjectionMatrix()
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.65,Math.sqrt(2050000/(innerWidth*innerHeight))))
  renderer.setSize(innerWidth,innerHeight,false)
}
size();addEventListener('resize',size)
let last=performance.now(),time=0
renderer.setAnimationLoop(now=>{
  const dt=T.MathUtils.clamp((now-last)/1000,0,.066);last=now
  if(!mode(dt,time)&&mode.activity()?.k===undefined){
    mode.walk(step(dt),dt)
    player.copy(camera.position)
  }
  if(mode.playing())return
  const delta=mode.frozen()?0:dt;time+=delta
  // Hold the alley underneath the dialogue cut-in. Keep input and captions alive.
  if(mode.activity()?.k!==undefined)return
  for(const p of people)p.userData.tick(time,camera)
  attract(time);spin(time);cases.forEach(show=>show(time))
  ambience(time,delta,mode.inConcert(),mode.raining())
  mode.toy.update(dt,time)
  const field=act(time,camera,mode.activity())
  for(let i=1;i<drops.length;i+=6){
    if(field&&Math.hypot(drops[i-1]-field.position.x,drops[i+1]-field.position.z)<1.34&&drops[i]<2.55) {
      drops[i]+=8;drops[i+3]+=8
    }
    const dy=drops[i]<0?9:-delta*5.8
    drops[i]+=dy;drops[i+3]+=dy
  }
  rainGeometry.attributes.position.needsUpdate=true
  glows.forEach((g,i)=>g.material.opacity=g.userData.base*(1.18+.13*Math.sin(time*2.1+i*4)))
  floor.material.uniforms.clock.value=time
  rain.visible=mode.raining()
  if(!mode.renderLive()){renderer.render(scene,camera);mode.toy.render()}
  mode.afterRender(canvas)
  document.body.classList.add('ready')
})

}
import {buildJukebox,deck} from './jukebox.js'
import {cabinet} from './cabinet.js'
boot().catch(error=>{console.error(error);document.querySelector('#load').textContent='Could not load the alley. Check WebGL 2 and reload.'})
