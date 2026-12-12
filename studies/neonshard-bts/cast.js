import * as T from 'three'

// Name, alley X/Z, height with shoes and accessories, eye centre in the
// open cel, resting breath period, characteristic blink interval (seconds).
export const cast = [
  ['Gemma',    -1.48, 6.25,1.25,451,163,3.40,3.15], // under the awning
  ['G.P. Tee',  1.21,-8.13,1.75,248,130,4.33,4.85], // far end lookout
  ['Claudia',  -2.56,-6.71,1.86,342,164,4.10,4.10], // convenience store
  ['D. Seeker',-2.24,  .18,1.68,317,141,3.73,3.43], // fish mural
  ['Myuse',    -1.22,-11.55,1.11,388,263,5.2,5.34], // hovering at shutter
  ['Roxxy',    2.31, 2.13,1.79,342,145,3.87,4.4], // night shop
  ['Kimi',      2.16,-3.05,1.94,409,143,4.54,4.71], // moonlit stall
  ['Cid',       1.46, 6.32,1.81,352,167,2.88,2.93], // arcade
  ['Ginni',    -1.47,-3.06,1.02,494,223,3.24,3.66]  // projecting film
]

// Each WebP contains one whole body plus a 160x80 registered blink inset.
// Keep the rest of the art completely stable when the eyelids close.
function faceMaterial(map,x,y,blink){
  const material=new T.MeshBasicMaterial({map,transparent:true,alphaTest:.075,
    color:0xfff6ff,depthWrite:false})
  material.onBeforeCompile=shader=>{
    shader.uniforms.closed=blink
    shader.uniforms.eyeXY={value:new T.Vector2(x,y+88)}
    shader.uniforms.sheet={value:new T.Vector2(map.image.width,map.image.height)}
    shader.fragmentShader=`
      uniform float closed;
      uniform vec2 eyeXY;
      uniform vec2 sheet;
    `+shader.fragmentShader.replace('#include <map_fragment>',`
      vec2 local=vec2(vMapUv.x,1.-vMapUv.y)*sheet-eyeXY;
      vec4 cel=texture2D(map,vMapUv);
      if(closed>0. && abs(local.x)<78. && abs(local.y)<38.){
        vec2 inset=(local+vec2(84.,44.))/sheet;
        float feather=1.-smoothstep(.78,.98,max(abs(local.x)/80.,abs(local.y)/40.));
        vec4 lids=texture2D(map,vec2(inset.x,1.-inset.y));
        cel.rgb=mix(cel.rgb,lids.rgb,closed*feather*lids.a);
      }
      diffuseColor*=cel;
    `)
  }
  return material
}

export function idleSprite(i,map){
  const [name,x,z,h,ex,ey,period,interval]=cast[i]
  const {width,height}=map.image, body=height-88
  const w=h*width/body, neck=h*(1-(ey+body*.058)/body)
  const geo=new T.PlaneGeometry(w,h,20,48)
  geo.translate(0,h/2,0)
  const {position,uv}=geo.attributes
  const indices=[], weights=[], smooth=T.MathUtils.smoothstep
  for(let k=0;k<uv.count;k++){
    const u=uv.getX(k),v=uv.getY(k)
    uv.setY(k,v*body/height)
    const waist=[.38,.55,.55,.55,.32,.55,.55,.55,.46][i]
    const upper=smooth(v,waist,neck/h-.015)
    const head=smooth(v,neck/h-.028,neck/h+.026)
    // Rib cage has shallow depth. Pelvis and feet remain locked to the street.
    position.setZ(k,.067*Math.sin(Math.PI*u)*upper*(1-head))
    indices.push(0,1,2,0)
    weights.push(1-upper,upper*(1-head),upper*head,0)
  }
  geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(indices,4))
  geo.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
  const closed={value:0}
  const actor=new T.SkinnedMesh(geo,faceMaterial(map,ex,ey,closed))
  const root=new T.Bone(), chest=new T.Bone(), skull=new T.Bone()
  actor.add(root);root.add(chest);chest.add(skull)
  const pivot=([.39,.58,.58,.58,.33,.58,.58,.58,.47][i])*h
  chest.position.y=pivot
  skull.position.set((ex/width-.5)*w,neck-pivot,0)
  actor.bind(new T.Skeleton([root,chest,skull]))
  actor.name=name
  if(i===0){
    // Follow the turn of the seated sprite. The seat sits just behind her knees.
    const seat=(top,bottom,length,y,color)=>{
      const part=new T.Mesh(new T.CylinderGeometry(top,bottom,length,20),
        new T.MeshStandardMaterial({color,metalness:.36,roughness:.38}))
      part.position.set(-.025,y-.15,-.31)
      actor.add(part)
    }
    seat(.28,.28,.074,.59,0xd83849)
    seat(.29,.29,.024,.54,0x9593b9)
    seat(.044,.054,.51,.28,0x8388a3)
    seat(.14,.275,.07,.043,0x373249)
    seat(.17,.17,.02,.21,0x88899c)
  }
  actor.position.set(x,i===0?.15:.003,z)
  const phase=i*2.4
  let next=.85+(i*1.39)%3.8, cycle=0
  actor.userData.tick=(t,camera)=>{
    actor.rotation.y=Math.atan2(camera.position.x-x,camera.position.z-z)
    const f=t*2*Math.PI/period+phase
    const inhale=.5-.5*Math.cos(f+.18*Math.sin(f))
    const lift=(i===7?.019:.013)*inhale
    chest.position.y=pivot+lift
    chest.rotation.x=.046*inhale
    chest.rotation.z=.009*Math.sin(f*.5)
    skull.rotation.x=-chest.rotation.x+.014*Math.sin(f-.7)
    skull.rotation.z=.008*Math.sin(f-.4)
    if(i===4)actor.position.y=.68+.055*Math.sin(f-.65)
    const age=t-next
    closed.value=smooth(age,0,.044)*(1-smooth(age,.118,.192))
    if(age>.2){
      cycle++
      next=t+interval*(.91+.21*Math.sin(phase+cycle*1.9))
      if((i===0||i===7||i===8)&&cycle%4===2)next=t+.105
    }
  }
  return actor
}
