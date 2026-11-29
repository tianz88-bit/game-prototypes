// kind: 0 Gemma, 1 Tee, 2 Claudia, 3 Seeker, 4 Roxxy, 5 Kimi, 6 Cid
uniform sampler2D art,chamber,masks;
uniform float kind,clockSec,activation,enabledMotion;
uniform vec2 tilt;
varying vec2 st;
varying vec3 eye;
vec2 uv(vec2 p){return vec2(p.x,1.-p.y);}
vec3 ink(vec2 p){return texture2D(art,uv(p)).rgb;}
vec3 maskAt(vec2 p){return texture2D(masks,uv(p)).rgb;}
vec3 plate(vec2 p){return texture2D(chamber,uv(p)).rgb;}
float band(float d,float w){return exp(-d*d/(w*w));}
vec2 metric(vec2 p){return p*vec2(1.,1.5);}
float dustHash(float seed){return fract(sin(seed)*4375.5453);}
float foregroundDust(vec2 p,float time){
 vec2 velocity=vec2(.00055,.0019);
 if(kind>3.5&&kind<4.5)velocity.y=-.002;
 if(kind<.5 || (kind>4.5&&kind<5.5))velocity=vec2(.0018,-.00055);
 float sum=0.;
 for(int i=0;i<14;i++){
   float id=float(i), seed=id*7.31+kind*37.6+1.;
   vec2 cell=vec2(mod(id,4.),floor(id/4.));
   vec2 jitter=vec2(dustHash(seed),dustHash(seed+2.71));
   vec2 center=(cell+.17+.66*jitter)/4.+velocity*time*(.8+.3*jitter.x);
   vec2 delta=metric(fract(p-center+.5)-.5);
   bool nearDot=mod(id,3.)<.5;
   float radius=nearDot?mix(.030,.050,jitter.y):mix(.008,.013,jitter.y);
   float q=dot(delta,delta)/(radius*radius);
   sum+=nearDot?.09*exp(-q):.075*(1.-smoothstep(.18,1.,q));
 }
 return sum;
}
void main(){
 vec2 p=uv(st); vec3 m=maskAt(p), base=ink(p);
 float t=clockSec, a=activation, beat=sin(3.14159*a);
 float idle=enabledMotion*(1.-cos(.91*t))*.5;
 float push=smoothstep(.034,.11,min(p.x,1.-p.x))*smoothstep(.06,.15,p.y)*(1.-smoothstep(.78,.89,p.y));
 vec2 drift=tilt*vec2(.018,.010)*push;
 vec2 bg=p+.70*drift, person=p-.68*drift,prop=p-1.18*drift;
 vec3 light=vec3(0.),tint=vec3(.6,.7,1.);
 float travel=tilt.x*.76+tilt.y*.32;

 if(kind<.5){
   // Prismatic pressure wave through the smoke.
   float r=length(metric(p-vec2(.8,.31)));
   float smoke=band(r-a*.95,.11)*beat*(1.-m.g);
   bg+=vec2(sin(p.y*24.),cos(p.x*19.))*.005*smoke;
   light+=smoke*(.38+.31*cos(r*13.+vec3(0.,2.1,4.2)));tint=vec3(.87,.58,1.);
 }else if(kind<1.5){
   // Light travels along the patrol lane and the chrome sword.
   float lane=(1.-smoothstep(.16,.28,p.x))*(1.-m.g);
   light+=vec3(.16,.23,.32)*lane*band(p.y-.52+.55*(p.x-.1)-.15*sin(t*.75),.045)*enabledMotion;
   float blade=band(p.x-(.80+.116*p.y),.013)*step(p.y,.44);
   light+=vec3(.7,.82,1.)*blade*band(p.y-.44*(1.-a),.07)*beat;
   tint=vec3(.88,.42,.51);
 }else if(kind<2.5){
   // Amber station light catches her glasses.
   float lens=band(p.y-.167+.13*(p.x-.44),.012)*band(p.x-.45,.052);
   light+=vec3(1.,.69,.31)*lens*beat;
   light+=vec3(.33,.19,.06)*(1.-m.g)*band(p.x-.76-.15*idle,.06)*(.3*idle+beat);
   tint=vec3(1.,.73,.34);
 }else if(kind<3.5){
   // The scan traverses the glass beside the whale.
   float ray=band(p.y-(.56-.27*(p.x-.43)),.012)*smoothstep(.42,.62,p.x)*(1.-smoothstep(.73,.80,p.x));
   light+=vec3(.2,.74,1.)*ray*band(p.x-(.43+.4*a),.09)*beat;
   light+=vec3(.57,.95,.18)*smoothstep(.81,.87,p.x)*band(p.y-(.45+.20*a),.016)*beat;
   tint=vec3(.24,.76,1.);
 }else if(kind<4.5){
   // Lens the rainy architecture around the gravity well.
   vec2 q=p-vec2(.433,.174);float r=length(metric(q));
   float lens=band(r-.109,.038)*(.18*idle+.92*beat);
   bg+=vec2(-q.y,q.x)*lens*.22;
   light+=vec3(.6,.39,.70)*band(r-.094-.08*a,.008)*beat*(1.-m.g);
   tint=vec3(.92,.38,.52);
 }else if(kind<5.5){
   // Ranks respond in sequence from the distant landing to the viewer.
   float ranks=(1.-m.g)*smoothstep(.07,.25,abs(p.x-.5));
   bg=p+.25*drift;
   bg.y+=.0005*idle*ranks;
   light+=vec3(.24,.53,.98)*ranks*band(p.y-(.16+.50*a),.034)*beat;
   light+=vec3(.88,.76,.50)*band(length(metric(p-vec2(.50,.088)))-.047,.011)*(.25*idle+beat);
   tint=vec3(.48,.68,1.);
 }else{
   // Light expands from the shield impact.
   float r=length(metric(p-vec2(.922,.437)));
   light+=vec3(.45,.80,1.)*band(r-.22*a,.016)*beat*exp(-r*5.);
   tint=vec3(.20,.9,1.);
 }
 float character=maskAt(person).g,feature=maskAt(prop).b;
 vec3 anim=mix(plate(bg),ink(person),character);
 anim=mix(anim,ink(prop),feature);
 vec3 rest=mix(mix(plate(p),base,m.g),base,m.b);
 // Retain part of the printed scenery and expose the graded plate at neutral tilt.
 bool kimi=kind>4.5 && kind<5.5;
 float backgroundMix=kimi?.94:.72;
 vec3 c=base+m.r*(anim-rest+backgroundMix*(rest-base));
 // Carry the orb rim and its luminous orbit together. Using the registered
 // background residual also reconstructs translucent rain between the arcs.
 if(kind>3.5 && kind<4.5){
   vec2 region=(p-vec2(.434,.175))/vec2(.202,.091);
   float orbit=(1.-smoothstep(.82,1.,length(region)))*(1.-max(m.g,character));
   vec3 movedOrbit=plate(bg)+ink(prop)-plate(prop);
   c=mix(c,movedOrbit,m.r*orbit);
 }
 // Evaluate on the moving silhouette so the narrow outer rim stays attached on tilt.
 vec2 pixel=(kimi?2.:5.)/vec2(1024.,1536.);
 float around=max(max(maskAt(person+vec2(pixel.x,0.)).g,maskAt(person-vec2(pixel.x,0.)).g),
                  max(maskAt(person+vec2(0.,pixel.y)).g,maskAt(person-vec2(0.,pixel.y)).g));
 float rim=max(around-character,0.)*m.r*(1.-feature);
 if(kimi){
   // The eclipse catches only silhouette edges that face up toward it.
   vec2 towardEclipse=normalize(metric(vec2(.5,.091)-person)+vec2(.00001));
   float facing=max(maskAt(person-pixel*towardEclipse).g-character,0.);
   float upper=1.-smoothstep(.36,.51,person.y);
   c+=rim*tint*.10+facing*upper*m.r*vec3(.98,.97,1.)*.30;
   // A single warm out-of-focus rail reflection grazes the outer sleeve,
   // before the rail reaches her fingers.
   float railX=.716+.48*(p.y-.536);
   float reflection=band(p.x-railX,.013)*band(p.y-.536,.026)*m.r;
   c+=(1.-clamp(c,0.,1.))*vec3(1.,.69,.35)*reflection*.24;
 }else{
   c+=rim*tint*.46;
 }
 float dust=foregroundDust(p,t*enabledMotion)*m.r;
 c+=(1.-clamp(c,0.,1.))*tint*dust;
 float en=clamp(length(tilt)*1.2+.34*idle+.65*beat,0.,1.);
 float phase=p.x*.81-p.y*.61-travel*.68+.08*sin(t*.49);
 vec3 spectral=mix(tint,.58+.42*cos(6.283*(phase+vec3(.04,.73,.48))),.58);
 float foil=band(phase-.11,.19)+.65*band(phase-.105,.032);
 float stamp=(1.-m.r)*smoothstep(.14,.68,dot(base,vec3(.21,.72,.07)));
 vec3 glow=m.r*light+spectral*en*(foil*stamp*.76+feature*band(phase,.18)*.34);
 // Bounded screen blend preserves local contrast on pale printed surfaces.
 gl_FragColor=vec4(clamp(c,0.,1.)+(1.-clamp(c,0.,1.))*(1.-exp(-max(glow,vec3(0.)))),1.);
}
