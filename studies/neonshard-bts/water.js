import * as T from 'three'
import {tank,capacity,defense,responses} from './squirt.js'
import {blaster} from './blaster.js'
import {cast} from './cast.js'
import './water.css'
import {impacts} from './splash.js'
import {sprayTrigger} from './sprayTrigger.js'

const $=id=>document.getElementById(id)
const masks=new WeakMap()
function solid({object,uv}){
 const tex=object.material.map
 if(!tex?.image||!uv)return true
 let a=masks.get(tex)
 if(!a){
   const c=document.createElement('canvas')
   c.width=tex.image.width;c.height=tex.image.height
   const ctx=c.getContext('2d')
   ctx.drawImage(tex.image,0,0)
   a=ctx.getImageData(0,0,c.width,c.height).data
   masks.set(tex,a)
 }
 tex.updateMatrix()
 const {x,y}=tex.transformUv(uv.clone()),{width,height}=tex.image
 return a[4*(Math.floor(y*height)*width+Math.floor(x*width))+3]>65
}
export function water(camera,{scene,renderer,people},sound,say,blocked){
 const gun=blaster(),mag=tank(),ray=new T.Raycaster(),center=new T.Vector2()
 const toggle=$('water'),hud=$('waterHud'),fire=$('spray'),reload=$('refill'),readout=$('tank'),marker=$('splashResult')
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 const fx=impacts(scene)
 const times=people.map(()=>0)
 const trail=new T.InstancedMesh(new T.SphereGeometry(1,7,5),new T.ShaderMaterial({
   transparent:true,depthWrite:false,
   vertexShader:'varying vec3 n;void main(){n=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
   fragmentShader:'varying vec3 n;void main(){vec3 v=normalize(n);float gloss=pow(max(dot(v,normalize(vec3(-.42,.51,.72))),0.),14.);float rim=1.-abs(v.z);gl_FragColor=vec4(vec3(.18,.72,1.)+gloss+rim*.56,.38+.52*rim+gloss);}'
 }),96)
 trail.frustumCulled=false;trail.visible=false;scene.add(trail)
 const jet=new T.Mesh(new T.CylinderGeometry(1,1,1,12,28,true),new T.ShaderMaterial({
   uniforms:{clock:{value:0}},transparent:true,depthWrite:false,
   vertexShader:`varying vec2 q;uniform float clock;void main(){
     q=uv;vec3 p=position;
     p.xz*=.8+.14*sin(uv.y*52.-clock*50.)+.07*cos(uv.y*80.+clock*21.);
     p.x+=.24*sin(uv.y*18.-clock*40.);
     gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
   }`,
   fragmentShader:`varying vec2 q;uniform float clock;void main(){
     float shine=pow(abs(sin(q.x*9.425+sin(q.y*20.-clock*40.)*.24)),9.);
     gl_FragColor=vec4(vec3(.14,.7,1.)+shine*.78,.65+.3*shine);
   }`
 }))
 const axis=new T.Vector3(0,1,0),dir=new T.Vector3()
 jet.visible=false;scene.add(jet)
 const shield=new T.Mesh(new T.SphereGeometry(.48,32,18),new T.ShaderMaterial({
   transparent:true,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending,
   uniforms:{alpha:{value:0}},
   vertexShader:'varying float edge;void main(){vec4 v=modelViewMatrix*vec4(position,1.);edge=1.-abs(dot(normalize(normalMatrix*normal),normalize(v.xyz)));gl_Position=projectionMatrix*v;}',
   fragmentShader:'varying float edge;uniform float alpha;void main(){gl_FragColor=vec4(.58,.35,1.,alpha*(.06+edge*edge));}'
 }))
 shield.visible=false;scene.add(shield)
 const slash=new T.Mesh(new T.PlaneGeometry(.91,.019),new T.MeshBasicMaterial({color:0xffeecc,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
 slash.visible=false;scene.add(slash)
 let gameTime=0,armed=false,shot=null,press=null,lastSay=-10
 const clock=()=>performance.now()/1000
 const allowed=()=>!document.body.dataset.mode&&!document.body.classList.contains('photo')&&!blocked()
 function equip(on){
   if(on&&!allowed())return
   armed=on;hud.hidden=!on;document.body.classList.toggle('armed',on)
   toggle.textContent=on?'Holster':'Water gun';toggle.setAttribute('aria-pressed',String(on))
   trigger.stop();shot=press=null;mag.cancel();jet.visible=trail.visible=shield.visible=slash.visible=false
   marker.textContent=''
   for(const p of people)delete p.userData.splashed
   if(on){$('talk').hidden=true;sound.fx('equip')}
 }
 toggle.onclick=()=>equip(!armed)
 function fill(){if(armed&&mag.fill(clock()))sound.fx('fill')}
 function shoot(){
   if(!armed||!allowed()||(shot&&!shot.landed))return
   const t=clock()
   if(!mag.fire(t)){if(!mag.rounds)fill();return}
   camera.updateMatrixWorld();ray.setFromCamera(center,camera);ray.far=8
   let id=-1,dist=8
   const point=ray.ray.at(dist,new T.Vector3())
   for(const [i,p] of people.entries()){
     if(!p.visible)continue
     const body=p.children.find(o=>o.visible&&o.geometry?.attributes.layerFlow)
     if(!body)continue
     const hit=ray.intersectObject(body,false).find(solid)
     if(hit&&hit.distance<dist){id=i;dist=hit.distance;point.copy(hit.point)}
   }
   // Ignore additive lighting, holograms and decals. Stop at solid scenery.
   ray.far=dist
   const surfaces=[]
   scene.traverseVisible(o=>{
     if(o.isMesh&&!o.isInstancedMesh&&!o.material.transparent&&!o.geometry.attributes.layerFlow&&o!==trail)surfaces.push(o)
   })
   const wall=ray.intersectObjects(surfaces,false)[0]
   if(wall&&wall.distance<dist-.04){id=-1;point.copy(wall.point);dist=wall.distance}
   const guard=id===1||id===4
   if(guard){
     const p=people[id].position
     point.copy(p);point.y+=cast[id][3]*(id===1?.687:.68)
     point.addScaledVector(ray.ray.direction,id===4?-.32:-.12)
     point.addScaledVector(right,id===4?-.15:.041)
     if(id===1){slash.position.copy(point);slash.quaternion.copy(camera.quaternion);slash.rotateZ(.68)}
     else{shield.position.copy(point);shield.quaternion.copy(camera.quaternion);shield.scale.z=.28}
   }
   shot={wallHit:!!wall,id,t,point,from:gun.origin(camera),flight:Math.min(.26,.08+dist/37),elapsed:0,landed:false}
   sound.fx('shoot')
   if(guard)people[id].userData.splashed=gameTime
   marker.textContent=''
 }
 reload.onclick=fill
 const trigger=sprayTrigger(fire,shoot)
 const stop=()=>{trigger.stop();press=null}
 for(const event of ['blur','suspend-walk','pagehide'])window.addEventListener(event,stop)
 document.addEventListener('visibilitychange',stop)
 const canvas=renderer.domElement
 window.addEventListener('pointerdown',e=>{
   if(armed&&e.button===0&&e.target===canvas){
     for(const pad of document.querySelectorAll('.pad')){
       const r=pad.getBoundingClientRect()
       if(r.width&&Math.hypot(e.clientX-r.x-r.width/2,e.clientY-r.y-r.height/2)<r.width/2+22)return
     }
     press=[e.pointerId,e.clientX,e.clientY]
   }
 })
 window.addEventListener('pointerup',e=>{
   if(press?.[0]!==e.pointerId)return
   if(Math.hypot(e.clientX-press[1],e.clientY-press[2])<7)shoot()
   press=null
 })
 window.addEventListener('pointermove',e=>{
   if(press?.[0]===e.pointerId&&Math.hypot(e.clientX-press[1],e.clientY-press[2])>=7)press=null
 })
 window.addEventListener('pointercancel',e=>{if(press?.[0]===e.pointerId)press=null})
 window.addEventListener('keydown',e=>{
   if(e.repeat||!allowed())return
   if(e.code==='KeyG')equip(!armed)
   if(!armed)return
   if(e.code==='Escape')equip(false)
   if(e.code==='KeyR')fill()
   if(e.code==='Space'){e.preventDefault();shoot()}
 })
 const dummy=new T.Object3D(),v=new T.Vector3()
 function update(dt){
   fx.update(armed?dt:10)
   if(!armed)return
   if(!allowed()){equip(false);return}
   const t=clock()
   mag.progress(t)
   trigger.tick()
   const age=shot?(shot.elapsed+=dt):99,level=mag.progress(t)
   gun.pose(camera,level,mag.filling,reduced.matches?0:Math.exp(-age*13),reduced.matches,t)
   readout.textContent=mag.filling?'FILLING':String(mag.rounds).padStart(2,'0')+' / 0'+capacity
   reload.disabled=mag.filling||mag.rounds===capacity
   fire.classList.toggle('filling',mag.filling)
   reload.classList.toggle('empty',!mag.rounds)
   jet.visible=trail.visible=shield.visible=slash.visible=false
   if(!shot)return
   const {id,point,from,flight,wallHit}=shot,u=age-flight
   if(u>=0&&!shot.landed){
     shot.landed=true
     if(id>=0||wallHit)fx.hit(point,id,camera,reduced.matches)
     if(id>=0){
       people[id].userData.splashed=gameTime
       marker.textContent=defense(id)
       if(t-lastSay>1.4||id!==lastSpeaker){
         say(id,...responses[id][times[id]++%2]);lastSay=t;lastSpeaker=id
       }
     }
     sound.fx(id===1?'parry':id===4?'field':'drop')
   }
   if(u>.74){marker.textContent='';shot=null;return}
   if(id===4){shield.visible=true;shield.material.uniforms.alpha.value=Math.max(0,1-u*1.5)}
   if(id===1){slash.visible=true;slash.material.opacity=Math.max(0,1-u*2);slash.scale.setScalar(.72+age*.84)}
   let count=0
   function bead(size){
     dummy.position.copy(v);dummy.scale.setScalar(size);dummy.updateMatrix()
     trail.setMatrixAt(count++,dummy.matrix)
   }
   const head=Math.min(1,age/flight),tail=Math.max(0,(age-.19)/flight)
   if(tail<head){
     dir.subVectors(point,from)
     jet.visible=true
     jet.position.lerpVectors(from,point,(head+tail)*.5)
     jet.scale.set(.008,dir.length()*(head-tail),.008)
     jet.quaternion.setFromUnitVectors(axis,dir.normalize())
     jet.material.uniforms.clock.value=age
   }
   for(let i=0;i<18;i++){
     const f=(age-i*.011)/flight
     if(f<0||f>1)continue
     v.lerpVectors(from,point,f);v.y+=Math.cos(i*25)*.024*f;v.x+=.017*Math.sin(i*17)*f
     bead(.003+.002*Math.cos(i*2))
   }
   if(u>=0&&u<.57)for(let i=0;i<36;i++){
     const speed=(1+(i%6)*.27)*(reduced.matches?.42:1),a=i*2.4
     v.copy(point)
     const k=id===4?Math.min(u,.11):u
     v.x+=k*speed*Math.sin(a);v.z+=k*speed*Math.cos(a)
     v.y+=k*(id===4?Math.sin(a)*.72:.22+i%7*.27)-4.8*k*k
     if(id===1)v.addScaledVector(right,u*2.4)
     if(v.y>0)bead((.005+i%3*.002)*(1-u/.58))
   }
   trail.count=count;trail.instanceMatrix.needsUpdate=true;trail.visible=count>0
 }
 let lastSpeaker=-1
 const right=new T.Vector3()
 return {get armed(){return armed},hide:()=>{if(armed)equip(false)},update(dt,time){gameTime=time;right.set(1,0,0).applyQuaternion(camera.quaternion);update(dt)},render(){if(armed)gun.render(renderer)}}
}
