import * as T from 'three'

// Name, alley X/Z, height with shoes and accessories, eye centre in the
// open cel, resting breath period, characteristic blink interval (seconds).
export const cast = [
  ['Gemma',    -1.48, 6.25,1.25,451,163,3.40,3.15], // under the awning
  ['G.P. Tee',  1.42,-8.48,1.75,248,130,4.33,4.85], // far end lookout
  ['Claudia',  -1.65,-6.71,1.86,342,164,4.10,4.10], // convenience store
  ['D. Seeker',-1.41, -.22,1.68,317,141,3.73,3.43], // fish mural
  ['Myuse',    -.86,-11.45,1.11,388,263,5.2,5.34], // hovering at shutter
  ['Roxxy',    1.64, 2.13,1.79,342,145,3.87,4.4], // night shop
  ['Kimi',      1.47,-3.05,1.94,409,143,4.54,4.71], // moonlit stall
  ['Cid',       1.46, 6.32,1.81,352,167,2.88,2.93], // arcade
  ['Ginni',    -1.47,-3.06,1.64,560,210,3.24,3.66]  // checking her camera
]

// One ellipse per visible eye in the 160x80 facial crop. Entries give
// centre, radii, slope and the translation to the closed artwork in texels.
const eyes = [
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
function faceMaterial(map,x,y,blink,regions,mouth){
  const material=new T.MeshBasicMaterial({map,transparent:true,alphaTest:.075,
    color:0xfff6ff,depthWrite:false})
  material.onBeforeCompile=shader=>{
    shader.uniforms.closed=blink
    shader.uniforms.phrase=mouth
    shader.uniforms.eyeXY={value:new T.Vector2(x,y+88)}
    shader.uniforms.sheet={value:new T.Vector2(map.image.width,map.image.height)}
    const [a,b=a]=regions
    shader.uniforms.areaA={value:new T.Vector4(...a)}
    shader.uniforms.areaB={value:new T.Vector4(...b)}
    shader.uniforms.alignA={value:new T.Vector3(...a.slice(4))}
    shader.uniforms.alignB={value:new T.Vector3(...b.slice(4))}
    shader.fragmentShader=`
      uniform float closed;
      uniform vec4 phrase;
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
      vec4 cel=texture2D(map,vMapUv);
      if(closed>.5){
        vec2 p=local+vec2(80.,40.);
        float a=lidMask(p,areaA,alignA.x);
        float b=lidMask(p,areaB,alignB.x);
        vec2 inset=(p+vec2(4.)+(a>b?alignA.yz:alignB.yz))/sheet;
        vec4 lids=textureGrad(map,vec2(inset.x,1.-inset.y),dFdx(vMapUv),dFdy(vMapUv));
        cel.rgb=mix(cel.rgb,lids.rgb,max(a,b)*lids.a);
      }
      // Seeker’s mouth is registered relative to her eye anchor.
      if(phrase.w>0.){
        vec2 q=local-phrase.xy;
        q.y-=q.x*phrase.z;
        float r=phrase.w;
        float lip=length(vec2(q.x/(7.+r*1.4),(q.y-3.*r)/(.85+5.*r)));
        vec3 shade=mix(vec3(.116,.018,.048),vec3(.68,.21,.25),smoothstep(3.,6.,q.y));
        cel.rgb=mix(cel.rgb,shade,1.-smoothstep(.73,1.15,lip));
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
const slice=Math.PI/4
export function sector(bearing,last){
  // A small deadband prevents chatter on an angular boundary.
  if(last>=0 && Math.cos(bearing-last*slice)>Math.cos(slice/2+.055))return last
  return (Math.round(bearing/slice)%8+8)%8
}

// Keep the small atlas resident for instantaneous turns. Stream only nearby
// views at twice the resolution and cap the decoded cache per character.
const frames=import.meta.glob('./art/hd/*.webp',{eager:true,query:'?url',import:'default'})
const loader=new T.TextureLoader()
function details(i,material,atlas){
  const cache=new Map()
  let loading=false
  return (index,near)=>{
    if(!near||index===hero[i]){
      material.map=atlas
      if(!near&&cache.size){
        for(const tex of cache.values())tex?.dispose()
        cache.clear()
      }
      return
    }
    const tex=cache.get(index)
    material.map=tex??atlas
    if(cache.has(index)||loading)return
    loading=true
    loader.load(frames['./art/hd/'+i+'-'+index+'.webp'],map=>{
      map.colorSpace=T.SRGBColorSpace
      map.anisotropy=4
      cache.set(index,map)
      if(cache.size>3){
        const first=cache.keys().next().value
        cache.get(first)?.dispose()
        cache.delete(first)
      }
      loading=false
    },undefined,()=>{loading=false;cache.set(index,null)})
  }
}
export function idleSprite(i,map,atlas){
  const [name,x,z,h,ex,ey,period,interval]=cast[i]
  const {width,height}=map.image, body=height-88
  // The upper body translates as a single plane through the jaw and hair.
  // Only the torso interpolates between the planted hips and shoulders.
  const geo=new T.PlaneGeometry(h*width/body,h,1,48)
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
  const mouth={value:new T.Vector4(-9,41,-.24,0)}
  const actor=new T.SkinnedMesh(geo,faceMaterial(map,ex,ey,closed,eyes[i],mouth))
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
  const detail=details(i,angles,atlas)
  const cellW=atlas.image.width/4, cellH=atlas.image.height/2
  const pad=8
  atlas.repeat.set((cellW-2*pad)/atlas.image.width,(cellH-2*pad)/atlas.image.height)
  const homeUV=uv.array.slice()
  let last=-1
  function view(index){
    if(index===last)return
    last=index
    const main=index===hero[i]
    actor.material=main?original:angles
    actor.scale.x=main?1:(cellW-2*pad)/(cellH-2*pad)*body/width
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
  let rhythm=0
  group.userData.sing=(open,sway)=>{
    rhythm=sway
    mouth.value.w=open
  }
  group.userData.tick=(t,camera)=>{
    const yaw=Math.atan2(camera.position.x-group.position.x,camera.position.z-group.position.z)
    const live=document.body.dataset.mode==='live'&&i===3
    actor.rotation.y=live?headings[i]+hero[i]*slice:yaw
    view(live?hero[i]:sector(yaw-headings[i],last))
    chest.position.x=.016*rhythm
    detail(last,camera.position.distanceToSquared(group.position)<24)
    const f=t*2*Math.PI/period+phase
    const inhale=.5-.5*Math.cos(f+.18*Math.sin(f))
    chest.position.y=(i===7?.012:.009)*inhale+.009*Math.abs(rhythm)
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
