import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
const {sin,cos,PI}=Math
const tau=2*PI
function cetacean(){
  // Tapered body, flexible tail stock, swept flukes and pectoral fins.
  const parts=[],vertices=[],faces=[]
  const rings=[[-.58,.01],[-.55,.105],[-.46,.166],[-.26,.19],[-.12,.18],[.04,.135],[.19,.093],[.35,.05],[.51,.028]]
  for(const [j,[x,r]] of rings.entries())for(let k=0;k<16;k++){
    const a=tau*k/16
    vertices.push(x,r*cos(a)*.89+x*x*.13,r*sin(a))
    const p=j*16+k,q=j*16+(k+1)%16
    if(j)faces.push(p-16,q-16,p,p,q-16,q)
  }
  const body=new T.BufferGeometry()
  body.setAttribute('position',new T.Float32BufferAttribute(vertices,3));body.setIndex(faces)
  parts.push(body.toNonIndexed())
  for(const side of [-1,1]){
    for(const points of [
      [[.43,.03,0],[.52,.04,.24],[.63,.06,.36],[.6,.05,.13],[.52,.03,0]],
      [[-.32,0,.1],[-.15,-.12,.31],[.06,-.19,.43],[-.05,-.08,.22],[-.15,0,.1]]
    ]){
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(points.flatMap(([x,y,z])=>[x,y,z*side]),3))
      g.setIndex([0,1,2,0,2,3,0,3,4]);parts.push(g.toNonIndexed())
    }
  }
  const geo=mergeGeometries(parts),clock={value:0}
  const mat=new T.ShaderMaterial({uniforms:{clock},side:T.DoubleSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`uniform float clock; varying vec3 pos; varying vec3 view;
    void main(){pos=position;pos.y+=smoothstep(-.15,.62,pos.x)*.16*sin(clock*3.-pos.x*3.);
    vec4 v=modelViewMatrix*vec4(pos,1.);view=v.xyz;gl_Position=projectionMatrix*v;}`,
    fragmentShader:`varying vec3 pos; varying vec3 view;
    void main(){vec3 n=normalize(cross(dFdx(view),dFdy(view)));
    float rim=pow(1.-abs(dot(n,normalize(view))),2.);
    float stripes=smoothstep(.6,1.,cos(pos.y*290.));
    float eye=1.-smoothstep(.009,.018,length(pos.xy-vec2(-.33,.015)));
    gl_FragColor=vec4(mix(vec3(.04,.49,1.),vec3(.75,1.,1.),rim+eye),.36+.55*rim+.22*stripes+eye);}`})
  const fish=new T.Mesh(geo,mat)
  fish.scale.setScalar(1.24)
  fish.userData.clock=clock
  return fish
}

export function district({scene,people,camera,windows,soft}){
  // Separate car walls, ends and running gear. The viaduct continues into
  // lined portals in the 4 m break in the buildings centred on z = -4.
  const train=new T.Group()
  const steel=new T.MeshLambertMaterial({color:0x3a3c52})
  const enamel=new T.MeshBasicMaterial({color:0x141529})
  const stripe=new T.MeshBasicMaterial({color:0x75dfe8})
  const side=new T.MeshBasicMaterial({map:windows})
  const unit=new T.BoxGeometry()
  function bar(parent,material,x,y,z,w,h,d){
    const part=new T.Mesh(unit,material)
    part.scale.set(w,h,d);part.position.set(x,y,z);parent.add(part)
  }
  bar(scene,steel,0,4.81,-4,38,.44,2.95)
  for(const sign of [-1,1]){
    bar(scene,enamel,0,4.78,-4+sign*1.48,16,.27,.07)
    bar(scene,stripe,0,4.72,-4+sign*1.52,8.3,.028,.04)
    bar(scene,steel,0,5.10,-4+sign*.7,38,.15,.13)
    bar(scene,steel,sign*3.54,4.12,-4,.39,.94,2.93)
  }
  // Exposed underside visible on foot, with cross beams and service lights.
  for(let j=-4;j<=4;j++){
    bar(scene,enamel,j*.78,4.53,-4,.115,.15,2.91)
    if(j%3===0)bar(scene,stripe,j*.78,4.447,-4,.074,.026,1.23)
  }
  for(const z of [-5.16,-2.84])bar(scene,steel,0,4.38,z,7.33,.17,.16)
  const coaches=[]
  for(let i=-2;i<=2;i++){
    const x=i*6.6
    const wall=side.clone()
    coaches.push({wall,x})
    bar(train,[enamel,enamel,steel,enamel,wall,wall],x,6.48,0,6.37,2.08,2.24)
    bar(train,steel,x,7.56,0,6.32,.09,2.1)
    bar(train,enamel,x,5.31,0,5.64,.265,1.86)
    if(i<2)bar(train,enamel,x+3.3,6.41,0,.24,1.9,1.68)
  }
  const lamp=new T.PointLight(0xff945c,0,9,1.5)
  // Give the corridor depth even between services.
  const edge=new T.MeshBasicMaterial({color:0xff9055})
  for(const sign of [-1,1]){
    // Keep the track open at both ends. The cars dim inside the tunnels.
    for(let j=0;j<4;j++){
      const x=sign*(4.35+j*3.6)
      bar(scene,steel,x,7.79,-4,.24,.2,3.17)
      bar(scene,edge,x,7.675,-4,.16,.03,1.25)
    }
  }
  const whale=cetacean()
  scene.add(train,lamp,whale)
  const mist=[]
  for(let i=0;i<8;i++){
    const s=new T.Sprite(new T.SpriteMaterial({map:soft,transparent:true,opacity:.12,depthWrite:false}))
    people[0].children[0].add(s);mist.push(s)
  }
  const puddles=new T.InstancedMesh(new T.RingGeometry(.94,1,22).rotateX(-PI/2),new T.MeshBasicMaterial({color:0x94dbff,transparent:true,opacity:.24,depthWrite:false}),96)
  const m=new T.Matrix4()
  scene.add(puddles);puddles.frustumCulled=false
  const sparks=new T.BufferGeometry(),positions=new Float32Array(96*3)
  sparks.setAttribute('position',new T.BufferAttribute(positions,3))
  const points=new T.Points(sparks,new T.PointsMaterial({map:soft,size:.078,color:0x86eeff,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
  scene.add(points);points.frustumCulled=false
  const orbit=new T.Group()
  for(const r of [.67,.78]){
    const ring=new T.Mesh(new T.TorusGeometry(r,.005,5,64),new T.MeshBasicMaterial({color:0xdc92ff,transparent:true,opacity:.75,depthWrite:false}))
    ring.rotation.x=r*2;orbit.add(ring)
  }
  scene.add(orbit)
  const path=t=>[1.98*cos(t*.57)-.38,2.35+.34*sin(t*1.14),1.08*sin(t*.57)-.18]
  let skate=0
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  let depart=-4.5
  const update=(t,dt)=>{
    const x=((t-depart)%24)*6-36
    train.visible=x<36;train.position.set(x,0,-4)
    for(const car of coaches)car.wall.color.setScalar(1-.98*T.MathUtils.smoothstep(Math.abs(car.x+x),6,13))
    lamp.position.set(x+15,4.4,-2.38);lamp.intensity=reduced?0:45
    const [wx,wy,wz]=path(t)
    whale.position.set(wx,wy,wz);whale.rotation.y=Math.atan2(.55*cos(t*.57),sin(t*.57))
    whale.rotation.z=-.16*cos(t*1.14);whale.userData.clock.value=t
    orbit.position.copy(people[4].position);orbit.position.y+=.23
    orbit.rotation.set(.24*sin(t),t*.5,.14)
    const cid=people[7],player=camera.position
    const next=skate+dt*.69,z=6.32+.94*sin(next)
    if(!reduced&&Math.hypot(player.x-cid.position.x,player.z-z)>.98){
      skate=next;cid.position.z=z;cid.userData.shadow.position.z=z
    }
    mist.forEach((s,i)=>{
      const a=(t*.77+i/8)%1
      s.visible=people[0].userData.sector===7
      s.position.set(.15+.04*sin(5*a+t*3),.73+.38*a,.03)
      s.scale.set(.075+.12*a,.14+.1*a,1);s.material.opacity=.16*sin(a*PI)
    })
    for(let i=0;i<96;i++){
      const a=(t*.83+i*.617)%1,r=.008+.14*a
      m.makeScale(r*(1-a**9),1,r*(1-a**9)).setPosition(3.21*sin(i*213),.009,13*cos(i*37))
      puddles.setMatrixAt(i,m)
      const [u,v,w]=path(t-(i%32)*.055)
      positions.set([u+.19*sin(i*23),v+.18*sin(i*11+t),w+.24*cos(i*9)],i*3)
    }
    puddles.instanceMatrix.needsUpdate=true;sparks.attributes.position.needsUpdate=true
    for(const p of people){
      const a=reduced?0:1/(1+p.position.distanceToSquared(lamp.position)*.14)
      p.children[0].material.color.setRGB(.9+.83*a,.88+.32*a,.99-.12*a)
    }
  }
  update.depart=t=>{depart=t-2.34}
  update.crossing=t=>(t-depart)%24<9.5
  return update
}
