import {idleKey,layerRig} from './planes.js'
import {dressed,viewScale} from './angles.js'
import {relief,illuminate} from './relief.js'
import * as T from 'three'

// Name, alley X/Z, height with shoes and accessories, eye centre in the
// open cel, resting breath period, characteristic blink interval (seconds).
export const cast = [
  ['Gemma',    -1.48, 6.25,dressed[0],451,163,3.40,3.15], // under the awning
  ['G.P. Tee',  1.42,-8.48,dressed[1],248,130,4.33,4.85], // far end lookout
  ['Claudia',  -1.65,-6.71,dressed[2],342,164,4.10,4.10], // convenience store
  ['D. Seeker',-1.41, -.22,dressed[3],317,141,3.73,3.43], // fish mural
  ['Myuse',    -.86,-11.45,dressed[4],388,263,5.2,5.34], // hovering at shutter
  ['Roxxy',    1.64, 2.13,dressed[5],342,145,3.87,4.4], // night shop
  ['Kimi',      1.47,-3.05,dressed[6],409,143,4.54,4.71], // moonlit stall
  ['Cid',       1.46, 6.32,dressed[7],352,167,2.88,2.93], // arcade
  ['Ginni',    -1.47,-3.06,dressed[8],560,210,3.24,3.66]  // checking her camera
]

// One ellipse per visible eye in the 160x80 facial crop. Entries give
// centre, radii, slope and the translation to the closed artwork in texels.
export const eyes = [
  [[49,46,27,19,-.29,-2,0],[112,28,15,19,-.55,0,-1]],
  [[57,49,6.5,9,.2,0,2],[102,34,20,12,-.35,0,0]],
  [[56,47,14,7,-.29,0,0],[101,29,15,8,-.43,0,0]],
  [[82,37,18,10,-.43,0,0]], // the fringe covers her other eye
  [[49,41,21,13,.14,0,0],[112,40,21,14,-.12,0,0]],
  [[64,48,24,11,-.18,1,1],[119,31,15,9,-.72,0,0]],
  [[63,45,16,8,-.19,0,0],[101,36,10,9,-.46,0,0]],
  [[50,51,21,12,.12,-4,0],[106,31,21,14,-.47,-5,0]],
  [[65,42,26,13,.18,0,0],[111,47,13,10,-.52,0,0]]
]

// Each WebP contains one whole body plus a 160x80 registered blink inset.
// Keep the rest of the art completely stable when the eyelids close.
export function faceMaterial(map,x,y,blink,regions){
  const material=new T.MeshBasicMaterial({map,transparent:true,alphaTest:.075,
    color:0xfff6ff,depthWrite:false})
  const gaze={value:0}
  material.userData.gaze=gaze
  material.onBeforeCompile=shader=>{
    shader.uniforms.gaze=gaze
    shader.uniforms.closed=blink
    shader.uniforms.eyeXY={value:new T.Vector2(x,y+88)}
    shader.uniforms.sheet={value:new T.Vector2(map.image.width,map.image.height)}
    const [a,b=a]=regions
    shader.uniforms.areaA={value:new T.Vector4(...a)}
    shader.uniforms.areaB={value:new T.Vector4(...b)}
    shader.uniforms.alignA={value:new T.Vector3(...a.slice(4))}
    shader.uniforms.alignB={value:new T.Vector3(...b.slice(4))}
    shader.fragmentShader=`
      uniform float closed,gaze;
      uniform vec2 eyeXY;
      uniform vec2 sheet;
      uniform vec4 areaA,areaB;
      uniform vec3 alignA,alignB;
      float lidMask(vec2 p,vec4 area,float slope){
        vec2 d=p-area.xy;
        vec2 axis=normalize(vec2(1.,slope));
        vec2 q=vec2(dot(d,axis),dot(d,vec2(-axis.y,axis.x)));
        return 1.-smoothstep(.76,1.08,length(q/area.zw));
      }
    `+shader.fragmentShader.replace('#include <map_fragment>',`
      vec2 local=vec2(vMapUv.x,1.-vMapUv.y)*sheet-eyeXY;
      vec4 cel;
      vec2 iris=local+vec2(80.,40.);
      float track=max(lidMask(iris,areaA,alignA.x),lidMask(iris,areaB,alignB.x));
      cel=textureGrad(map,vMapUv-vec2(gaze*track*track/sheet.x,0.),uvDx,uvDy);
      if(closed>.5){
        vec2 p=local+vec2(80.,40.);
        float a=lidMask(p,areaA,alignA.x);
        float b=lidMask(p,areaB,alignB.x);
        vec2 inset=(p+vec2(4.)+(a>b?alignA.yz:alignB.yz))/sheet;
        vec4 lids=textureGrad(map,vec2(inset.x,1.-inset.y),dFdx(vMapUv),dFdy(vMapUv));
        cel.rgb=mix(cel.rgb,lids.rgb,max(a,b)*lids.a);
      }
      diffuseColor*=cel;
    `)
  }
  return material
}

// World-space heading and the sector illustrated by the original blink cel.
// Positive viewer bearing turns the pictured character toward screen left.
export const headings=[1.13,-.98,.69,1.17,.28,-1.22,-1.06,-.56,1.03]
export const hero=[7,1,0,1,0,7,7,0,7]
import {slice,sector,streetHero,nextViews} from './angles.js'
export {sector}

// Keep both neighbouring views ready. Never evict the frame on screen.
const frames=import.meta.glob('./art/hd/*.webp',{eager:true,query:'?url',import:'default'})
const loader=new T.TextureLoader()
function details(i,material,atlas){
  const cache=new Map()
  let loading=false,previous=-1,wanted=[]
  return (index,near)=>{
    if(!near){
      material.map=atlas
      previous=-1
      for(const tex of cache.values())tex.dispose()
      cache.clear()
      return
    }
    if(index!==previous){
      previous=index
      wanted=nextViews(index,streetHero[i])
    }
    material.map=cache.get(index)??atlas
    if(loading)return
    const key=wanted.find(k=>!cache.has(k))
    if(key===undefined)return
    loading=true
    loader.load(frames['./art/hd/'+i+'-'+key+'.webp'],map=>{
      loading=false
      if(previous<0||!wanted.includes(key)){map.dispose();return}
      map.colorSpace=T.SRGBColorSpace
      map.anisotropy=4
      cache.set(key,map)
      for(const [k,tex] of cache){
        if(cache.size<=3)break
        if(!wanted.includes(k)){tex.dispose();cache.delete(k)}
      }
    },undefined,()=>{loading=false;wanted=wanted.filter(k=>k!==key)})
  }
}
export function idleSprite(i,map,atlas){
  const [name,x,z,h,ex,ey,period,interval]=cast[i]
  map.anisotropy=4;atlas.anisotropy=4
  const {width,height}=map.image, body=height-88
  // The upper body translates as a single plane through the jaw and hair.
  // Only the torso interpolates between the planted hips and shoulders.
  const geo=new T.PlaneGeometry(h*width/body,h,32,48)
  geo.translate(0,h/2,0)
  const {uv}=geo.attributes
  const indices=[], weights=[]
  const waist=[.38,.55,.55,.55,.32,.55,.55,.55,.46][i]
  const shoulder=1-ey/body-.115
  for(let k=0;k<uv.count;k++){
    const v=uv.getY(k)
    uv.setY(k,v*body/height)
    const upper=T.MathUtils.smoothstep(v,waist,shoulder)
    indices.push(0,1,0,0)
    weights.push(1-upper,upper,0,0)
  }
  geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(indices,4))
  geo.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
  const closed={value:0}
  const actor=new T.SkinnedMesh(geo,faceMaterial(map,ex,ey,closed,eyes[i]))
  const root=new T.Bone(), chest=new T.Bone()
  actor.add(root);root.add(chest)
  actor.bind(new T.Skeleton([root,chest]))
  actor.name=name
  const group=new T.Group()
  group.name=name
  group.add(actor)
  const original=actor.material
  const angles=new T.MeshBasicMaterial({map:atlas,transparent:true,alphaTest:.075,
    color:0xfff6ff,depthWrite:false})
  relief(geo,h*width/body,h,0,h*ey/body,h*(1-shoulder),h*(1-waist))
  const light=[original,angles].map(m=>illuminate(m,i))
  const rigs=[layerRig(original,h*width/body,h,[0,0,1,body/height]),layerRig(angles,h*width/body,h)]
  const detail=details(i,angles,atlas)
  const cellW=atlas.image.width/4, cellH=atlas.image.height/2
  const pad=8
  atlas.repeat.set((cellW-2*pad)/atlas.image.width,(cellH-2*pad)/atlas.image.height)
  const homeUV=uv.array.slice()
  let last=-1,lastTime=0,turned=-1
  function view(index){
    if(index===last)return
    if(last>=0)turned=lastTime
    last=index;group.userData.turnTime=lastTime
    const main=index===streetHero[i]
    actor.material=main?original:angles
    const fit=viewScale(i,index)
    actor.scale.x=fit*(main?1:(cellW-2*pad)/(cellH-2*pad)*body/width)
    actor.scale.y=fit;actor.userData.fit=fit
    if(main) uv.array.set(homeUV)
    else {
      atlas.offset.set((index%4)/4+pad/atlas.image.width,(index<4?.5:0)+pad/atlas.image.height)
      for(let k=0;k<uv.count;k++)uv.setY(k,homeUV[k*2+1]*height/body)
    }
    uv.needsUpdate=true
    group.userData.sector=index
  }
  if(i===0){
    // Keep the stool fixed to the street as the viewer circles.
    const seat=(top,bottom,length,y,color)=>{
      const part=new T.Mesh(new T.CylinderGeometry(top,bottom,length,20),
        new T.MeshStandardMaterial({color,metalness:.36,roughness:.38,transparent:true,depthWrite:false}))
      part.renderOrder=-1
      part.position.set(0,y-.15,0)
      group.add(part)
    }
    seat(.28,.28,.074,.59,0xd83849)
    seat(.29,.29,.024,.54,0x9593b9)
    seat(.044,.054,.51,.28,0x8388a3)
    seat(.14,.275,.07,.043,0x373249)
    seat(.17,.17,.02,.21,0x88899c)
  }
  group.position.set(x,i===0?.15:.003,z)
  const phase=i*2.4
  let next=.85+(i*1.39)%3.8, cycle=0
  group.userData.tick=(t,camera)=>{
    const yaw=Math.atan2(camera.position.x-group.position.x,camera.position.z-group.position.z)
    const elapsed=Math.min(.08,t-lastTime);lastTime=t
    const live=document.body.dataset.mode==='live'&&i===3
    actor.rotation.y=live?headings[i]+hero[i]*slice:yaw
    view(live?streetHero[i]:sector(yaw-headings[i],last))

    const respond=!group.userData.quiet&&!document.body.dataset.mode&&camera.position.distanceToSquared(group.position)<9
    const gaze=original.userData.gaze
    gaze.value=T.MathUtils.damp(gaze.value,respond?2.6*Math.sin(yaw-headings[i]-streetHero[i]*slice):0,10,elapsed)
    chest.rotation.y=respond?.044*Math.sin(yaw-headings[i]-slice*last)+.032*Math.exp(-11*(t-turned)):0
    const nearby=camera.position.distanceToSquared(group.position)<24
    detail(last,nearby)
    const offset=Math.sin(yaw-headings[i]-slice*last)
    group.userData.bearing=offset
    const base=last===streetHero[i]
    const ready=nearby&&(base||angles.map!==atlas)
    rigs[base?0:1](ready?idleKey(i,last,streetHero[i]):null,t+phase,offset,group.userData.train||0,group.userData.quiet,actor.scale.x*h*width/body)
    light[Number(last!==streetHero[i])].set(t+i,group.userData.quiet?0:.78,.12,group.userData.train||0)
    const f=t*2*Math.PI/period+phase
    const inhale=.5-.5*Math.cos(f+.18*Math.sin(f))
    chest.position.y=(i===7?.012:.009)*inhale
    if(i===4)group.position.y=.68+.055*Math.sin(f-.65)
    const age=t-next
    closed.value=age>=0&&age<.122?1:0 // clean cel change, no double lashes
    if(age>.2){
      cycle++
      next=t+interval*(.91+.21*Math.sin(phase+cycle*1.9))
      if((i===0||i===7||i===8)&&cycle%4===2)next=t+.105
    }
  }
  return group
}
