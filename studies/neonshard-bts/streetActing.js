import {streetFX} from './atmosphere.js'
import * as T from 'three'
import {layerRig} from './planes.js'
import {runoff} from './splash.js'
import {cast} from './cast.js'
import {illuminate,relief} from './relief.js'
const sprites=import.meta.glob('./art/acting/*.webp',{eager:true,query:'?url',import:'default'})
const loader=new T.TextureLoader()
const quiet=matchMedia('(prefers-reduced-motion: reduce)')
const {sin,cos,PI}=Math

function cat(){
 const g=new T.Group()
 const black=new T.MeshStandardMaterial({color:0x29223c,roughness:.85})
 const eye=new T.MeshBasicMaterial({color:0xffd98b})
 function shape(geo,x,y,z,w,h,d,mat=black){
   const o=new T.Mesh(geo,mat);o.position.set(x,y,z);o.scale.set(w,h,d);g.add(o);return o
 }
 const ball=new T.SphereGeometry(1,12,10)
 shape(ball,0,.13,0,.115,.15,.12)
 shape(ball,0,.29,.045,.12,.105,.108)
 for(const s of [-1,1]){
   shape(new T.ConeGeometry(1,1,4),s*.073,.382,.046,.054,.115,.05).rotation.z=-s*.21
   shape(ball,s*.046,.293,.143,.015,.021,.01,eye)
   shape(ball,s*.05,.025,.095,.045,.029,.065)
 }
 const tail=shape(new T.TubeGeometry(new T.CatmullRomCurve3([[0,0,0],[.16,0,-.07],[.29,.065,0],[.27,.2,.04]].map(p=>new T.Vector3(...p))),12,.018,6),0,.045,0,1,1,1)
 g.position.set(.93,.018,-8.04);g.rotation.y=2.18
 g.userData.tail=tail
 return g
}

export function streetActing(scene,people,soft){
 const mist=people[0].children[0].children.filter(c=>c.isSprite)
 const frames=people.map((person,i)=>[0,1,2].map(j=>{
   let actor
   return {request(){
     if(this.busy)return
     this.busy=true
     loader.load(sprites['./art/acting/'+i+'-'+j+'.webp'],map=>{
       map.colorSpace=T.SRGBColorSpace
       const h=cast[i][3]*(j===2?[1,1,1,.94,1,.96,.98,.94,1][i]:i===7?(j?1:.94):i===1&&j?.9:1),w=h*map.image.width/map.image.height
       const geo=new T.PlaneGeometry(w,h,32,48);geo.translate(0,h/2,0)
       relief(geo,w,h,0,h*.14,h*.235,h*.5)
       const mat=new T.MeshBasicMaterial({map,alphaTest:.07,transparent:true,depthWrite:false})
       actor=new T.Mesh(geo,mat);actor.visible=false;actor.name=cast[i][0]+' / '+j
       actor.userData.cue=illuminate(mat,i)
       if(j===2&&i!==1&&i!==4)actor.userData.wet=runoff(mat)
       actor.userData.planes=layerRig(mat,w,h)
       person.add(actor)
     },undefined,()=>{this.busy=false})
   },get mesh(){return actor}}
 }))
 const effects=streetFX(scene,people,soft)
 const pet=cat();scene.add(pet)
 const metal=new T.MeshStandardMaterial({color:0xf6a646,emissive:0x984414,metalness:.56})
 const coin=new T.Mesh(new T.CylinderGeometry(.045,.045,.009,24),metal);scene.add(coin)
 const moon=new T.Mesh(new T.CircleGeometry(.39,48),new T.MeshBasicMaterial({color:0xccefff,transparent:true,opacity:.77,depthWrite:false}))
 moon.rotation.x=-PI/2;moon.position.set(.87,.019,-2.25);scene.add(moon)
 const dome=new T.Mesh(new T.SphereGeometry(1.42,40,24),new T.ShaderMaterial({
   transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
   vertexShader:`varying float rim;void main(){vec4 v=modelViewMatrix*vec4(position,1.);rim=1.-abs(dot(normalize(normalMatrix*normal),normalize(v.xyz)));gl_Position=projectionMatrix*v;}`,
   fragmentShader:`varying float rim;void main(){gl_FragColor=vec4(.53,.23,1.,.025+.54*rim*rim);}`
 }))
 dome.position.copy(people[4].position);dome.position.y=1.2;scene.add(dome)
 const steam=Array.from({length:12},(_,i)=>{
   const s=new T.Sprite(new T.SpriteMaterial({map:soft,color:0xb1cdff,transparent:true,depthWrite:false}))
   s.position.set(i<6?-2.5:2.6,0,i<6?3.8:-5);scene.add(s);return s
 })
 const flash=new T.PointLight(0xffeace,0,4)
 flash.position.copy(people[8].position);flash.position.y=1.49;flash.position.x+=.31;scene.add(flash)
 const pins=people.map((p,i)=>{
   const plane=new T.Mesh(new T.PlaneGeometry(i===4?.85:.62,.33),new T.MeshBasicMaterial({color:0x040314,map:soft,transparent:true,depthWrite:false,opacity:i===4?.4:.94}))
   plane.rotation.x=-PI/2;plane.position.copy(p.position);plane.position.y=.018;scene.add(plane);return plane
 })
 return function update(t,camera,event){
   const mode=document.body.dataset.mode,off=!!mode&&mode!=='film',low=quiet.matches
   const age=event?t-event.start:Infinity
   const focus=event?.i
   effects(t,focus,age,off,low)
   pet.visible=!off
   pet.userData.tail.rotation.y=low?0:sin(t*2)*.48
   pet.rotation.y=2.18+(low?0:.12*sin(t*1.4))
   for(let i=0;i<9;i++){
     const p=people[i],a=p.children[0],pair=frames[i],data=p.userData
     pins[i].position.z=p.position.z
     pins[i].visible=p.visible
     data.quiet=low
     const d=p.position.distanceTo(camera.position)
     if(d<5.4&&!off){pair[0].request();pair[1].request()}
     if(!off&&d<9&&document.body.classList.contains('armed'))pair[2].request()
     const turn=data.sector
     const front=turn<=1||turn===7
     const elapsed=t-(data.actAt??-100)
     const phase=(t+i*3.63)%(11+i*.52)
     const talking=elapsed<3.2
     let pose=-1
     if(!off&&d<5&&mode!=='film'){
       if(focus===i||talking&&front)pose=elapsed<.53?0:1
       else if(i!==7&&front&&!low&&phase<3.6&&t-data.turnTime>1.3)pose=phase<2.1?0:1
       // Stay on her skates during the glide. Brace for the cue, then acknowledge the player.
       if(i===7)pose=focus===7?(event.go||!event.success?0:1):talking&&front?1:-1
       if(i===8&&focus===8)pose=age<1.74?0:1
       if(i===5&&focus===5)pose=event.flip?1:0
     }
     const hitAge=t-data.splashed
     if(!off&&hitAge<1.85&&mode!=='film')pose=2
     const f=pair[pose]?.mesh
     if(i===0){
       const parent=f||a
       for(const puff of mist){
         if(puff.parent!==parent)parent.add(puff)
         if(pose===2){puff.visible=false;continue}
         if(f){puff.visible=true;puff.position.x-=.15;puff.position.z=.09}
       }
     }
     if(!low&&data.lastFrame!==(f?.id??a.id))data.transition=t
     data.lastFrame=f?.id??a.id
     const settle=low?0:Math.exp(-12*(t-data.transition))*Math.cos(15*(t-data.transition))
     a.scale.y=(a.userData.fit??1)*(1-.012*settle)
     a.visible=!f
     for(const item of pair)if(item.mesh)item.mesh.visible=item.mesh===f
     if(f){
       const u=low?0:sin(t*1.7+i)
       f.rotation.y=a.rotation.y
       f.rotation.z=.008*u+(pose===2&&!low?.055*Math.exp(-hitAge*6)*sin(hitAge*17):0)
       f.scale.y=1+.004*u-.012*settle
       f.userData.cue.set(t+i,low?0:1,talking?.4:.13,data.train||0)
       f.userData.wet?.set(low?0:hitAge,Math.max(0,1-hitAge/1.85))
       f.userData.planes('a'+i+pose,t+i,data.bearing||0,pose===2?Math.exp(-hitAge*5):talking?.46:.1,low)
       f.material.color.copy(a.material.color)
     }
   }
   coin.visible=!off&&people[5].visible
   const tt=event?.flip!=null?Math.min(1,(t-event.flip)/1.45):0
   const theta=people[5].children[0].rotation.y
   coin.position.set(1.64+.29*cos(theta)+.09*sin(theta),1.54+(low?0:.085*sin(2.1*t)+.53*sin(PI*tt)),2.13-.29*sin(theta)+.09*cos(theta))
   coin.rotation.set(low?1:t*2+tt*25,0,.65)
   moon.visible=!off;moon.material.opacity=focus===6?.84:.24
   moon.scale.setScalar(focus===6?1.4+.06*sin(age*4):.67)
   dome.visible=focus===4&&!off
   dome.scale.setScalar(low?1:Math.min(1,age*2.6))
   flash.intensity=!low&&focus===8?3*Math.exp(-((age-1.44)**2)/.012):0
   steam.forEach((s,i)=>{
     const v=(t*.23+i/6)%1
     s.visible=!low&&!off;s.position.y=.14+v*1.48
     s.position.x=(i<6?-2.5:2.6)+.28*sin(v*4+i*.2)
     s.scale.setScalar(.65+v);s.material.opacity=.12*sin(v*PI)
   })
   return dome.visible?dome:null
 }
}
