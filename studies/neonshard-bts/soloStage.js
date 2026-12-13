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
 const ellipse=new T.TorusGeometry(1,.0035,5,96)
 const orbit=[0,1,2].map(()=>make('R',ellipse,0xf24c82,.68))
 const coin=make('R',new T.CylinderGeometry(.068,.068,.011,32),0xffb33a)
 for(const y of [-.006,.006]){
   const rim=make('R',new T.RingGeometry(.053,.059,40),0xffedac)
   coin.add(rim);rim.position.y=y;rim.rotation.x=Math.PI/2
   for(let i=0;i<2;i++){
     const line=make('R',new T.PlaneGeometry(.008,.079),0xfff6c9)
     coin.add(line);line.position.y=y*1.25;line.rotation.set(Math.PI/2,0,i*Math.PI/2)
   }
 }
 const crescent=new T.Shape()
 crescent.absarc(0,0,.275,Math.PI*.78,Math.PI*2.22,false)
 crescent.quadraticCurveTo(0,-.35,-.275*Math.cos(Math.PI*.22),.275*Math.sin(Math.PI*.22))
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
       o.position.set(0,1.26+.17*i,-.38)
       o.rotation.set(1.24+.12*Math.cos(a+i),.12,.34*Math.sin(a*.45+i))
       o.scale.setScalar(.63+i*.22+.055*hit)
     })
     coin.visible=mark!=='R1'
     const drop=T.MathUtils.smoothstep(t,108.8,109.54)
     coin.position.set(.4*Math.cos(a),1.5+.18*Math.sin(a)-drop*1.7,-.21)
     coin.rotation.set(1.14+.42*Math.sin(time*5),0,time*2.7)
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

export function soloCamera(cam,key,p,actor,t,soft,pulse){
 const show=shows[key],{mark,y,center,close}=actor
 const cid=key==='D',kimi=key==='K'
 const n=show.stops.findLastIndex(s=>s<=t)
 const dt=t-show.stops[n],side=n%2?1:-1
 const drift=soft?0:Math.sin(dt*(cid?.87:kimi?.23:.4)-1)
 const pan=soft?0:side*drift
 const angle=headings[show.id]+hero[show.id]*Math.PI/4+pan*(close?.09:.22)
 const dx=Math.sin(angle),dz=Math.cos(angle)
 const dist=1.46+.12*drift
 const impact=cid&&!soft?pulse*.022:0
 const focus=mark==='R1'?.09:mark==='K1'?.07:mark==='D2'?-.085:0
 const height=close?Math.min(1.09,Math.max((cid?1.01:kimi?.98:.84)+.057*drift-impact,.6/cam.aspect)):Math.max(1.55+.24*drift,Math.min(2.4,.94/cam.aspect))
 const offset=center+focus+(close?.025:.115)*pan
 cam.fov=360/Math.PI*Math.atan(height/(2*dist))
 cam.position.set(p.x+dx*dist,y+(close?.06:-.13)*drift,p.z+dz*dist)
 cam.lookAt(p.x+dz*offset,y-height*(close?(cid?.052:kimi?.057:.104):.181),p.z-dx*offset)
 if(!soft)cam.rotateZ((cid?.054:kimi?.009:.026)*pan)
}
