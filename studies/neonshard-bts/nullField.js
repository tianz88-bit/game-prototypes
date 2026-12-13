import * as T from 'three'
import {period,chorus} from './slip.js'

// Propagating wavefronts use song time so seeks and pauses are deterministic.
export function nullField(group){
  // Keep the painted shutter visible through the field, at lower contrast.
  const backdrop=new T.Mesh(new T.PlaneGeometry(9,6),new T.MeshBasicMaterial({
    color:0x110b30,transparent:true,opacity:.63,depthWrite:false,depthTest:false
  }))
  backdrop.renderOrder=-3
  backdrop.position.set(0,1.3,-.065)
  group.add(backdrop)
  const u={value:new T.Vector4()}
  const surface=new T.Mesh(new T.PlaneGeometry(3,3),new T.ShaderMaterial({
    uniforms:{cue:u},transparent:true,depthWrite:false,depthTest:false,blending:T.AdditiveBlending,
    vertexShader:`varying vec2 p;
      void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 p;
      uniform vec4 cue;
      float glow(float x,float width){return exp(-abs(x)/width);}
      void main(){
        float t=cue.x,hit=cue.y,opening=cue.z;
        float r=length(p);
        if(r>1.)discard;
        float a=atan(p.y,p.x);
        float d=r-.55-.028*hit-.147*opening;
        float arc=1.-smoothstep(.0,.09,opening-abs(p.x)*1.4);
        float ripple=fract(t*.5-r*1.6);
        float wave=glow(ripple-.5,.016)*(1.-smoothstep(.39,.63,r));
        float sweep=pow(.5+.5*cos(3.*a-t*.81),12.);
        float rim=glow(d,max(.004,fwidth(d)*.65))+.35*glow(d,.038);
        float corona=glow(d,.077)*(.09+.21*sweep+.08*hit);
        rim*=.68+.28*sweep+.15*sin(5.*a+t*.34);
        float filaments=glow(d-.022*sin(6.*a+t*1.57),.003)
          +glow(d+.041+.012*cos(a*4.-t*1.57),.002);
        float sparks=pow(max(0.,cos(a*48.)),40.)*glow(d+.072,.006);
        vec3 hue=mix(vec3(.21,.59,1.),vec3(.79,.27,1.),.5+.5*sin(3.*a-t*.45));
        float power=(rim+corona+.45*filaments+.84*sparks)*arc*(.62+hit*.42)
          +wave*(.38+hit*.77)*(1.-opening);
        gl_FragColor=vec4(hue*power+vec3(.41,.32,.46)*pow(rim,3.)*arc, cue.w);
      }`
  }))
  surface.position.set(0,1.33,-.035)
  surface.renderOrder=-2
  group.add(surface)
  return (t,pulse,soft,close)=>{
    const open=T.MathUtils.smoothstep(t,126.7,130)*(1-T.MathUtils.smoothstep(t,144,148))
    const beat=(t-40.06)/period
    const hit=soft?.18*pulse:pulse*.78+.22*Math.exp(-5*(beat-Math.floor(beat)))
    backdrop.material.opacity=.62-.24*open
    const fade=1-T.MathUtils.smoothstep(t,159,171)
    surface.scale.setScalar((close?.52:.88)*(1+.045*hit))
    surface.position.y=close?1.43:1.28
    u.value.set(soft?0:beat,hit,open,fade*(chorus(t)?.93:.68))
  }
}
