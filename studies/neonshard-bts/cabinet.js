import {casing,lacquer,spill} from './stageFX.js'
import * as T from 'three'
import {fronts} from '../neonshard-cards/cards.js'

export const machine=new T.Vector3(2.69,1.42,6.08)
export const facing=-.68
export function cabinet(scene,walls,soft){
 const g=new T.Group()
 g.position.set(machine.x,0,machine.z);g.rotation.y=facing
 walls.push([machine.x,machine.z,1.31,1.34])
 scene.add(g)
 const dark=0x12132a,metal=0x342b53,mint=0x55fff1,rose=0xff397c
 function part(geo,x,y,z,color,lit=false){
   const mat=lit?new T.MeshBasicMaterial({color}):lacquer(color)
   const m=new T.Mesh(geo,mat)
   m.position.set(x,y,z);g.add(m);return m
 }
 function block(x,y,z,w,h,d,c,lit){return part(lit?new T.BoxGeometry(w,h,d):casing(w,h,d),x,y,z,c,lit)}
 block(0,.53,0,1.02,1.06,.81,dark)
 block(0,.06,.02,1.12,.12,.95,metal)
 block(0,1.49,-.08,1.06,.94,.7,dark)
 block(0,1.43,.29,.96,.83,.13,metal).rotation.x=-.105
 block(0,1.995,.06,1.19,.32,1.03,metal)
 block(0,1,.37,1.16,.15,.57,metal).rotation.x=-.1
 block(0,1,.655,1.12,.023,.02,mint,true)
 for(const side of [-1,1]){
   const c=side<0?mint:rose
   spill(g,soft,c,side*.524,1.49,.482,.29,1.53,.43)
   spill(g,soft,c,side*.486,.55,.433,.21,1.38,.30)
   block(side*.52,1.49,.33,.055,.91,.26,metal)
   block(side*.525,1.49,.467,.022,.83,.018,c,true)
   block(side*.485,.55,.413,.022,.84,.02,c,true)
   block(side*.558,1.49,-.06,.02,.83,.026,c,true)
   block(side*.54,2,.585,.044,.26,.02,c,true)
   for(let i=0;i<6;i++)block(side*.305,.26+i*.05,.41,.18,.013,.025,metal)
 }
 block(0,.59,.415,.23,.35,.04,metal)
 for(const x of [-.05,.05])block(x,.67,.444,.046,.083,.02,rose,true)
 part(new T.CylinderGeometry(.024,.024,.15),-.31,1.15,.52,0xabb1c3)
 const stick=part(new T.SphereGeometry(.061),-.31,1.23,.52,rose)
 stick.material.emissive.set(rose).multiplyScalar(.44)
 for(let i=0;i<3;i++){
   const color=i===1?rose:mint
   const cap=part(new T.CylinderGeometry(.054,.058,.046,16),.12+.127*i,1.10,.52-i*.031,color)
   cap.material.emissive.set(color).multiplyScalar(.36)
 }
 spill(g,soft,mint,0,1,.68,1.62,.19,.44)
 spill(g,soft,rose,0,2,.61,1.6,.53,.19)
 spill(g,soft,mint,0,.024,.74,1.85,1.66,.25).rotation.x=-Math.PI/2
 function display(w,h,y,z,ratio){
   const canvas=document.createElement('canvas');canvas.width=640;canvas.height=ratio
   const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace
   const m=part(new T.PlaneGeometry(w,h),0,y,z,0xffffff,true);m.material.map=tex
   return {m,tex,c:canvas.getContext('2d')}
 }
 const title=display(1.01,.24,2,.579,148)
 title.c.fillStyle='#140d2f';title.c.fillRect(0,0,640,148)
 title.c.textAlign='center';title.c.font='italic 1000 82px Arial'
 title.c.fillStyle='#ff3584';title.c.fillText('SIGNAL CLASH',326,110,586)
 title.c.fillStyle='#94fff6';title.c.fillText('SIGNAL CLASH',320,102,586)
 const {m,c,tex}=display(.882,.719,1.45,.37,520)
 m.rotation.x=-.105
 const pics=Object.values(fronts).map(url=>{let im=new Image();im.src=url;return im})
 let frame=-1
 return t=>{
   if(frame===Math.floor(t*8))return
   frame=Math.floor(t*8)
   c.fillStyle='#100d2c';c.fillRect(0,0,640,520)
   for(let i=-1;i<=1;i++){
     const pic=pics[(Math.floor(t/2)+i+10)%9]
     c.save();c.translate(320+i*174,227+Math.abs(i)*27+7*Math.sin(t*3+i));c.rotate(.23*i)
     if(pic.naturalWidth)c.drawImage(pic,-112,-168,224,336)
     c.restore()
   }
   c.fillStyle=frame%9<7?'#54ffeb':'#988cff';c.font='bold 48px monospace'
   c.textAlign='center';c.fillText('▶ FREE PLAY',320,487)
   tex.needsUpdate=true
 }
}
