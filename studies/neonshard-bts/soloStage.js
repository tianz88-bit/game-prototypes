import {lightOrbit,lacquer,spill} from './stageFX.js'
import * as T from 'three'
import {shows} from './solos.js'
import {headings,hero} from './cast.js'

// All animation (including screen direction) can be reconstructed after a seek.
export function soloStage(rigs,soft,people){

 const make=(key,geo,color,opacity=1,map=null)=>{
   const m=new T.Mesh(geo,new T.MeshBasicMaterial({color,map,transparent:true,opacity,depthWrite:false,side:T.DoubleSide}))
   rigs[key].group.add(m)
   return m
 }
 const orbit=[0,1,2].map(i=>{
   const ring=lightOrbit(1,i*2.26,0xff426f,0xa43bff)
   rigs.R.group.add(ring)
   return ring
 })
 // Match the embossed star on the coin in Roxxy's fingertip cel.
 const gold=lacquer(0xffdf99,.62,.26)
 gold.emissive.set(0xa06a29)
 const bronze=lacquer(0xe5a643,.48,.32)
 bronze.emissive.set(0x58350e)
 gold.defines.COIN_RELIEF=bronze.defines.COIN_RELIEF=1
 const coin=new T.Mesh(new T.CylinderGeometry(.068,.068,.012,64),bronze)
 // Eight sloped facets catch different highlights as the coin tumbles.
 const tip=i=>{
   const r=i%2?.016:.047,a=i*Math.PI/4
   return [Math.cos(a)*r,Math.sin(a)*r,.0002]
 }
 const facets=[]
 for(let i=0;i<8;i++)facets.push(0,0,.009,...tip(i),...tip(i+1))
 const emboss=new T.BufferGeometry()
 emboss.setAttribute('position',new T.Float32BufferAttribute(facets,3))
 emboss.computeVertexNormals()
 rigs.R.group.add(coin)
 const aura=spill(rigs.R.group,soft,0xff9732,0,0,0,.32,.32,.3)
 for(const side of [-1,1]){
   const face=new T.Group()
   face.rotation.x=-side*Math.PI/2
   face.position.y=side*.006
   coin.add(face)
   for(const radius of [.054,.064]){
     const rim=new T.Mesh(new T.TorusGeometry(radius,radius>.06?.0035:.0014,8,60),gold)
     face.add(rim)
   }
   face.add(new T.Mesh(emboss,gold))
 }
 // Equal-radius discs intersect at y = separation / 2. Trace their
 // lower arcs in opposite directions for an upward, pointed crescent.
 const crescent=new T.Shape()
 const radius=.275,separation=.108,tipAngle=Math.asin(separation/(2*radius))
 crescent.absarc(0,0,radius,Math.PI-tipAngle,2*Math.PI+tipAngle,false)
 crescent.absarc(0,separation,radius,-tipAngle,tipAngle-Math.PI,true)
 crescent.closePath()
 const moon=make('K',new T.ShapeGeometry(crescent,48),0xdff6ff,.84)
 const halo=make('K',new T.PlaneGeometry(1.65,1.65),0x608dff,.95,soft)
 const windowPosts=Array.from({length:5},()=>make('K',new T.PlaneGeometry(.028,3),0xbddaff,.47))
 const reflections=[-1,1].map(side=>{
   const m=make('K',new T.PlaneGeometry(1.44,1.94),0x81bfff,.34,people[6].children[0].material.map)
   m.geometry.scale(-side,1,1)
   const uv=m.geometry.attributes.uv
   for(let j=0;j<uv.count;j++)uv.setY(j,uv.getY(j)*(1-88/m.material.map.image.height))
   m.material.blending=T.AdditiveBlending
   return m
 })
 const lanes=Array.from({length:22},(_,i)=>make('D',new T.PlaneGeometry(.18+.13*(i%4),.008+.006*(i%3)),i%3?0x10efff:0x4069ff))
 const motes=Array.from({length:35},(_,i)=>make('K',new T.PlaneGeometry(.045,.045),0x9ffaff,1,soft))
 return function animate(key,t,pulse,reduced,mark){
   const time=reduced?0:t,hit=reduced?0:pulse
   if(key==='R'){
     const a=time*.94
     orbit.forEach((o,i)=>{
       o.material.uniforms.cue.value.set(time,hit)
       o.position.set(0,1.26+.17*i,-.38)
       o.rotation.set(1.24+.12*Math.cos(a+i),.12,.34*Math.sin(a*.45+i))
       o.scale.setScalar(.63+i*.22+.055*hit)
     })
     coin.visible=mark!=='R1'
     const drop=T.MathUtils.smoothstep(t,108.8,109.54)
     coin.position.set(.4*Math.cos(a),1.5+.18*Math.sin(a)-drop*1.7,-.21)
     coin.rotation.set(1.14+.42*Math.sin(time*5),time*2.7,.22*Math.sin(a))
     aura.visible=coin.visible
     aura.position.copy(coin.position);aura.position.z-=.08
     aura.material.opacity=.28+.16*hit
   }else if(key==='K'){
     moon.position.set(-.49+.18*Math.sin(time*.23),1.68,-.62)
     halo.position.copy(moon.position)
     halo.scale.setScalar(1+.19*hit)
     windowPosts.forEach((o,i)=>o.position.set(((time*.38+i)%5-2.5)*1.22,1.45,-.77))
     reflections.forEach((o,i)=>{
       o.position.set((i?1:-1)*(.69+.09*Math.cos(time*.63)),.97,-.52)
       o.material.opacity=.13+.22*(.5+.5*Math.sin(time*.88+i*3))+.09*hit
     })
     motes.forEach((o,i)=>o.position.set(1.18*Math.sin(i*34+time*.14),.35+(i*.537+time*.095)%1.84,-.26))
   }else{
     lanes.forEach((o,i)=>{
       const sign=i%2?1:-1
       o.position.set(sign*(.26+(time*(.58+.08*(i%5))+i*.314)%1.66),.45+(i*.39)%1.53,-.32)
       o.rotation.z=.28*sign
       o.scale.x=.78+hit*1.9;o.material.opacity=.32+.55*hit
     })
   }
 }
}

export function soloCamera(cam,key,p,actor,t,soft){
 const show=shows[key],{mark,y,center,close}=actor
 const cid=key==='D',kimi=key==='K'
 if(cid){
   // Frame the fingertip and face together. Slide parallel to the artwork
   // instead of orbiting it or reversing direction at each section.
   const angle=headings[show.id]+hero[show.id]*Math.PI/4
   const dx=Math.sin(angle),dz=Math.cos(angle)
   const drift=soft?0:Math.sin(t*.34)
   const point=mark==='D2'
   const span=point?.58:close?.61:.91
   const height=Math.max(span/cam.aspect,close?1.04:1.68+.05*drift)
   const offset=(point?-.10:close?-.088:center)+(point?0:.009*drift)
   // Keep the bottom of the cropped stage art below the viewport.
   const target=y-(close?Math.min(.085,.75-height*.5):.2*height)
   const dist=1.46
   const x=p.x+dz*offset,z=p.z-dx*offset
   cam.fov=360/Math.PI*Math.atan(height/(2*dist))
   cam.position.set(x+dx*dist,target,z+dz*dist)
   cam.lookAt(x,target,z)
   return
 }
 const n=show.stops.findLastIndex(s=>s<=t)
 const dt=t-show.stops[n],side=n%2?1:-1
 const drift=soft?0:Math.sin(dt*(kimi?.23:.4)-1)
 const pan=soft?0:side*drift
 const angle=headings[show.id]+hero[show.id]*Math.PI/4+pan*(close?.09:.22)
 const dx=Math.sin(angle),dz=Math.cos(angle)
 const dist=1.46+.12*drift
 const focus=mark==='R1'?.09:mark==='K1'?.07:0
 const height=close?Math.min(1.09,Math.max((kimi?.98:.84)+.057*drift,.6/cam.aspect)):Math.max(1.55+.24*drift,Math.min(2.4,.94/cam.aspect))
 const offset=center+focus+(close?.025:.115)*pan
 cam.fov=360/Math.PI*Math.atan(height/(2*dist))
 cam.position.set(p.x+dx*dist,y+(close?.06:-.13)*drift,p.z+dz*dist)
 cam.lookAt(p.x+dz*offset,y-height*(close?(kimi?.057:.104):.181),p.z-dx*offset)
 if(!soft)cam.rotateZ((kimi?.009:.026)*pan)
}
