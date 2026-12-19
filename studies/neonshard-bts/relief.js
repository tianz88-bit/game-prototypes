import * as T from 'three'

// Coordinates in local artwork units, independent of the live atlas crop.
// Keep the jaw and mouth on one plane. Recess peripheral locks and the hem.
// The original UVs (including the registered eyelid inset) are untouched.
export function relief(geo,w,h,eyeX,eyeY,shoulder,hip){
  const pos=geo.attributes.position, channels=[]
  const ramp=(v,a,b)=>T.MathUtils.smoothstep(v,a,b)
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=h-pos.getY(i)
    const dx=Math.abs(x-eyeX), radius=Math.max(.081,shoulder-eyeY)
    const head=1-ramp(y,shoulder,shoulder+.11)
    const edge=ramp(dx,radius*.93,radius*1.83)
    const body=ramp(y,shoulder-.03,shoulder+.12)*(1-ramp(y,hip,hip+.25))
    const hem=ramp(y,hip,hip+.22)*(1-ramp(y,h-.22,h))
    const outer=ramp(Math.abs(x),.12,.31)
    const lock=edge*head
    const depth=.044*head*(1-edge)+.029*body*(1-outer)-.024*lock-.028*hem*outer
    pos.setZ(i,depth)
    channels.push(lock,hem*outer,Math.sign(x-eyeX)*edge,body*outer)
  }
  geo.setAttribute('layerFlow',new T.Float32BufferAttribute(channels,4))
}
export function illuminate(mat,i){
  const before=mat.onBeforeCompile, baseKey=mat.customProgramCacheKey()
  const cue=new T.Vector4(),ink=new T.Color([0xff9ccb,0xe0dfff,0xffbe76,0x38cfff,0xb474ff,0xff547f,0x789aff,0x24e8ff,0xffae57][i])
  mat.customProgramCacheKey=()=>baseKey+'-relief2'
  mat.onBeforeCompile=(s,r)=>{
    before.call(mat,s,r)
    s.uniforms.sceneCue={value:cue};s.uniforms.localInk={value:ink}
    s.vertexShader='attribute vec4 layerFlow; uniform vec4 sceneCue; varying vec2 edgeLight;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float t=sceneCue.x;
      float drift=sin(t*2.1+position.y*5.)+.36*sin(t*3.8+position.x*4.);
      float silk=sin(t*1.72-position.y*6.);
      transformed.x+=sceneCue.y*(layerFlow.x*.007*drift+layerFlow.y*.012*silk);
      transformed.z+=sceneCue.y*(layerFlow.x*.009*silk+layerFlow.y*.014*drift+layerFlow.w*.009*sceneCue.z);
      edgeLight=vec2(layerFlow.z,position.y);
    `)
    s.fragmentShader='uniform vec4 sceneCue; uniform vec3 localInk; varying vec2 edgeLight;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
      float sideLight=abs(edgeLight.x);
      float sweep=exp(-14.*pow(abs(edgeLight.y-1.+.80*sin(sceneCue.x*1.45)),2.));
      vec3 tone=mix(vec3(.16,.45,.93),localInk,smoothstep(-.9,.9,edgeLight.x));
      outgoingLight+=tone*sideLight*(.038+.13*sceneCue.z+.08*sweep*sceneCue.y)
        +sceneCue.w*vec3(.21,.115,.047)*(.16+sideLight);
      #include <opaque_fragment>
    `)
  }
  return cue
}
