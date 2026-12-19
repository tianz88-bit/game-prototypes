import {concertKey,layerRig} from './planes.js'
import {relief,illuminate} from './relief.js'
import {sheets,poses,markAt,gesture} from './choreography.js'
import * as T from 'three'
import art from './duet.webp?url'
import {makeHybrid} from './lipTone.js'
import {slip,period,soloDrive} from './slip.js'
import {cast} from './cast.js'
import {shows} from './solos.js'
// Centre of painted seam, half span, slope, orientation and smile depth.
export const seams={
 G:[366,205,16.7,-.36,-1,.12],G1:[550,315,9.6,-.44,-1,-.04],G2:[1151,264,21,-.30,-1,.045],
 // Negative facing puts the fuller part of the vowel on screen right.
 I:[953,223,15,-.30,-1,.10],I1:[375,284,11.8,-.55,-1,-.04],I2:[1203,285,16.8,-.05,-1,-.12],
 S:[310,270,9.4,-.26,1,.025],S1:[374,262,16,-.39,1,-.045],S2:[1172,323,17.8,-.11,1,.065],
 P:[249,261,8,-.055,1,-.054],P1:[297,247,14,-.19,1,-.068],P2:[1238,219,17,-.30,1,-.13],
 C:[356,286,10.9,-.35,1,.07],C1:[338,217,13,-.15,1,-.054],C2:[1102,195,15.4,.13,1,-.08],
 R:[362,269,13,-.22,-1,.10],R1:[397,265,13,-.55,-1,.02],R2:[1219,279,23,-.32,-1,.15],
 K:[423,254,6,-.32,-1,0],K1:[535,332,14,-.43,-1,.02],K2:[1190,379,16,-.05,1,-.05],
 D:[363,286,18,-.34,1,.11],D1:[355,399,35,-.46,1,.205],D2:[1170,404,16,-.1,1,-.01]
}
const mouths=[[390,391,9,0],[355,350,14,-.32],[1210,293,20,-.27]]
export function stageLip(map,mark){
 const a=seams[mark], bounds=poses[mark]
 if(!a){const i=Number(mark[1]||0);return makeHybrid(map,i,mouths[i])}
 return makeHybrid(map,a[4]<0?2:1,a,{
   facing:a[4],bend:a[5],crop:bounds?.slice(0,2),
   lipStyle:{R:0,R1:1,R2:2,K2:3,P2:4,I2:6,S2:7,K:8,K1:9,G2:10}[mark],
   cidPose:mark[0]==='D'?Number(mark[1]||0):undefined,
   blink:{P:1,C:2,S:3,R:5,K:6,D:7}[mark],
   pointing:mark==='G',
   // Two full-body poses have a painted open smile.
   smile:{G:[350,229],I:[939,242]}[mark]
 })
}

const ramp=(x,a,b)=>T.MathUtils.smoothstep(x,a,b)
const beat=.4379
// Separate skeletons for the stage. Coordinates measured down from the crop.
export function duet(scene,people){
  const atlas=new T.TextureLoader().load(art)
  atlas.colorSpace=T.SRGBColorSpace
  const actors={}
  const extra={}
  for(const [k,url] of Object.entries(sheets)){
    extra[k]=new T.TextureLoader().load(url)
    extra[k].colorSpace=T.SRGBColorSpace
  }
  for(const [key,id,eyeX,eyeY,neckX,neckY,hips,elbowX,elbowY] of [
    ['R',5,342,145,354,209,544,480,400],
    ['K',6,409,143,410,196,410,507,332],
    ['D',7,348,167,368,242,515,140,378],
    ['M',4,388,263,390,335,602,321,580],
    ['P',1,250,133,281,201,550,419,388],
    ['C',2,341,161,353,224,506,325,380],
    ['G',0,350,170,351,251,512,474,379],
    ['I',8,315,183,311,260,488,156,381],
    ['S',3,317,141,329,210,442,455,335]
  ]){
    const show=shows[key],gem=key==='G',seek=key==='S'
    const ballad=key==='P'||key==='C',solo=key==='M',single=seek||ballad||solo||!!show
    const anchor=people[id]
    const variants={}
    for(const mark of [key,key+'1',key+'2']){
      const alt=poses[mark]
      const [left,right,focusX,focusY,nx,ny,hip,ax,ay]=alt??[0,627,eyeX,eyeY,neckX,neckY,hips,elbowX,elbowY]
      const map=alt?extra[key]:single?anchor.children[0].material.map:atlas
      const w=alt?right-left:single?map.image.width:627,h=alt?1024:single?map.image.height-88:1254
      const scale=alt?.00116:(show?cast[id][3]:solo?1.11:1.68)/h
      const geo=new T.PlaneGeometry(scale*w,scale*h,48,96)
      geo.translate(0,h*scale/2,0)
      const uv=geo.attributes.uv,indices=[],weights=[]
      for(let i=0;i<uv.count;i++){
        const x=w*uv.getX(i),y=h*(1-uv.getY(i))
        if(alt)uv.setX(i,(left+x)/1536)
        else if(single)uv.setY(i,(h-y)/(h+88))
        else uv.setX(i,(key==='I'?1:0)*.5+x/1254)
        const upper=1-ramp(y,hip-80,hip+270)
        const arm=key==='D'?0:alt?(
          mark==='R1'?ramp(x,522,568)*ramp(y,210,290)*(1-ramp(y,515,684)):
          mark==='K1'?ramp(x,530,592)*ramp(y,268,370)*(1-ramp(y,545,645)):
          mark==='M2'?(1-ramp(x,272,367))*ramp(y,456,552)*(1-ramp(y,692,761)):
          mark==='C2'?ramp(x+left,1250,1380)*ramp(y,300,480):
          mark==='G2'?ramp(x+left,1210,1325)*(1-ramp(y,275,467)):
          mark==='I2'?(1-ramp(x+left,925,1080))*ramp(y,255,320)*(1-ramp(y,508,750)):
          mark==='S2'?ramp(x+left,1290,1370)*(1-ramp(y,400,610)):0
        ):solo?0:gem?ramp(x,431,495)*(1-ramp(y,341,450)):
          (1-ramp(Math.hypot(x-(ax-left),y-ay),56,145))*ramp(y,ny,ny+90)
        // Cid's painted arm overlaps her cheek. Keep the whole shoulder line
        // on the spine so the neck and wrist masks cannot shear it apart.
        const head=key==='D'?0:(1-arm)*(1-ramp(y,ny-6,ny+80))
        const hem=(1-upper)*ramp(Math.abs(x-w/2),122,235)*(1-ramp(y,hip+235,hip+390))
        indices.push(0,1,2,3)
        weights.push(1-upper-hem,upper*(1-arm-head),upper*head,upper*arm)
        if(hem>0){indices[indices.length-2]=4;weights[weights.length-2]=hem}
      }
      geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(indices,4))
      geo.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
      const {material,song,closed:lid}=stageLip(map,mark)
      relief(geo,w*scale,h*scale,(focusX-left-w/2)*scale,focusY*scale,ny*scale,hip*scale)
      const lightCue=illuminate(material,id)
      const region=alt?[left/1536,0,w/1536,1]:single?[0,0,1,h/(h+88)]:[key==='I'?.5:0,0,.5,1]
      const layers=layerRig(material,scale*w,scale*h,region)
      const actor=new T.SkinnedMesh(geo,material)
      const bones=[]
      function joint(parent,x,y){
        const bone=new T.Bone()
        bone.position.set((x-w/2)*scale,(h-y)*scale,0)
        if(parent!==actor)bone.position.sub(parent.getWorldPosition(new T.Vector3()))
        parent.add(bone)
        bones.push(bone)
        return bone
      }
      const root=joint(actor,w/2,h),spine=joint(root,w/2,hip)
      const neck=joint(spine,(nx-left),ny),arm=joint(spine,(ax-left),ay)
      const cape=joint(root,w/2,hip)
      const rest=spine.position.clone()
      actor.bind(new T.Skeleton(bones))
      const ground=alt?1.48-(h-focusY)*scale:solo?.68:.005
      actor.position.set(anchor.position.x,ground,anchor.position.z)
      actor.visible=false
      scene.add(actor)
      variants[mark]={actor,mark,
        center:((focusX-left-w/2)*(alt?.57:1))*scale,y:ground+(h-focusY)*scale,
        pose(active,angle,t=0,n=0,open=0,round=0,chorus=false,reduced=false,weights,pulse=0){
          actor.visible=active
          anchor.visible=!active
          if(!active)return
          actor.rotation.y=angle
          const b=show?(t-show.stops[3])/show.beat:solo?(t-40.06)/period:ballad?(t-88)/.8:(t-2.16)/beat
          const phase=b*Math.PI+(ballad?(key==='P'?0:2.65):gem?0:seek?.46:2.88)
          const drive=(reduced?.24:1)*(show?(key==='D'?(chorus?.49:.32):key==='K'?.23:.36):solo?soloDrive(t):ballad?(chorus?.65:t>165&&t<179?.16:.36):chorus?1.17:t<10.45||t>153?.56:.91)*(gem?1:seek?.74:.89)
          // Answer phrases lean into the other panel. The three beeps cue a hand flick.
          const reply=!show&&!solo&&!ballad&&(n===12||n===13||n===22)?Math.sin(Math.PI*open*.5):0
          const dip=.5+.5*Math.cos(2*Math.PI*b-.56)
          const cue=(n===16||n===20||n===39||n===43)?dip:0
          const groove=Math.sin(phase*(solo?.25:.5))*drive
          const accent=Math.sin(phase*(solo?.25:1)-.55)*drive
          const lift=solo?.010*groove:ballad?.023*groove:drive*(.032-.065*dip+.012*Math.cos(phase))
          const belt=!ballad&&(n===19||n===42||n===46||n===37)
          const leap=!show&&!solo&&!ballad&&(n===21||n===44)?Math.max(0,1-((t-(n===21?62.79:136.3))/.30)**2):0
          actor.position.y=ground+(solo&&!reduced?.014*Math.sin(phase*.125):0)+(reduced?0:.105*leap*drive)
          spine.position.copy(rest)
          spine.position.x+=.048*groove
          spine.position.y+=lift
          spine.rotation.z=.065*accent-.053*groove
          spine.rotation.y=.13*groove+.055*drive*reply
          neck.rotation.z=solo?.03*groove:.093*groove+.042*accent+(seek?.064:.024)*drive*(dip-.5)
          neck.rotation.x=solo?.014*groove:.10*drive*(dip-.55)-.045*open*drive
          neck.position.y=(hip-ny)*scale+(solo?0:.012*drive*Math.sin(phase*2-.85))
          arm.rotation.z=gem?.25*accent+.11*groove+.16*drive*cue:.066*accent
          arm.position.y=(hip-ay)*scale+(gem?.023:.012)*accent
          cape.rotation.z=.105*drive*Math.sin(phase*(solo?.25:.5)-.81)
          if(alt&&!show){
            arm.position.x=(ax-left-w/2)*scale
            gesture(mark,t,n,drive,phase,spine,neck,arm)
          }
          if(show){
            const start=show.lyrics[n][0],attack=Math.exp(-3*(t-start))*open
            const lean=Math.sin(phase*(key==='D'?.32:.21))*drive
            spine.position.y=rest.y+(key==='D'?(1-2*dip)*.025*drive:.032*lean)
            spine.position.x=rest.x+.046*lean
            spine.rotation.z=.046*lean
            spine.rotation.y=.08*lean
            neck.rotation.z=.085*lean+.034*attack
            neck.rotation.x=.024*lean-.024*open
            neck.position.y=(hip-ny)*scale+.008*lean
            arm.rotation.z=mark==='K1'?-.058*lean:mark==='R1'?.039*lean:0
            arm.position.y=(hip-ay)*scale+.014*lean
            if(key==='D'){
              // A short beat accent through the body, without stretching the pointing arm.
              spine.position.x=rest.x+.018*lean
              spine.rotation.z=.026*lean
              spine.rotation.y=0
              cape.rotation.z=0
            }
          }
          layers(concertKey(id,mark),t+id,groove*.16,pulse,reduced)
          lightCue.set(reduced?0:t+id, reduced?0:.76+drive*.38, reduced?.12:pulse*(chorus?1:.64),0)
          // Follow-through on the cape trails a held note, with a stable shoulder.
          if(!reduced)cape.rotation.y=.095*drive*Math.sin(phase*.5-1.1)
          const blink=(t+id*.76)%(gem?2.85:seek?3.24:3.56)
          const closed=(blink>.15&&blink<.266)||(!reduced&&belt&&Math.sin(phase*.5)>.68)
          lid.value=closed?1:0
          song.set(open,round,show?show.lyrics[n]:solo?slip[n]:null,t,weights)
        }
      }
    }
    let current=variants[key]
    actors[key]={
      get center(){return current.center},
      get y(){return current.y},
      get close(){return current!==variants[key]},
      get mark(){return current.mark},
      pose(active,angle,t,...args){
        const next=variants[markAt(key,t)]
        current.actor.visible=false
        current=active&&extra[key].image?next:variants[key]
        current.pose(active,angle,t,...args)
      }
    }
  }
  return actors
}
