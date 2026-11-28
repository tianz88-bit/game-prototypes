import * as THREE from './three.module.min.js';
import {createTable} from './table.js';
import characterShader from './character.frag?raw';
import myuseShader from './myuse.frag?raw';

const fronts = {
"Gemma - Prism Breach": new URL('./art/gemma-prism-breach.webp', import.meta.url).href,
"Roxxy - Event Horizon": new URL('./art/roxxy-event-horizon.webp', import.meta.url).href,
"Cid - Off Beat": new URL('./art/cid-off-beat.webp', import.meta.url).href,
"G.P. Tee - Blind Interval": new URL('./art/g-p-tee-blind-interval.webp', import.meta.url).href,
"Claudia - Hold Fire": new URL('./art/claudia-hold-fire.webp', import.meta.url).href,
"D. Seeker - Deep Signal": new URL('./art/d-seeker-deep-signal.webp', import.meta.url).href,
"Myuse - Null Field": new URL('./art/myuse-null-field.webp', import.meta.url).href,
"Kimi - One Will": new URL('./art/kimi-one-will.webp', import.meta.url).href
};
const reverse = new URL('./art/reverse.webp', import.meta.url).href;
const canvas=document.querySelector('canvas'), menu=document.querySelector('select');
const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(34,1,.65,25);
const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:false});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
const card=new THREE.Group();scene.add(card);
const outline=new THREE.Shape();
const corners=[[-.94,-1.5],[.94,-1.5],[1,-1.44],[1,1.44],[.94,1.5],[-.94,1.5],[-1,1.44],[-1,-1.44]];
corners.forEach(([x,y],i)=>i?outline.lineTo(x,y):outline.moveTo(x,y));outline.closePath();
const depth=.024, bevel=.004;
const body=new THREE.ExtrudeGeometry(outline,{depth,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:3,steps:1});
body.translate(0,0,-depth/2);
const metal=new THREE.MeshPhongMaterial({color:0x666a78,specular:0x4a4956,shininess:30});
const cap=new THREE.MeshBasicMaterial();cap.visible=false;
const sides=[cap,metal];
card.add(new THREE.Mesh(body,sides));
scene.add(new THREE.HemisphereLight(0xefebff,0x3d485b,1.3));
for(const [x,y,z] of [[3,2,3],[-3,2,-2]]){const l=new THREE.DirectionalLight(0xe5edff,2);l.position.set(x,y,z);scene.add(l)}
const faceGeometry=new THREE.ShapeGeometry(outline);
const pos=faceGeometry.attributes.position, uv=faceGeometry.attributes.uv;
for(let i=0;i<pos.count;i++) uv.setXY(i,pos.getX(i)/2+.5,pos.getY(i)/3+.5);
const loader=new THREE.TextureLoader();
function face(back){
 const material=new THREE.ShaderMaterial({uniforms:{art:{value:null},reverseSide:{value:back?1:0}},
 vertexShader:'varying vec2 st; varying vec3 eye; void main(){st=uv; vec4 p=modelViewMatrix*vec4(position,1.); eye=normalize((vec4(cameraPosition-modelMatrix[3].xyz,0.)*modelMatrix).xyz); gl_Position=projectionMatrix*p;}',
 fragmentShader:`uniform sampler2D art; uniform float reverseSide; varying vec2 st; varying vec3 eye;
 void main(){vec3 c=texture2D(art,st).rgb;
 float edge=min(min(st.x,1.-st.x),min(st.y,1.-st.y));
 float metalMask=(1.-smoothstep(.015,.047,edge));
 float crystal=(1.-smoothstep(.02,.10,length((st-vec2(.5,.55))*vec2(1.,.65))))*reverseSide;
 float sweep=exp(-22.*abs(st.x+.28*st.y-.65-eye.x*.75));
 c+=vec3(.13,.18,.21)*sweep*(metalMask+crystal)*min(1.,abs(eye.x)*3.);
 gl_FragColor=vec4(c,1.);}`});
 const m=new THREE.Mesh(faceGeometry,material);
 if(back)m.rotation.y=Math.PI;
 m.position.z=(back?-1:1)*(depth/2+bevel+.0018); card.add(m);return m;
}
const front=face(false),back=face(true);
const textures=new Map();
function texture(uri){if(!textures.has(uri))textures.set(uri,loader.load(uri));return textures.get(uri)}
back.material.uniforms.art.value=texture(reverse);
Object.keys(fronts).sort().forEach(name=>menu.add(new Option(name,name)));
const flatFront=front.material;
const myuseMaterial=new THREE.ShaderMaterial({
 vertexShader:flatFront.vertexShader,fragmentShader:myuseShader,
 uniforms:{art:{value:null},chamber:{value:texture(new URL('./art/chamber.webp', import.meta.url).href)},masks:{value:texture(new URL('./art/masks.webp', import.meta.url).href)},
 tilt:{value:new THREE.Vector2()},clockSec:{value:0},activation:{value:0},enabledMotion:{value:1}}
});
const editions={
 'Gemma': [0,'Prism burst',new URL('./art/gemma-prism-breach-layers.webp',import.meta.url).href,new URL('./art/gemma-prism-breach-plate.webp',import.meta.url).href],
 'G.P. Tee': [1,'Blind interval',new URL('./art/g-p-tee-blind-interval-layers.webp',import.meta.url).href,new URL('./art/g-p-tee-blind-interval-plate.webp',import.meta.url).href],
 'Claudia': [2,'Hold fire',new URL('./art/claudia-hold-fire-layers.webp',import.meta.url).href,new URL('./art/claudia-hold-fire-plate.webp',import.meta.url).href],
 'D. Seeker': [3,'Send signal',new URL('./art/d-seeker-deep-signal-layers.webp',import.meta.url).href,new URL('./art/d-seeker-deep-signal-plate.webp',import.meta.url).href],
 'Roxxy': [4,'Gravity well',new URL('./art/roxxy-event-horizon-layers.webp',import.meta.url).href,new URL('./art/roxxy-event-horizon-plate.webp',import.meta.url).href],
 'Kimi': [5,'One will',new URL('./art/kimi-one-will-layers.webp',import.meta.url).href,new URL('./art/kimi-one-will-plate.webp',import.meta.url).href],
 'Cid': [6,'Shield impact',new URL('./art/cid-off-beat-layers.webp',import.meta.url).href,new URL('./art/cid-off-beat-plate.webp',import.meta.url).href],
};
const livingMaterials=new Map();
function livingMaterial(name){
 if(name.startsWith('Myuse'))return myuseMaterial;
 if(!livingMaterials.has(name)){
  const [id,label,mask,background]=editions[name.split(' - ')[0]];
  const uniforms={art:{value:texture(fronts[name])},chamber:{value:texture(background)},masks:{value:texture(mask)},
   kind:{value:id},tilt:{value:new THREE.Vector2()},clockSec:{value:0},activation:{value:0},enabledMotion:{value:1}};
  livingMaterials.set(name,new THREE.ShaderMaterial({vertexShader:flatFront.vertexShader,fragmentShader:characterShader,uniforms}));
 }
 return livingMaterials.get(name);
}
const auto=document.querySelector('#auto'),mode=document.querySelector('#mode');
let rotating=false,onTable=false;
function tableMesh(name){
 const g=new THREE.Group();g.userData.name=name;g.add(new THREE.Mesh(body,sides));
 const material=flatFront.clone();material.uniforms.art.value=texture(fronts[name]);
 const f=new THREE.Mesh(faceGeometry,material);f.position.z=front.position.z;g.add(f);
 const b=back.clone();g.add(b);return g;
}
const desk=createTable(THREE,Object.keys(fronts),tableMesh,camera,document.querySelector('#table'),name=>{
 menu.value=name;toggleTable(false);select();
},()=>motionOn);
scene.add(desk.group);desk.group.visible=false;
function toggleTable(value){
 onTable=value;rotating=false;desk.group.visible=value;card.visible=!value;menu.disabled=value;
 mode.textContent=value?'Inspect card':'Deck table';mode.setAttribute('aria-pressed',String(value));
 document.querySelector('#inspect').hidden=value;document.querySelector('#table').hidden=!value;
 document.querySelector('#hint').textContent=value?'Tap the stack to draw · Tap a hand card to inspect':'Drag to rotate · Tap the card to activate';
 if(value){desk.begin();hoverX=hoverY=0}controls();
}
mode.onclick=()=>toggleTable(!onTable);
auto.onclick=()=>{rotating=!rotating;hoverX=hoverY=0;controls()};
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const motion=document.querySelector('#motion'),activate=document.querySelector('#activate');
let motionOn=!reduced.matches;
let yaw=0,pitch=0,angle=0,lean=0,drag=null,hoverX=0,hoverY=0;
let idleClock=0,elapsed=-1,previous=0,loadedFront=null;
function inspecting(){return !onTable}
function frontVisible(){return Math.cos(angle)>.18}
function controls(){
 auto.disabled=!motionOn;auto.setAttribute('aria-pressed',String(rotating));
 motion.textContent=motionOn?'Pause motion':'Resume motion';
 motion.setAttribute('aria-pressed',String(!motionOn));
 activate.disabled=!frontVisible()||!motionOn;
}
function resetEffect(){idleClock=0;elapsed=-1;front.material.uniforms.tilt.value.set(0,0)}
function select(){
 loadedFront=texture(fronts[menu.value]);
 front.material=livingMaterial(menu.value);
 activate.textContent=menu.value.startsWith('Myuse')?'Activate field':editions[menu.value.split(' - ')[0]][1];
 front.material.uniforms.art.value=loadedFront;
 yaw=pitch=angle=lean=hoverX=hoverY=0;resetEffect();controls();
}
function trigger(){if(inspecting()&&frontVisible()&&motionOn)elapsed=0}
activate.onclick=trigger;
motion.onclick=()=>{motionOn=!motionOn;rotating=false;resetEffect();controls()};
reduced.addEventListener('change',e=>{motionOn=!e.matches;rotating=false;resetEffect();controls()});
menu.value=Object.keys(fronts).find(n=>n.startsWith('Myuse'));select();menu.onchange=select;
document.querySelector('#flip').onclick=()=>{yaw=(Math.round(yaw/Math.PI)+1)*Math.PI;pitch=0;hoverX=hoverY=0;elapsed=-1};
canvas.onpointerdown=e=>{
 if(drag||e.button!==0)return;rotating=false;controls();
 drag={id:e.pointerId,startX:e.clientX,startY:e.clientY,lastX:e.clientX,lastY:e.clientY,moved:false};
 canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove=e=>{
 if(!drag){
  if(e.pointerType==='mouse'){const b=canvas.getBoundingClientRect();const halfWidth=Math.min(b.width*.44,b.height*.30);hoverX=THREE.MathUtils.clamp((e.clientX-b.left-b.width*.5)/halfWidth,-1,1);hoverY=THREE.MathUtils.clamp((e.clientY-b.top-b.height*.5)/(b.height*.45),-1,1)}
  return;
 }
 if(drag.id!==e.pointerId)return;
 if(Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)>5)drag.moved=true;
 if(drag.moved&&!onTable){
  yaw+=(e.clientX-drag.lastX)*.012;
  pitch=THREE.MathUtils.clamp(pitch+(e.clientY-drag.lastY)*.006,-.65,.65);
  hoverX=hoverY=0;drag.lastX=e.clientX;drag.lastY=e.clientY;
 }
};
const ray=new THREE.Raycaster();
canvas.onpointerup=e=>{
 if(drag?.id!==e.pointerId)return;
 if(!drag.moved){
  const b=canvas.getBoundingClientRect();
  ray.setFromCamera({x:(e.clientX-b.left)/b.width*2-1,y:1-(e.clientY-b.top)/b.height*2},camera);
  if(onTable)desk.pick(ray);else if(ray.intersectObject(front).length)trigger();
 }
 drag=null;
};
canvas.onpointerleave=()=>{hoverX=hoverY=0};
canvas.onlostpointercapture=canvas.onpointercancel=()=>{drag=null};
canvas.onkeydown=e=>{
 if(onTable)return;
 if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();yaw+=(e.key==='ArrowLeft'?-1:1)*Math.PI/12}
 if(e.key==='Enter'||e.key===' '){e.preventDefault();trigger()}
};
function resize(){
 const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight);
 renderer.setSize(w,h,false);camera.aspect=w/h;
 camera.position.z=Math.max(1.62,1.14/camera.aspect)/Math.tan(17*Math.PI/180)+.12;
 camera.updateProjectionMatrix();desk.resize();
}
new ResizeObserver(resize).observe(canvas);resize();
function frame(now){
 const dt=Math.min(.05,Math.max(0,(now-previous)/1000));previous=now;
 const smooth=reduced.matches?1:1-Math.exp(-15*dt);
 if(onTable){desk.update(dt);renderer.render(scene,camera);return}
 if(rotating&&motionOn)yaw+=dt*.46;
 const living=inspecting()&&motionOn;
 angle+=(yaw+(living?hoverX*.22:0)-angle)*smooth;
 lean+=(pitch+(living?hoverY*.14:0)-lean)*smooth;
 card.rotation.set(lean,angle,0,'YXZ');
 if(inspecting()){
  if(living&&frontVisible()){
   idleClock+=dt;
   if(elapsed>=0){elapsed+=dt;if(elapsed>=1.35)elapsed=-1}
  }
  const u=front.material.uniforms;
  u.tilt.value.set(living?THREE.MathUtils.clamp(2*Math.sin(angle)+hoverX*.8,-1,1):0,
                   living?THREE.MathUtils.clamp(2*Math.sin(lean)+hoverY*.8,-1,1):0);
  u.clockSec.value=idleClock;u.activation.value=Math.max(0,elapsed/1.35);u.enabledMotion.value=living?1:0;
  activate.disabled=!frontVisible()||!motionOn;
 }
 renderer.render(scene,camera);
}
renderer.setAnimationLoop(frame);
