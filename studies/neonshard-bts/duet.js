import * as T from 'three'
import art from './duet.webp?url'
import {stageFace} from './stageFace.js'

const ramp=(x,a,b)=>T.MathUtils.smoothstep(x,a,b)
const beat=.4379
// Separate skeletons for the stage. Coordinates measured down from the crop.
export function duet(scene,people){
  const atlas=new T.TextureLoader().load(art)
  atlas.colorSpace=T.SRGBColorSpace
  const actors={}
  for(const [key,id,eyeX,eyeY,neckX,neckY,hips,elbowX,elbowY] of [
    ['G',0,350,170,351,251,512,474,379],
    ['I',8,315,183,311,260,488,156,381],
    ['S',3,317,141,329,210,442,455,335]
  ]){
    const gem=key==='G',seek=key==='S'
    const anchor=people[id],map=seek?anchor.children[0].material.map:atlas
    const w=seek?map.image.width:627,h=seek?map.image.height-88:1254
    const scale=1.68/h
    const geo=new T.PlaneGeometry(scale*w,1.68,48,96)
    geo.translate(0,.84,0)
    const uv=geo.attributes.uv,indices=[],weights=[]
    for(let i=0;i<uv.count;i++){
      const x=w*uv.getX(i),y=h*(1-uv.getY(i))
      if(seek)uv.setY(i,(h-y)/(h+88))
      else uv.setX(i,(key==='I'?1:0)*.5+x/1254)
      const upper=1-ramp(y,hips-80,hips+270)
      const arm=gem?ramp(x,431,495)*(1-ramp(y,341,450)):
        (1-ramp(Math.hypot(x-elbowX,y-elbowY),56,145))*ramp(y,neckY,neckY+90)
      const head=(1-arm)*(1-ramp(y,neckY-6,neckY+80))
      const hem=(1-upper)*ramp(Math.abs(x-w/2),122,235)*(1-ramp(y,hips+235,hips+390))
      indices.push(0,1,2,3)
      weights.push(1-upper-hem,upper*(1-arm-head),upper*head,upper*arm)
      if(hem>0){indices[indices.length-2]=4;weights[weights.length-2]=hem}
    }
    geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(indices,4))
    geo.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
    const {material,song}=stageFace(map,key)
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
    const root=joint(actor,w/2,h),spine=joint(root,w/2,hips)
    const neck=joint(spine,neckX,neckY),arm=joint(spine,elbowX,elbowY)
    const cape=joint(root,w/2,hips)
    const rest=spine.position.clone()
    actor.bind(new T.Skeleton(bones))
    actor.position.set(anchor.position.x,.005,anchor.position.z)
    actor.visible=false
    scene.add(actor)
    actors[key]={
      center:(eyeX-w/2)*scale,y:(h-eyeY)*scale,
      pose(active,angle,t=0,n=0,open=0,round=0,chorus=false,reduced=false){
        actor.visible=active
        anchor.visible=!active
        if(!active)return
        actor.rotation.y=angle
        const b=(t-2.16)/beat
        const phase=b*Math.PI+(gem?0:seek?.46:2.88)
        const drive=(reduced?.46:1)*(chorus?1.17:t<10.45||t>153?.56:.91)*(gem?1:seek?.74:.89)
        // Answer phrases lean into the other panel. The three beeps cue a hand flick.
        const reply=(n===12||n===13||n===22)?Math.sin(Math.PI*open*.5):0
        const dip=.5+.5*Math.cos(2*Math.PI*b-.56)
        const cue=(n===16||n===20||n===39||n===43)?dip:0
        const groove=Math.sin(phase*.5)*drive
        const accent=Math.sin(phase-.55)*drive
        const lift=drive*(.032-.065*dip+.012*Math.cos(phase))
        const belt=(n===19||n===42||n===46||n===37)
        const leap=(n===21||n===44)?Math.max(0,1-((t-(n===21?62.79:136.3))/.30)**2):0
        actor.position.y=.005+(reduced?0:.105*leap*drive)
        spine.position.copy(rest)
        spine.position.x=.048*groove
        spine.position.y+=lift
        spine.rotation.z=.065*accent-.053*groove
        spine.rotation.y=.13*groove+.055*drive*reply
        neck.rotation.z=.093*groove+.042*accent+(seek?.064:.024)*drive*(dip-.5)
        neck.rotation.x=.10*drive*(dip-.55)-.045*open*drive
        neck.position.y=(hips-neckY)*scale+.012*drive*Math.sin(phase*2-.85)
        arm.rotation.z=gem?.25*accent+.11*groove+.16*drive*cue:.066*accent
        arm.position.y=(hips-elbowY)*scale+(gem?.023:.012)*accent
        cape.rotation.z=.105*drive*Math.sin(phase*.5-.81)
        const blink=(t+id*.76)%(gem?2.85:seek?3.24:3.56)
        const closed=(blink>.15&&blink<.266)||(!reduced&&belt&&Math.sin(phase*.5)>.68)
        song.set(open,round,closed?1:0,gem?1:0)
      }
    }
  }
  return actors
}
