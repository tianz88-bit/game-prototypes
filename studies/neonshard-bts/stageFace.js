import {cast,eyes,faceMaterial} from './cast.js'
import * as T from 'three'

// Lip centre, tangent and half-width in texture pixels.
const marks={
 P:[249,261,-0.07,8.5],
 C:[356,286,-0.35,11.6],
 P1:[296,247,-0.19,15],
 P2:[1238,218,-0.34,18],
 C1:[338,217,-0.17,13.3],
 C2:[1102,195,0.14,15.8],
 G1:[550,315,-0.43,10.4],
 G2:[1151,265,-0.31,21.6],
 I1:[375,284,-0.53,12.7],
 I2:[1203,285,-0.06,17],
 S1:[374,262,-0.39,17],
 S2:[1172,323,-0.11,18],
 G:[366,205,-0.35,17],
 I:[953,223,-0.29,15],
 S:[310,271,-0.25,10],
}
// Corner curvature, three-quarter bias, jaw range, painted microphone ID.
const styles={
 P:[-.04,-.65,.78,0],P1:[-.07,-.55,.79,0],P2:[-.10,-.18,.85,0],
 C:[.10,-.35,.74,0],C1:[-.08,-.50,.85,0],C2:[-.08,-.42,.87,0],
 G:[.05,.37,1.23,1],G1:[.02,.44,1.04,0],G2:[.08,.45,.92,0],
 I:[.04,.46,1.16,2],I1:[-.06,.42,.95,0],I2:[-.09,.30,.91,0],
 S:[.03,-.28,.82,0],S1:[-.02,-.5,.86,0],S2:[.06,-.15,.81,0]
}
export function stageFace(map,key){
  // Registered eye art only. The close-ups have their own painted expressions.
  const id={P:1,C:2,S:3}[key]
  const closed={value:0}
  const material=id===undefined
    ?new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,alphaTest:.08})
    :faceMaterial(map,cast[id][4],cast[id][5],closed,eyes[id])
  material.color.set(0xffffff)
  const applyEyes=material.onBeforeCompile
  material.customProgramCacheKey=()=>id===undefined?'singer':'singerInset'
  const song=new T.Vector2(),style=new T.Vector4(...styles[key])
  const lip=new T.Vector4(...marks[key])
  material.onBeforeCompile=s=>{
    if(id!==undefined)applyEyes(s)
    for(const [name,value] of Object.entries({song,lip,style}))s.uniforms[name]={value}
    const start=id===undefined?'vec4 cel=texture2D(map,vMapUv);':''
    s.fragmentShader='uniform vec2 song; uniform vec4 lip,style;\n'+
      s.fragmentShader.replace(id===undefined?'#include <map_fragment>':'diffuseColor*=cel;',start+`
      vec2 sizePx=vec2(textureSize(map,0));
      vec2 px=vec2(vMapUv.x,1.-vMapUv.y)*sizePx;
      // Use the painted lip tangent AND its normal. In particular, a jaw
      // opening on a tilted face should never travel straight down the screen.
      vec2 axis=normalize(vec2(1.,lip.z)),normal=vec2(-axis.y,axis.x);
      mat2 basis=mat2(axis,normal);
      vec2 d=(px-lip.xy)*basis/lip.w;
      float aa=clamp(length(fwidth(d))*.48,.018,.19);
      bool paintedOpen=style.w>0.;
      float a=song.x;
      if(abs(d.x)<1.65 && d.y>-.86 && d.y<2.12 && (paintedOpen||a>.001)){
        float x=d.x;
        float q=x*x;
        // Reconstruct from strips on either side of the old ink, in
        // linear light. Wide smiles need a deeper cut around the tongue.
        float top=paintedOpen?-.52:-.54;
        float bottom=paintedOpen?1.80-.54*q:1.02-.19*q;
        float cover=(1.-smoothstep(1.06,1.39,abs(x)))*
          smoothstep(top,top+.24,d.y)*(1.-smoothstep(bottom-.33,bottom,d.y));
        vec2 texel=vec2(1.,-1.)/sizePx;
        vec2 uv=vec2(lip.x,sizePx.y-lip.y)/sizePx;
        float sx=clamp(x,-.98,.98);
        vec3 upper=textureLod(map,uv+basis*vec2(sx,top-.09)*lip.w*texel,1.).rgb;
        vec3 lower=textureLod(map,uv+basis*vec2(paintedOpen?.05:sx*.46,paintedOpen?1.82:1.01)*lip.w*texel,1.).rgb;
        vec3 skin=mix(upper,lower,smoothstep(top,bottom,d.y));
        if(paintedOpen){
          vec2 mic=style.w==1.?vec2(350.,229.):vec2(939.,242.);
          cover*=smoothstep(.94,1.22,length((px-mic)/vec2(8.4,5.7)));
        }
        vec3 face=mix(cel.rgb,skin,cover);
        // Animated curved vermilion, corners taper differently on the
        // near and far side. Rounding narrows the lips for o and u.
        float roundness=song.y;
        float softVoice=1.-smoothstep(.87,1.,style.z);
        float width=mix(.92,.87-.15*softVoice,a)*(1.-.46*roundness);
        float u=(x-style.y*a*.11)/width;
        float arch=max(0.,1.-u*u);
        float curve=(style.x*(1.-roundness)-.19*a*softVoice)*arch+.025*u*arch;
        float upperLip=curve-.09*a*arch-.023*cos(6.*u)*arch;
        float depth=style.z*a*mix(arch,sqrt(arch),.4+.52*max(roundness,softVoice))*(1.+style.y*u*.17);
        float lowerLip=upperLip+depth;
        // Round vowels open about the centre, with a shorter horizontal span.
        float oval=sqrt(arch)*style.z*a*.50;
        upperLip=mix(upperLip,.20*a-oval,roundness);
        lowerLip=mix(lowerLip,.20*a+oval,roundness);
        float edge=max(max(upperLip-d.y,d.y-lowerLip),(abs(u)-1.)*width);
        float ink=.038+.009*abs(u);
        float inside=1.-smoothstep(-aa,aa,edge+ink*.6);
        float line=1.-smoothstep(-aa*1.55,aa*1.55,edge-ink);
        float v=clamp((d.y-upperLip)/max(.055,depth),0.,1.);
        vec3 pigment=mix(vec3(.21,.037,.042),skin,.14);
        vec3 cavity=mix(vec3(.087,.009,.024),vec3(.39,.046,.094),v);
        float tongue=smoothstep(.44,.65,v-.17*u*u+.08*u);
        cavity=mix(cavity,mix(vec3(.52,.078,.11),vec3(.90,.28,.31),v),tongue);
        float enamel=(1.-smoothstep(.07,.21,v+.14*u*u))*smoothstep(.17,.39,depth)*(1.-roundness)*(.98-.42*softVoice);
        cavity=mix(cavity,vec3(1.,.86,.77),enamel);
        float shade=d.y-lowerLip;
        face*=1.-.155*exp(-26.*shade*shade-3.9*u*u);
        face=mix(face,mix(pigment,cavity,inside),line);
        float gloss=exp(-185.*pow(abs(shade-.135),2.)-25.*u*u);
        face=mix(face,vec3(1.,.88,.81),.29*gloss);
        cel.rgb=mix(cel.rgb,face,paintedOpen?1.:smoothstep(.0,.15,a));
      }
      diffuseColor*=cel;
    `)
  }
  return {material,song,closed}
}
