import * as T from 'three'

// Two curtains of defocused lights, with clear space for the singer's face.
export function stageDepth(group,soft,color,id){
 const points=Array.from({length:28},(_,j)=>{
   const s=new T.Sprite(new T.SpriteMaterial({map:soft,color:j%4?color:0xffeee0,
     transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
   group.add(s)
   return s
 })
 return (time,beat,quiet)=>{
   const t=quiet?0:time
   points.forEach((s,j)=>{
     const near=j<8,cycle=(j*.618+id*.13+t*(near?.109:.061))%1
     const side=j%2?1:-1,phase=j*78.31+id+t*.64
     const radius=near?.37+.1*Math.sin(phase):.31+.59*(.5+.5*Math.sin(phase))
     s.position.set(side*radius,.32+cycle*2.1,near?.32+.13*Math.cos(phase):-.54-.21*Math.cos(phase))
     s.scale.setScalar((near?.105:.055)*(.9+.3*Math.sin(phase)+.58*beat))
     s.material.opacity=(near?.38:.67)*Math.sin(cycle*Math.PI)*(.68+.6*beat)
   })
 }
}

export function streetFX(scene,people,soft){
 const stars=new T.Group(),panel=new T.Group(),meter=new T.Group(),freeze=new T.Group()
 scene.add(stars,freeze)
 people[2].add(panel);people[3].add(meter)
 function tile(parent,x,y,z,w,h,color){
   const obj=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color,transparent:true,
     opacity:.78,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending}))
   parent.add(obj);obj.position.set(x,y,z);return obj
 }
 panel.position.set(.32,1.17,.16)
 tile(panel,0,0,0,.39,.26,0x203763)
 for(let j=0;j<6;j++){
   const w=.12+.18*Math.abs(Math.sin(j*3.7))
   tile(panel,-.16+w*.5,.094-j*.037,.002,w,.008,j?0x55d8ff:0xffae42)
 }
 meter.position.set(-.31,1.29,.18)
 for(let j=0;j<13;j++)tile(meter,j*.021-.126,0,0,.012,.12,j%3?0x69dcff:0xacf939)
 const path=[]
 for(let i=0;i<8;i++){
   const point=new T.Vector3(.82+Math.cos(i*2.4)*.62,.028,-2.25+.56*Math.sin(i*2.4))
   path.push(point)
   const glint=new T.Sprite(new T.SpriteMaterial({map:soft,color:0x7fcdff,blending:T.AdditiveBlending,depthWrite:false}))
   glint.position.copy(point);stars.add(glint)
 }
 stars.add(new T.Line(new T.BufferGeometry().setFromPoints(path),new T.LineBasicMaterial({color:0x6fb4ff,transparent:true,opacity:.6})))
 const bead=new T.SphereGeometry(.015,7,6),blue=new T.MeshBasicMaterial({color:0xc3a7ff})
 for(let i=0;i<40;i++){
   const p=new T.Mesh(bead,blue),a=i*2.4
   p.position.set(Math.cos(a)*1.16,.1+i%16*.137,Math.sin(a)*1.16)
   p.scale.y=1.22;freeze.add(p)
 }
 freeze.position.copy(people[4].position);freeze.position.y=0
 return (t,focus,age,off,low)=>{
   panel.visible=!off&&people[2].visible
   panel.rotation.y=people[2].children[0].rotation.y-.41
   panel.scale.setScalar(focus===2?Math.max(0,1-age*4):1)
   meter.visible=!off&&focus===3
   meter.rotation.y=people[3].children[0].rotation.y
   meter.children.forEach((bar,i)=>bar.scale.y=low?1:.18+Math.abs(Math.cos(t*7+i*.73)))
   stars.visible=!off&&focus===6
   if(stars.visible)stars.children.slice(0,8).forEach((s,i)=>s.scale.setScalar(low?.12:.14+.055*Math.cos(age*5+i)))
   freeze.visible=!off&&focus===4
   if(freeze.visible)freeze.scale.setScalar(low?1:Math.min(1,age*2.6))
 }
}
