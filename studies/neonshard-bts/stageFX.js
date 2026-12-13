import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

// Extrude across the projected tangent, so the bloom stays soft even when
// the orbit is almost edge-on. One transparent draw per orbit.
export function lightOrbit(radius,phase,hot,cool){
 const geo=new T.PlaneGeometry(1,1,160,1)
 geo.boundingSphere=new T.Sphere(new T.Vector3(),radius*1.13)
 const material=new T.ShaderMaterial({
   uniforms:{radius:{value:radius},phase:{value:phase},cue:{value:new T.Vector2()},
     hot:{value:new T.Color(hot)},cool:{value:new T.Color(cool)}},
   transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
   vertexShader:`
     uniform float radius;
     varying vec2 path;
     void main(){
       float a=uv.x*6.2831853;
       path=vec2(a,uv.y*2.-1.);
       vec2 dir=vec2(cos(a),sin(a));
       vec4 p=modelViewMatrix*vec4(dir*radius,0.,1.);
       vec3 tangent=mat3(modelViewMatrix)*vec3(-dir.y,dir.x,0.);
       vec2 slope=tangent.xy*(-p.z)+p.xy*tangent.z;
       vec2 normal2=vec2(-slope.y,slope.x)/max(length(slope),.0001);
       p.xy+=normal2*path.y*.081*radius*length(modelViewMatrix[0].xyz);
       gl_Position=projectionMatrix*p;
     }`,
   fragmentShader:`
     varying vec2 path;
     uniform float phase;
     uniform vec2 cue;
     uniform vec3 hot,cool;
     void main(){
       float a=path.x+phase,t=cue.x,pulse=cue.y;
       float flow=2.*a-t*1.56;
       float crest=pow(.5+.5*cos(flow),8.);
       float flare=pow(.5+.5*cos(flow),190.);
       float x=path.y-.045*sin(5.*a+t);
       float w=max(.032,.56*fwidth(x));
       float core=1.-smoothstep(.01,.038+w,abs(x));
       float haze=exp(-abs(x)*5.4);
       float echo=abs(x-.19-.068*sin(4.*a-t));
       float trace=(1.-smoothstep(.01,w+.025,echo))*smoothstep(.18,.88,cos(7.*a+t));
       float strength=.22+.34*smoothstep(-.95,.7,sin(a*3.+t*.63))+.44*crest;
       vec3 tint=mix(cool,hot,.52+.45*sin(a-t*.8));
       vec3 light=tint*(haze*.76+trace*.48)+mix(tint,vec3(1.),.64)*core;
       light=light*strength*(.72+.39*pulse)+flare*exp(-abs(x)*3.6)*vec3(.88,.68,.53);
       gl_FragColor=vec4(light,1.-smoothstep(.76,1.,abs(x)));
     }`
 })
 material.forceSinglePass=true
 const ring=new T.Mesh(geo,material)
 ring.renderOrder=-1
 return ring
}

export function casing(w,h,d){
 return new RoundedBoxGeometry(w,h,d,2,Math.min(.032,.22*Math.min(w,h,d)))
}

// Narrow neon strip reflections complement the alley point lights without
// adding extra light passes to every object in the street.
export function lacquer(color,metalness=.42,roughness=.36){
 const material=new T.MeshStandardMaterial({color,metalness,roughness})
 material.onBeforeCompile=shader=>{
   if(material.defines.COIN_RELIEF){
     shader.vertexShader='varying vec2 coinXY;\n'+shader.vertexShader.replace('#include <project_vertex>',
       '#include <project_vertex>\n coinXY=(mvPosition.xy-modelViewMatrix[3].xy)/.068;')
     shader.fragmentShader='varying vec2 coinXY;\n'+shader.fragmentShader
   }
   shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
     vec3 v=normalize(vViewPosition);
     vec3 r=transformDirectionByInverseViewMatrix(reflect(-v,normal),viewMatrix);
     float grazing=pow(1.-clamp(dot(v,normal),0.,1.),3.);
     float strip=pow(max(0.,1.-abs(r.y-.41)),22.);
     vec3 neon=mix(vec3(.06,.67,1.),vec3(1.,.08,.34),smoothstep(-.65,.55,r.x));
     outgoingLight+=(strip*.58+grazing*.28)*mix(neon,diffuseColor.rgb,.42);
     #ifdef COIN_RELIEF
       float beam=coinXY.y-.57*coinXY.x+.54*r.y+.27*r.x;
       float edge=length(coinXY);
       float glint=pow(max(0.,dot(normal,normalize(vec3(-.48,.55,1.)))),12.);
       outgoingLight*=.96-.44*smoothstep(.66,.82,edge)*(1.-smoothstep(.82,.92,edge));
       outgoingLight+=vec3(1.,.69,.30)*(.37*exp(-9.*beam*beam)+.61*glint+.12*max(0.,coinXY.y));
     #endif
     #include <opaque_fragment>
   `)
 }
 return material
}

export function spill(group,soft,color,x,y,z,w,h,opacity){
 const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({
   map:soft,color,transparent:true,opacity,blending:T.AdditiveBlending,depthWrite:false
 }))
 m.position.set(x,y,z);group.add(m)
 return m
}
