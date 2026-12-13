import * as T from 'three'
import art from './duet.webp?url'

// Stage doubles share one atlas. Face coordinates are in source pixels.
// Compress only the painted mouth between notes, keeping teeth, chin and mic separate.
export function duet(scene,people){
  const map=new T.TextureLoader().load(art)
  map.colorSpace=T.SRGBColorSpace
  const actors={}
  for(const [key,id,eyeX,eyeY,mx,my,slope,radius,depth] of [
    ['G',0,350,170,366,205,-.36,16,18],
    ['I',8,942,183,953,223,-.29,14,14]
  ]){
    const offset=id?627:0
    const geo=new T.PlaneGeometry(.84,1.68)
    geo.translate(0,.84,0)
    const uv=geo.attributes.uv
    for(let i=0;i<uv.count;i++)uv.setX(i,(offset+627*uv.getX(i))/1254)
    const mat=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,alphaTest:.08})
    const opening={value:1}
    mat.onBeforeCompile=shader=>{
      shader.uniforms.note=opening
      shader.uniforms.lip={value:new T.Vector4(mx,my,slope,radius)}
      shader.uniforms.depthPx={value:depth}
      shader.fragmentShader='uniform float note, depthPx; uniform vec4 lip;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
        vec2 p=vec2(vMapUv.x,1.-vMapUv.y)*1254.-lip.xy;
        float x=p.x/lip.w;
        float y=p.y-p.x*lip.z;
        float span=depthPx*max(0.,1.-x*x);
        float gap=span*(.10+.90*note);
        float shift=(span-gap)*smoothstep(0.,max(1.,gap),y)*(1.-smoothstep(gap,span+6.,y));
        diffuseColor*=texture2D(map,vMapUv-vec2(0.,shift/1254.));
      `)
    }
    const actor=new T.Mesh(geo,mat)
    const anchor=people[id]
    actor.position.copy(anchor.position)
    actor.visible=false
    scene.add(actor)
    actors[key]={
      center:(eyeX-offset-313.5)*1.68/1254,
      y:(1254-eyeY)*1.68/1254,
      pose(active,angle,voice,sway){
        actor.visible=active
        anchor.visible=!active
        actor.rotation.set(0,angle,.017*sway,'YXZ')
        actor.position.y=.008*Math.abs(sway)
        opening.value=voice
      }
    }
  }
  return actors
}
