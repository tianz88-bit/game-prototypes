import * as T from 'three'
import {Reflector} from 'three/examples/jsm/objects/Reflector.js'

export function street(renderer){
  const shader={
    ...Reflector.ReflectorShader,
    uniforms:{...Reflector.ReflectorShader.uniforms,clock:{value:0}},
    vertexShader:`
    uniform mat4 textureMatrix;
    varying vec4 projected; varying vec2 pos;
    void main(){
      pos=position.xy;
      projected=textureMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader:`
    uniform sampler2D tDiffuse;
    uniform float clock;
    varying vec4 projected; varying vec2 pos;
    float hash(vec2 p){
      vec3 a=fract(p.xyx*.1031);
      a+=dot(a,a.yzx+33.33);
      return fract((a.x+a.y)*a.z);
    }
    float noise(vec2 p){
      vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
    }
    void main(){
      vec2 uv=projected.xy/projected.w;
      float wet=smoothstep(.25,.78,noise(pos*1.2)*.7+noise(pos*4.)*.3);
      float grit=noise(pos*95.);
      float wave=noise(pos*vec2(17.,90.)+clock*.33)-.5;
      vec2 shift=vec2((grit-.5)*.32,wave*2.+noise(pos*18.)-.5)*(.018-.014*wet);
      vec3 refl=texture2D(tDiffuse,uv+shift).rgb;
      refl+=texture2D(tDiffuse,uv-shift*.7).rgb;
      refl+=texture2D(tDiffuse,uv+shift*.32).rgb;
      vec2 brick=pos*vec2(1.,1.65);
      brick.x+=.5*mod(floor(brick.y),2.);
      vec2 edge=abs(fract(brick)-.5);
      float gap=smoothstep(.482,.499,max(edge.x,edge.y));
      vec3 c=vec3(.019,.018,.05)*(.45+grit)+refl*(.045+.135*wet)*(.8+grit*.32);
      float stripe=1.-smoothstep(.027,.035,abs(abs(pos.x)-2.86));
      c+=stripe*step(.32,fract(pos.y*.4))*step(.23,grit)*vec3(.26,.15,.053);
      gl_FragColor=vec4(c*(1.-.64*gap),1.);
      #include <colorspace_fragment>
    }`
  }
  const road=new Reflector(new T.PlaneGeometry(8.4,28),{textureWidth:512,textureHeight:512,multisample:0,shader,clipBias:.001})
  road.rotation.x=-Math.PI/2
  const target=road.getRenderTarget()
  if(!renderer.extensions.has('EXT_color_buffer_float'))target.texture.type=T.UnsignedByteType
  return road
}
