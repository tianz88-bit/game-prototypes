import * as T from 'three'

// Coordinates in source pixels. Lip centre at the top of the singing mouth,
// eye centres measured separately so the fringe and headset stay registered.
const shut=[0,0,0,0]
const marks={
 P:[[249,261,-.03,8],[226,228,-.3,7],[266,213,-.3,15]],
 C:[[357,288,-.31,8],[318,257,-.29,12],[366,241,-.34,15]],
 P1:[[296,247,-.16,16],[252,202,-.35,10],[316,173,-.34,22]],
 P2:[[1238,218,-.32,19],shut,shut],
 C1:[[337,217,-.1,13],[309,178,-.4,9],[362,157,-.27,18]],
 C2:[[1101,195,.13,16],shut,shut],
 G1:[[550,315,-.42,17],[480,271,-.32,26],[560,245,-.32,21]],
 G2:[[1151,265,-.31,22],shut,shut],
 I1:[[375,284,-.53,15],[314,246,-.22,24],[386,216,-.48,15]],
 I2:[[1203,285,-.06,19],[1149,232,.05,25],[1227,229,-.12,22]],
 S1:[[374,262,-.31,17],shut,shut],
 S2:[[1172,323,-.08,19],[1205,246,-.28,25],shut],
 G:[[366,205,-.36,16],[317,181,-.31,20],[381,158,-.42,16]],
 I:[[953,223,-.29,14],[908,191,-.22,18],[971,177,-.43,14]],
 S:[[309,271,-.24,9],[319,226,-.43,16],[0,0,0,0]]
}
export function stageFace(map,key){
  const material=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,alphaTest:.08})
  const song=new T.Vector4()
  const [lip,eyeA,eyeB]=marks[key].map(v=>new T.Vector4(...v))
  material.onBeforeCompile=s=>{
    for(const [name,value] of Object.entries({song,lip,eyeA,eyeB}))s.uniforms[name]={value}
    s.fragmentShader=`
      uniform vec4 song,lip,eyeA,eyeB;
      vec2 relativeTo(vec2 p,vec4 mark){
        vec2 d=p-mark.xy;
        return vec2(d.x,d.y-mark.z*d.x)/mark.w;
      }
      vec3 eyelid(vec3 col,vec2 p,vec4 mark){
        if(mark.w<1.)return col;
        vec2 d=relativeTo(p,mark);
        float x=d.x*d.x;
        float mask=1.-smoothstep(.74,1.12,x+2.*d.y*d.y);
        vec3 skin=vec3(.98,.62,.59)*(.94+.12*d.y);
        float y=d.y-.13+(.38*song.w-.16)*(1.-x);
        float lash=1.-smoothstep(.055,.14,abs(y)+.065*x);
        return mix(col,mix(skin,vec3(.063,.009,.036),lash),mask*song.z);
      }
    `+s.fragmentShader.replace('#include <map_fragment>',`
      vec2 sizePx=vec2(textureSize(map,0));
      vec2 px=vec2(vMapUv.x,1.-vMapUv.y)*sizePx;
      vec4 cel=texture2D(map,vMapUv);
      vec2 d=relativeTo(px,lip);
      bool alt=sizePx.x>1500.;
      float base=lip.w<10.||alt?0.:1.;
      float q=d.x*d.x;
      // Keep the old painted smile and the microphone out of the skin sample.
      vec2 ref=vec2(lip.x-4.,lip.y-6.)/sizePx;
      vec3 skin=textureLod(map,vec2(ref.x,1.-ref.y),1.).rgb;
      float top=-.36+.09*q;
      float bottom=mix(.55,1.62,base)-.47*q;
      float cover=(1.-smoothstep(1.04,1.32,abs(d.x)))*smoothstep(top,top+.24,d.y)
        *(1.-smoothstep(bottom-.27,bottom,d.y));
      vec2 mic=lip.w>15.?vec2(350.,229.):vec2(939.,242.);
      cover*=mix(1.,smoothstep(.95,1.22,length((px-mic)/vec2(8.,5.5))),base);
      cel.rgb=mix(cel.rgb,skin*(1.-.045*d.y),cover);
      if(alt){
        float area=(1.-smoothstep(1.,1.29,abs(d.x)))*(1.-smoothstep(.21,.52,abs(d.y)));
        cel.rgb=mix(texture2D(map,vMapUv).rgb,skin,area*smoothstep(.0,.13,song.x));
      }
      float a=song.x;
      float width=.83+.16*a-.34*song.y;
      float x=d.x/width;
      float y=d.y-.14*base+.09*x*x*(1.-song.y);
      float h=.079+a*(.45+.13*base);
      float v=(y-.67*(h-.055))/h;
      float edge=v*v+x*x;
      vec3 inside=mix(vec3(.15,.012,.032),vec3(.84,.17,.24),smoothstep(.04,.38,v-.29*x*x));
      inside=mix(inside,vec3(1.,.86,.79),smoothstep(.32,.62,a)*(1.-song.y)*(1.-smoothstep(-.65,-.48,v)));
      vec3 ink=vec3(.18,.026,.045);
      vec3 mouth=mix(ink,inside,smoothstep(.05,.32,a)*(1.-smoothstep(.54,1.,edge)));
      cel.rgb=mix(cel.rgb,mouth,(1.-smoothstep(.50,1.58,edge))*(alt?smoothstep(0.,.13,a):1.));
      if(song.z>0.)cel.rgb=eyelid(eyelid(cel.rgb,px,eyeA),px,eyeB);
      diffuseColor*=cel;
    `)
  }
  return {material,song}
}
