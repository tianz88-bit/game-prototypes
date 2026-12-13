import * as T from 'three'
import {editions} from '../neonshard-cards/editions.js'
import character from '../neonshard-cards/character.frag?raw'
import myuse from '../neonshard-cards/myuse.frag?raw'
import {fronts} from '../neonshard-cards/cards.js'

// One movable canvas, one shader pair, bounded GPU cache for the arcade.
const memory=new Map(),materials=new Map()
let renderer,mesh,camera,scene,frame
const layers={...editions,Myuse:[-1,'',new URL('../neonshard-cards/art/masks.webp',import.meta.url).href,new URL('../neonshard-cards/art/chamber.webp',import.meta.url).href]}
function load(url){
 if(!memory.has(url)){
   const p=new T.TextureLoader().loadAsync(url).then(tex=>{
     if(tex.image.width>640){
       const canvas=document.createElement('canvas')
       canvas.width=640;canvas.height=960
       canvas.getContext('2d').drawImage(tex.image,0,0,640,960)
       tex.image=canvas;tex.needsUpdate=true
     }
     return tex
   })
   memory.set(url,p)
 }
 return memory.get(url)
}
function layersFor(url){
 const name=Object.keys(fronts).find(k=>fronts[k]===url).split(' - ')[0]
 return layers[name]
}
export function warm(url){
 const [,,mask,bg]=layersFor(url)
 return Promise.all([url,mask,bg].map(load)).catch(()=>null)
}
export function stopFoil(){
 cancelAnimationFrame(frame)
 renderer?.domElement.remove()
}
export function foil(host,url,duration=0,fire=false){
 stopFoil()
 const [kind]=layersFor(url)
 const start=performance.now()
 if(!renderer){
   renderer=new T.WebGLRenderer({alpha:true})
   renderer.setSize(480,720,false)
   camera=new T.OrthographicCamera(-1,1,1,-1,.1,5);camera.position.z=1
   scene=new T.Scene()
   mesh=new T.Mesh(new T.PlaneGeometry(2,2))
   scene.add(mesh)
 }
 const canvas=renderer.domElement
 canvas.hidden=true;host.prepend(canvas)
 const run=Symbol()
 canvas.run=run
 warm(url).then(tex=>{
   if(!tex||canvas.run!==run||!host.isConnected||!host.contains(canvas))return
   const [art,masks,chamber]=tex
   const u={art:{value:art},chamber:{value:chamber},masks:{value:masks},kind:{value:kind},tilt:{value:new T.Vector2()},clockSec:{value:0},activation:{value:0},enabledMotion:{value:1}}
   if(!materials.has(url))materials.set(url,new T.ShaderMaterial({uniforms:u,fragmentShader:kind<0?myuse:character,
    vertexShader:'varying vec2 st; varying vec3 eye; void main(){st=uv;eye=vec3(0.,0.,1.);gl_Position=vec4(position.xy,0.,1.);}'}))
   mesh.material=materials.get(url);mesh.material.uniforms=u
   function tick(now){
     if(!canvas.isConnected||canvas.run!==run||host.closest('[hidden]'))return
     const t=(now-start)*.001,k=duration?Math.min(1,t*1000/duration):0
     const quiet=host.closest('.lite')
     u.tilt.value.set(quiet?.2:duration?.68*Math.sin(6.28*k):.55*Math.sin(t*1.7),quiet?0:.25*Math.sin(t*2.1))
     u.activation.value=fire?(quiet?.48:duration?k:Math.min(1,t/1.35)):0
     u.clockSec.value=t+2.8
     renderer.render(scene,camera)
     canvas.hidden=false
     if(!quiet&&k<1)frame=requestAnimationFrame(tick)
   }
   tick(performance.now())
 })
}
