import * as T from 'three'
import {cast,eyes,faceMaterial} from './cast.js'
import {tintedLip} from './tintedLip.js'
import {cidLip} from './cidLip.js'
import {contours} from './contours.js'

// Relative to the resting lip line. Only geometry is taken from the atlas.
const widths=[.81,.805,.46,.765,.61]
export function makeHybrid(tex,pose,anchor,custom=null){
 const lip=new T.Vector4(anchor[0],anchor[1],anchor[3],anchor[2])
 // M2 faces screen right. Mirror the vocal shape in lip space only.
 const facing=custom?.facing??(pose===2?-1:1)
 const crop=new T.Vector2(...(custom?.crop??[0,0]))
 const profile=new Float32Array(50)
 const voice=new T.Vector4()
 const closed={value:0}
 // Seam positions measured along the painted mouth in each source pose.
 const seam=custom?Float32Array.from({length:21},(_,i)=>custom.bend*(1-((i-10)/10)**2)):Float32Array.from([
  [2,2,2,2,2,2,2,2,2,2,-2,2,2,2,2,2,2,2,2,2,-2],
  [-2,-1,0,1,2,1,2,3,4,3,1,2,1,2,3,2,2,1,0,1,2],
  [1,1,2,2,2,1,1,0,-1,-2,-2,-3,-2,-3,-2,-3,-2,-2,-1,0,-1]
 ][pose],x=>x/32)
 const id=custom?.blink
 const inset=id!==undefined
 const mic=new T.Vector2(...(custom?.smile??[0,0]))
 const material=inset?faceMaterial(tex,cast[id][4],cast[id][5],closed,eyes[id]):new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,alphaTest:.08})
 material.color.set(0xffffff)
 const applyEyes=material.onBeforeCompile
 function set(weights,energy){
   const active=weights.reduce((a,b)=>a+b,0)
   profile.fill(0)
   let half=0,teeth=0,round=0
   for(let i=0;i<5;i++){
     const w=weights[i]/Math.max(.0001,active)
     if(w===0)continue
     half+=w*widths[i]
     teeth+=w*[.89,.98,.03,.90,.29][i]
     round+=w*[0,0,.85,.1,1][i]
     for(let k=0;k<25;k++){
       let [hi,lo]=contours[[1,0,2][pose]][i][k]
       const center=.5*(hi+lo)*(pose===0?.42:.82), ease=(k===0||k===24)?0:1
       const depth=(lo-hi)*ease*(.68+.32*energy)
       profile[2*k]+=w*(center-depth*.5)
       profile[2*k+1]+=w*(center+depth*.5)
     }
   }
   // The atlas has its own head tilt. Level the endpoints before applying
   // the painted angle, retaining the asymmetric vowel and smile.
   const slope=(profile[48]-profile[0])*.5
   for(let k=0;k<25;k++){
     profile[2*k]-=slope*(k/12-1)
     profile[2*k+1]-=slope*(k/12-1)
   }
   // Smooth tiny tracing errors in the individual teeth and corners.
   for(let pass=0;pass<2;pass++){
     let a=profile[0],b=profile[1]
     for(let k=2;k<48;k+=2){
       const x=profile[k],y=profile[k+1]
       profile[k]=.25*(a+2*x+profile[k+2])
       profile[k+1]=.25*(b+2*y+profile[k+3])
       a=x;b=y
     }
   }
   voice.set(half,Math.min(1,active),teeth,round*active)
 }
 // Only Myuse's seated pose is straight-on. Keep her inset blink path intact.
 const cid=custom?.cidPose,style=!custom&&pose===0?5:custom?.lipStyle
 material.customProgramCacheKey=()=>custom?.pointing?'gemma-point':style!==undefined?'tinted-'+style:cid!==undefined?'cid-hybrid-'+cid:inset?'hybrid-blink':custom?'custom-hybrid':'myuse-hybrid'
 material.onBeforeCompile=s=>{
   if(inset)applyEyes(s)
   for(let [k,value] of Object.entries({lip,profile,voice,seam,facing,crop,mic}))s.uniforms[k]={value}
   s.fragmentShader=`
   uniform vec4 lip,voice;
   ${inset?'':'uniform float closed;'}
   uniform float facing;
   uniform vec2 crop,mic;
   uniform vec2 profile[25];
   uniform float seam[21];
   float restingY(float u){
     float p=clamp(10.*u+10.,0.,19.999);
     return mix(seam[int(p)],seam[int(p)+1],fract(p));
   }
   vec2 trace(float u){
     float i=clamp(u*12.+12.,0.,23.9999);
     int k=int(i);
     float f=fract(i);
     vec2 a=profile[max(0,k-1)], b=profile[k], c=profile[k+1], d=profile[min(24,k+2)];
     return mix(b,c,f)+.5*f*(1.-f)*mix(2.*b-a-c,2.*c-b-d,f);
   }
   `+s.fragmentShader.replace(inset?'diffuseColor*=cel;':'#include <map_fragment>',`
    ${inset?'':'vec4 cel=texture2D(map,vMapUv);'}
    vec2 sizePx=vec2(textureSize(map,0));
    vec2 p=vec2(vMapUv.x,1.-vMapUv.y)*sizePx;
    if(crop.y>0.)cel.a*=smoothstep(0.,53.,min(p.x-crop.x,crop.y-p.x))*smoothstep(0.,72.,sizePx.y-p.y);
    // The resting full-body sheet includes a matching closed-eye inset.
    if(${custom?"false":"lip.w<10."} && closed>.5){
      vec2 q=p-vec2(388.,351.);
      float lid=1.-smoothstep(.77,1.,length(vec2(abs(q.x)-32.,q.y)/vec2(29.,19.)));
      cel.rgb=mix(cel.rgb,texture2D(map,vec2(84.+q.x,sizePx.y-44.-q.y)/sizePx).rgb,lid);
    }
    vec2 tangent=normalize(vec2(1.,lip.z));
    mat2 axis=mat2(tangent,vec2(-tangent.y,tangent.x));
    vec2 d=(p-lip.xy)*axis/lip.w;
    float aa=clamp(1.08*length(fwidth(d)),.064,.18);
    float activity=voice.y;
    ${style!==undefined?'const int lipStyle='+style+';'+tintedLip:cid!==undefined?'const int cidPose='+cid+';'+cidLip:`
    bool smile=mic.x!=0.;
    if((activity>.0005||smile) && abs(d.x)<1.45 && d.y>-.68 && d.y<1.85){
      // Open the painted seam. Sample the original lip pigments, corners
      // and lower-lip catchlight in their own local coordinates.
      vec2 origin=vec2(lip.x,sizePx.y-lip.y)/sizePx;
      vec2 unit=vec2(1.,-1.)*lip.w/sizePx;
      // Keep d in painted space for cleanup. Level the pointing pose by
      // eight degrees and lower the animated seam by two atlas pixels.
      vec2 mouth=${custom?.pointing?'(d-vec2(0.,.12))*mat2(.9903,.1392,-.1392,.9903)':'d'};
      float width=mix(1.,voice.x,activity)${custom?.pointing?'*.80':''};
      float u=(mouth.x+facing*.046*voice.w)/width;
      float vocalX=facing*u;
      float rest=restingY(u);
      vec2 vowel=trace(vocalX);
      ${custom?.pointing?`
      // The pointing cel has a painted open smile. Shape the opening
      // around its curved seam and bring both lips to the same corners.
      float arc=max(0.,1.-u*u);
      vec2 mid=trace(0.);
      float depth=max(0.,mid.y-mid.x);
      float opening=.78*depth*sqrt(arc)*mix(arc,1.,.55+.35*voice.w);
      float topY=arc*(.035-.22*depth-.045*u-.10*voice.w);
      vowel=vec2(topY,topY+opening);
      `:''}
      vec2 boundary=mix(vec2(rest),vowel,activity);
      float h=max(.001,boundary.y-boundary.x);
      float dy=mouth.y-boundary.x;
      float under=mouth.y-boundary.y;
      float edge=max(max(-dy,under),(abs(u)-1.)*width);
      float mask=1.-smoothstep(-aa*1.22,aa*1.22,edge);
      float v=clamp(dy/h,0.,1.);
      float outside=max(0.,abs(u)-1.);
      float sx=sign(u)*(min(1.,abs(u))+min(.36,outside*width));
      float sy=rest+min(0.,dy)+max(0.,under);
      sy=mix(sy,d.y,smoothstep(.0,.13,outside*width));
      float lock=(1.-smoothstep(.89,1.16,abs(d.x)))*
        (1.-smoothstep(.18,.54,outside*width))*
        (1.-smoothstep(.31,.62,abs(sy-rest)));
      vec2 sampleUV=origin+axis*vec2(sx,sy)*unit;
      vec3 pigment=textureLod(map,sampleUV,0.).rgb;
      // Behind a narrowed mouth, replace the old corners with nearby skin.
      float x=clamp(d.x,-1.,1.);
      vec3 high=textureLod(map,origin+axis*vec2(x*.94,-.55)*unit,1.).rgb;
      vec3 low=textureLod(map,origin+axis*vec2(x*.57,.93)*unit,1.).rgb;
      vec3 skin=mix(high,low,smoothstep(-.55,.93,d.y));
      float clear=(1.-smoothstep(1.03,1.32,abs(d.x)))*smoothstep(-.52,-.25,d.y)
        *(1.-smoothstep(.53,.85,d.y))*smoothstep(.0,.42,activity);
      vec3 base=mix(mix(cel.rgb,skin,clear),pigment,lock*(1.-.72*smoothstep(.01,.16,outside*width)));
      vec3 edgeColor=textureLod(map,origin+axis*vec2(clamp(u,-.89,.89),rest)*unit,.4).rgb;
      if(smile){
        // Sample beside the mouth, leaving the headset and jaw outside the blend.
        vec3 topSkin=textureLod(map,origin+axis*vec2(.59*x,-.38)*unit,1.).rgb;
        vec3 chin=textureLod(map,origin+axis*vec2(.12,1.49)*unit,1.).rgb;
        skin=mix(topSkin,chin,smoothstep(-.51,1.57,d.y));
        float cover=(1.-smoothstep(1.01,1.23,abs(d.x)))*smoothstep(-.48,-.24,d.y)
          *(1.-smoothstep(1.23,1.53,d.y+.55*x*x))*smoothstep(.92,1.18,length((p-mic)/vec2(8.4,5.7)));
        base=mix(cel.rgb,skin,cover);
        ${custom?.pointing?`
        float gloss=exp(-pow(abs((u-.16)*5.),2.)-pow(abs((under-.115)*15.),2.));
        base+=vec3(.11,.075,.07)*gloss*arc;
        `:''}
        edgeColor=skin*vec3(.37,.094,.13);
      }
      vec3 dark=skin*vec3(.18,.055,.065);
      vec3 cavity=mix(dark,skin*vec3(.48,.18,.24),v*v);
      float tongue=smoothstep(.47,.66,v-.26*(vocalX-.2)*(vocalX-.2)+.08*vocalX);
      cavity=mix(cavity,skin*mix(vec3(.56,.23,.32),vec3(.97,.54,.57),v),tongue);
      float band=min(.137,h*.38)*voice.z*max(0.,1.-1.25*(vocalX+.24)*(vocalX+.24));
      float enamel=(1.-smoothstep(band-aa,band+aa,dy-.015))*smoothstep(.02,.115,h)*smoothstep(.015,.08,band);
      cavity=mix(cavity,mix(skin,vec3(.98,.87,.77),.57),enamel);
      vec3 ink=mix(edgeColor,dark,.30);
      vec3 paint=mix(ink,cavity,1.-smoothstep(-aa,aa,edge+.027));
      // Preserve the exact source pixels at silence and ease the ink
      // into the opening so there is no swap of two different lip colours.
      if(smile){
        float line=1.-smoothstep(-aa,aa,edge-.032);
        cel.rgb=mix(base,mix(ink,paint,smoothstep(.0,.52,activity)),line);
      }else{
        cel.rgb=mix(cel.rgb,mix(base,paint,mask*smoothstep(.0,.52,activity)),smoothstep(.0,.23,activity));
      }
    }
    `}
    diffuseColor*=cel;
   `)
 }
 return {material, closed, song:{set(open,round,line,t,scored){
   const weights=line?sampleCues(line,t):scored??[0,0,0,0,0]
   const strength=weights.reduce((s,w,i)=>s+w*[1,.36,.53,.72,.83][i],0)
   set(weights,Math.min(1,open/Math.max(.001,strength)))
 }}}
}

// Integrate a triangular time window over the vowel timeline. Shape weights
// do not jump when the vocal level crosses a threshold.
export function sampleCues(line,t){
 const weights=[0,0,0,0,0], words=line[4]?line[4].split(' '):[]
 const integral=x=>x<=-1?0:x>=1?1:x<0?.5*(1+x)**2:1-.5*(1-x)**2
 for(let i=0;i<words.length;i+=2){
  let start=line[0]+Number(words[i]),end=words[i+2]?line[0]+Number(words[i+2]):line[5]
  let dt=(end-start)/words[i+1].length
  for(const v of words[i+1]){
    let j='aiueo'.indexOf(v)
    if(j>=0)weights[j]+=integral((start+dt-t)/.113)-integral((start-t)/.113)
    start+=dt
  }
 }
 return weights
}
