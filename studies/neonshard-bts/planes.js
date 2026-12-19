import * as T from 'three'

// Back hair, cloth, body, bangs, sleeve/arm, prop. Distances in metres
// relative to the existing skinned body. Small enough for the painted overlap.
export const planes=[-.047,-.032,0,.012,.026,.038]
export const idleKey=(i,index,hero)=>index===hero?'b'+i:'d'+i+index
export const concertKey=(i,mark)=>mark.length===2?'s'+i+mark[1]:i===0||i===8?'s'+i+'0':'b'+i

// Motion driven by simulation/song time. A held frame does not keep swaying.
// Substeps keep the springs stable at low FPS. Reset on cuts and seeks.
export function follow(s,t,target,k){
 let dt=t-s.t
 s.t=t
 if(!Number.isFinite(dt)||dt<0||dt>.22){s.x=target;s.v=0;return target}
 while(dt>0){
   const h=Math.min(dt,1/90)
   s.v+=(k*(target-s.x)-1.32*Math.sqrt(k)*s.v)*h
   s.x+=s.v*h
   dt-=h
 }
 return s.x
}

const depthFiles=import.meta.env ? import.meta.glob('./art/depth/*.webp',{eager:true,query:'?url',import:'default'}) : {}
const loader=new T.TextureLoader(),pool=new Map()
function depth(key){
 let entry=pool.get(key)
 if(entry){
   pool.delete(key);pool.set(key,entry)
   return entry.map
 }
 const url=depthFiles['./art/depth/'+key+'.webp']
 if(!url)return null
 entry={map:null}
 pool.set(key,entry)
 loader.load(url,tex=>{
   if(pool.get(key)!==entry){tex.dispose();return}
   tex.generateMipmaps=false
   tex.minFilter=tex.magFilter=T.NearestFilter
   tex.colorSpace=T.NoColorSpace
   entry.map=tex
 },undefined,()=>{entry.failed=true})
 if(pool.size>26){
   const oldest=pool.keys().next().value
   pool.get(oldest).map?.dispose()
   pool.delete(oldest)
 }
 return null
}

const rayShader=`
 uniform sampler2D cutMap;
 uniform vec4 rect,kinetics;
 uniform vec3 incidence;
 uniform float zPlanes[6];
 varying vec2 viewSlope;
 // Project the viewing ray onto each parallel layer in local artwork UV.
 // Resolve front to back before eyelid and lip shading, keeping their
 // registrations intact. The right half stores bleed behind a cut.
 vec3 partAt(vec2 p){
   if(any(lessThan(p,vec2(0.)))||any(greaterThanEqual(p,vec2(1.))))return vec3(0.);
   return textureLod(cutMap,vec2(.5*p.x,p.y),0.).rgb;
 }
 vec2 reproject(vec2 raw,out vec3 surface,out vec3 repair){
   vec2 here=(raw-rect.xy)/rect.zw;
   vec3 base=partAt(here);
   float height=here.y;
   float anchored=smoothstep(.08,.35,height);
   vec2 ray=clamp(viewSlope+incidence.xy,vec2(-.42,-.22),vec2(.42,.22));
   surface=base;
   repair=vec3(0.);
   for(int j=5;j>=0;j--){
     float lag=j==0?kinetics.x:j==1?kinetics.y:j==3?kinetics.x*.17:j==4?kinetics.z:j==5?kinetics.z*.88:0.;
     vec2 displacement=ray*zPlanes[j]+vec2(lag,lag*.17);
     vec2 p=here+anchored*displacement*vec2(kinetics.w,incidence.z);
     vec3 m=j==2?base:partAt(p);
     if(abs(m.r*255.-float(j+1)*36.)<12.){
       surface=m;
       return rect.xy+p*rect.zw;
     }
   }
   if(base.r>.01){
     vec3 bleed=textureLod(cutMap,vec2(.5+.5*here.x,here.y),0.).rgb;
     if(dot(bleed,bleed)>.00005)repair=pow(bleed,vec3(2.2));
     // Fall back to original paint where there is no reconstructed overlap.
   }
   return raw;
 }
`
export function layerRig(mat,w,h,rectangle=[0,0,1,1]){
 const prior=mat.onBeforeCompile,code=mat.customProgramCacheKey()
 const uniforms={
   cutMap:{value:null},rect:{value:new T.Vector4(...rectangle)},
   incidence:{value:new T.Vector3(0,0,1/h)},kinetics:{value:new T.Vector4(0,0,0,1/w)},
   zPlanes:{value:planes},rigEnabled:{value:false}
 }
 mat.customProgramCacheKey=()=>code+'-stage-depth-1'
 mat.onBeforeCompile=(shader,renderer)=>{
   prior.call(mat,shader,renderer)
   Object.assign(shader.uniforms,uniforms)
   shader.vertexShader='varying vec2 viewSlope;\n'+shader.vertexShader.replace('#include <project_vertex>',`
     #include <project_vertex>
     vec3 relative=cameraPosition-modelMatrix[3].xyz;
     viewSlope=vec2(dot(relative,normalize(modelMatrix[0].xyz)),relative.y-position.y)
         /max(.55,dot(relative,normalize(modelMatrix[2].xyz)));
   `)
   const standard=shader.fragmentShader.replace('#include <map_fragment>',T.ShaderChunk.map_fragment)
     .replace(/texture2D\(\s*map,\s*vMapUv\s*\)/g,'textureGrad(map,vMapUv,uvDx,uvDy)')
   const main=standard.indexOf('void main()')
   shader.fragmentShader='uniform bool rigEnabled;\n'+rayShader+standard.slice(0,main)+
    standard.slice(main).replaceAll('vMapUv','artUV').replace(/void main\(\)\s*\{/,`
     void main(){
       vec2 uvDx=dFdx(vMapUv),uvDy=dFdy(vMapUv);
       vec2 artUV=vMapUv;
       vec3 surface=vec3(0.),repair=vec3(0.);
       if(rigEnabled)artUV=reproject(vMapUv,surface,repair);
    `).replace('#include <alphatest_fragment>',`
      if(dot(repair,repair)>0.)diffuseColor=vec4(repair,1.);
      else if(rigEnabled && surface.r>.01 && diffuseColor.a<.5){
        vec4 original=textureGrad(map,vMapUv,uvDx,uvDy);
        if(original.a>diffuseColor.a)diffuseColor=original;
      }
      #include <alphatest_fragment>
    `).replace('#include <opaque_fragment>',`
      if(rigEnabled&&surface.r>.01){
        vec2 slope=(surface.gb*255.-128.)/128.;
        vec3 normalInk=normalize(vec3(slope,1.));
        float side=sin(sceneCue.x*.92+1.6*incidence.x);
        vec3 key=normalize(vec3(side,.38,.62));
        float lit=dot(normalInk,key)-key.z;
        float highlight=pow(max(0.,dot(normalInk,normalize(key+vec3(0.,0.,1.)))),14.);
        outgoingLight*=1.+lit*.25;
        outgoingLight+=mix(localInk,vec3(.65,.82,1.),.32)*(.015+.064*sceneCue.z+.037*sceneCue.w)*highlight;
      }
      #include <opaque_fragment>
    `)
 }
 const hair={},cloth={},arm={}
 return (key,time,angle,pulse,soft=false,width=w)=>{
   const map=key?depth(key):null
   uniforms.cutMap.value=map
   uniforms.rigEnabled.value=!!map
   if(!map)return
   uniforms.incidence.value.x=angle
   const wind=Math.sin(time*2.15)+.43*Math.sin(time*3.9)
   const push=wind+.72*pulse+angle*2
   const x=follow(hair,time,push,53),y=follow(cloth,time,push,22),a=follow(arm,time,pulse,102)
   const amount=soft?0:1
   uniforms.kinetics.value.set(.0058*x*amount,.0047*y*amount,.004*a*amount,1/width)
 }
}
