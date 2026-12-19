import * as T from 'three'

// A short burst and its delayed runoff share one slot. Keep earlier impacts
// alive across a rapid burst without allocating any objects per frame.
export function impacts(scene){
 const plane=new T.PlaneGeometry(1,1)
 function patch(floor){
   const mesh=new T.Mesh(plane,new T.ShaderMaterial({
     uniforms:{age:{value:0},hue:{value:new T.Color()}},
     transparent:true,depthWrite:false,side:T.DoubleSide,
     vertexShader:`varying vec2 q;
       void main(){q=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
     fragmentShader:`varying vec2 q; uniform float age; uniform vec3 hue;
       float line(float d,float w){return 1.-smoothstep(w,w+max(fwidth(d),.004),abs(d));}
       void main(){
         float t=age,r=length(q),a=atan(q.y,q.x+.00001);
         float k=sin(a*7.+t)*.5+sin(a*13.-t)*.32+cos(a*19.)*.18;
         ${floor?`
           float d=r+.023*k*r;
           float w=sqrt(t)*.89;
           float ring=line(d-w,.008)+.55*line(d-w+.13,.006)+.26*line(d-w+.22,.004);
           float shine=.66+.24*sin(a*3.)+.1*k;
           float pool=(1.-smoothstep(.05,.56,d))*smoothstep(0.,.12,t);
           gl_FragColor=vec4(mix(vec3(.035,.12,.19),hue,min(1.,ring)),(ring*shine+.32*pool)*(1.-t)*(1.-smoothstep(.88,1.,r)));
         `:`
           float wave=.29+.13*k+.36*pow(abs(k),4.);
           float rim=line(r-wave,.018);
           float spray=line(r-wave-.137,.017)*smoothstep(.53,.78,k);
           float foam=1.-smoothstep(.03,wave+.04,r);
           gl_FragColor=vec4(mix(hue,vec3(1.),.74*rim+spray),(.68*foam+rim+spray)*(1.-t*t));
         `}
       }`
   }))
   mesh.visible=false;mesh.renderOrder=3
   if(floor)mesh.rotation.x=-Math.PI/2
   scene.add(mesh)
   return mesh
 }
 const slots=Array.from({length:5},()=>({burst:patch(false),ring:patch(true),age:9}))
 let next=0
 return {
   hit(point,id,camera,low){
     const s=slots[next++%slots.length]
     s.age=0;s.low=low;s.delay=Math.sqrt(Math.max(0,point.y)*.204)+(id===4?.35:0)
     s.burst.position.copy(point).lerp(camera.position,.035)
     s.burst.quaternion.copy(camera.quaternion)
     s.burst.material.uniforms.hue.value.setRGB(...(id===4?[.74,.53,1]:[.24,.81,1]))
     s.ring.material.uniforms.hue.value.setRGB(.48,.89,1)
     s.ring.position.set(point.x,.025,point.z)
     if(id===1)s.ring.position.addScaledVector(new T.Vector3(1,0,0).applyQuaternion(camera.quaternion),s.delay*1.65)
   },
   update(dt){
     for(const s of slots){
       if(s.age>=9)continue
       s.age+=dt
       const t=s.age/.31,r=(s.age-s.delay)/1.16
       s.burst.visible=t<1;s.ring.visible=r>=0&&r<1
       if(s.burst.visible){
         s.burst.material.uniforms.age.value=t
         s.burst.scale.setScalar(s.low?.28:.09+.74*Math.sqrt(t))
       }
       if(s.ring.visible){
         s.ring.material.uniforms.age.value=r
         s.ring.scale.setScalar(s.low?.55:1.05)
       }
       if(r>=1)s.age=9
     }
   }
 }
}

// Sprite-local coordinates keep highlights inside the alpha silhouette.
export function runoff(mat){
 const previous=mat.onBeforeCompile,key=mat.customProgramCacheKey()
 const wet={value:new T.Vector2()}
 mat.customProgramCacheKey=()=>key+'-runoff'
 mat.onBeforeCompile=(s,r)=>{
   previous.call(mat,s,r)
   s.uniforms.wet=wet
   s.fragmentShader='uniform vec2 wet;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
     vec2 grid=vMapUv*vec2(22.,32.);
     float seed=fract(sin(floor(grid.x)*67.23)*542.3);
     grid.y+=seed*11.+wet.x*(2.+5.*seed);
     float drop=fract(sin(dot(floor(grid),vec2(9.7,41.9)))*874.);
     vec2 rel=fract(grid)-vec2(.20+.60*fract(drop*12.7),.31+.21*fract(drop*33.));
     rel.y*=.76;
     rel*=.92+.82*fract(drop*7.3);
     float d=length(rel);
     float bead=(1.-smoothstep(.105,.16,d))*step(.75,drop);
     float glint=1.-smoothstep(.024,.085,length(rel-vec2(-.036,.052)));
     float trail=(1.-smoothstep(.009,.061,abs(rel.x)))*smoothstep(.0,.14,rel.y)*(1.-smoothstep(.16,.4,rel.y))*step(.79,drop);
     float mask=wet.y*(1.-smoothstep(.75,.9,vMapUv.y));
     outgoingLight+=mask*(vec3(.13,.59,.94)*(.39*trail+.59*bead)+vec3(.88)*glint*bead);
     #include <opaque_fragment>
   `)
 }
 return wet.value
}
