import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

// Separate projection keeps the toy in frame on phones and out of puddle reflections.
export function blaster(){
 const world=new T.Scene(),lens=new T.PerspectiveCamera(53,1,.01,4),gun=new T.Group()
 world.add(gun,new T.HemisphereLight(0xfffaff,0x677ed8,2))
 const rim=new T.DirectionalLight(0xffcdad,3);rim.position.set(-2,3,1);world.add(rim)
 const blue=new T.DirectionalLight(0x42deff,3);blue.position.set(1,2,-3);world.add(blue)
 const ink=0x112348,coral=0xff502d,shell=0xe4ecff,aqua=0x04dbed
 function part(geo,c,x,y,z){
   const m=new T.Mesh(geo,new T.MeshStandardMaterial({color:c,roughness:.27,metalness:.14,emissive:c===aqua?0x008abe:0}))
   m.position.set(x,y,z);gun.add(m);return m
 }
 function box(x,y,z,w,h,d,c){return part(new RoundedBoxGeometry(w,h,d,2,.012),c,x,y,z)}
 function cylinder(x,y,z,r,d,c){
   const m=part(new T.CylinderGeometry(r,r,d,24),c,x,y,z);m.rotation.x=Math.PI/2;return m
 }
 box(0,-.111,.07,.079,.22,.095,ink).rotation.x=-.3
 box(0,0,0,.128,.134,.42,shell)
 box(0,.03,.186,.136,.082,.08,ink)
 box(0,.045,.228,.083,.014,.008,aqua)
 box(0,-.056,-.13,.14,.057,.15,coral)
 cylinder(0,0,-.237,.059,.107,ink)
 cylinder(0,0,-.28,.064,.057,coral)
 cylinder(0,0,-.317,.044,.024,aqua)
 const muzzle=cylinder(0,0,-.345,.028,.04,ink)
 cylinder(0,.091,.041,.053,.226,ink)
 const water=cylinder(0,.091,.041,.054,.222,aqua)
 for(const z of [-.078,.16])cylinder(0,.091,z,.061,.035,coral)
 for(let i=-2;i<=2;i++)box(0,.146,.041+i*.037,.019,.004,.005,shell)
 for(const x of [-.065,.065])for(let i=0;i<4;i++)box(x,0,.014+i*.03,.009,.07,.015,ink).rotation.x=-.3
 box(0,.079,-.187,.025,.04,.025,ink)
 box(0,.096,-.186,.01,.014,.028,aqua)
 const tmp=new T.Vector3()
 return {
   pose(camera,level,reload,kick,quiet,t){
     const aspect=camera.aspect
     lens.aspect=aspect;lens.updateProjectionMatrix()
     const size=Math.min(1,aspect*1.25)
     gun.scale.setScalar(size)
     const dip=reload?Math.sin(level*Math.PI):0
     gun.position.set(Math.min(.36,aspect*.21),-.304-.08*dip+(quiet?0:.003*Math.sin(t*2)),-.79+.042*kick)
     gun.rotation.set(.12+kick*.055,-.01+Math.min(.4,aspect*.29),-.11-.43*dip)
     water.scale.y=Math.max(.001,level);water.position.z=.152-.111*level
     world.updateMatrixWorld()
   },
   origin(camera){
     muzzle.getWorldPosition(tmp).project(lens)
     tmp.z=.2;tmp.unproject(camera)
     return tmp.sub(camera.position).setLength(.42).add(camera.position).clone()
   },
   render(renderer){
     const auto=renderer.autoClear
     renderer.autoClear=false;renderer.clearDepth();renderer.render(world,lens);renderer.autoClear=auto
   }
 }
}
