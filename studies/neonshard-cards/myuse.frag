// UVs here use a top-left origin so masks align with the source illustration.
uniform sampler2D chamber, masks;
uniform vec2 tilt;
uniform float clockSec, activation, enabledMotion;
varying vec2 st;
varying vec3 eye;
uniform sampler2D art;
vec2 uv(vec2 p){return vec2(p.x,1.-p.y);}
vec3 ink(vec2 p){return texture2D(art,uv(p)).rgb;}
vec3 maskAt(vec2 p){return texture2D(masks,uv(p)).rgb;}
const vec2 orbCenter=vec2(760.0/1024.,351.0/1536.);
const vec2 finger=vec2(779.0/1024.,442.0/1536.);
float distArt(vec2 delta){return length(delta*vec2(1.,1.5));}
float bell(float x,float width){return exp(-x*x/(width*width));}
void main(){
 vec2 p=uv(st);
 vec3 original=ink(p),mask=maskAt(p);
 // R stores inward clearance to this card's traced illustration boundary (64 px).
 // Ease every displaced sample to its printed position at corners and nameplates.
 float clearance=mask.r*64.;
 float frameTravel=smoothstep(6.,64.,clearance);
 mask.r=smoothstep(0.,9.,clearance);
 float beat=sin(clamp(activation,0.,1.)*3.141593);
 float idle=clockSec*0.81;
 // Bound offsets near the frame: stationary type, no sliding seams.
 float inset=smoothstep(.024,.078,min(p.x,1.-p.x))*smoothstep(.044,.095,p.y)*(1.-smoothstep(.82,.88,p.y));
 vec2 drift=tilt*vec2(.023,.012)*inset;
 vec2 farUV=p+.70*drift, nearUV=p-drift*.72;
 float glass=(1.-smoothstep(.055,.19,abs(p.y-(.067+.19*pow(abs(p.x-.51)*1.95,2.)))))*(1.-mask.g);
 float distanceFromOrb=distArt(p-orbCenter);
 float wave=bell(distanceFromOrb-activation*.88,.026)*beat;
 float waveTail=bell(distanceFromOrb-activation*.88+.045,.018)*beat;
 vec2 rippleDirection=(p-orbCenter)/max(distanceFromOrb,.001);
 farUV+=glass*(vec2(sin(idle+p.x*9.)*.0013,cos(idle*.85+p.x*15.)*.0014)*enabledMotion+rippleDirection*wave*.005);
 farUV=mix(p,farUV,frameTravel);
 nearUV=mix(p,nearUV,frameTravel);
 vec3 distant=texture2D(chamber,uv(farUV)).rgb;
 distant+=glass*vec3(.22,.11,.31)*(wave+.38*waveTail);
 float subject=maskAt(nearUV).g;
 vec3 enamel=ink(nearUV);
 float fingerLight=bell(distArt(nearUV-finger),.047);
 enamel+=vec3(.16,.08,.23)*fingerLight*(beat+.07*(1.-cos(idle))*enabledMotion);
 vec3 animated=mix(distant,enamel,subject);
 vec2 lift=vec2(.0015*sin(idle*.5),-.004*(1.-cos(idle)))*enabledMotion;
 lift.y-=.012*beat*enabledMotion;
 vec2 orbUV=p-(drift*1.35+lift)*frameTravel;
 float orbMask=maskAt(orbUV).b;
 vec2 radial=orbUV-orbCenter;
 float interior=1.-smoothstep(.019,.033,distArt(radial));
 float twist=(.16*sin(idle*.8)*enabledMotion+.24*beat)*interior;
 vec2 iso=radial*vec2(1.,1.5);
 vec2 turned=mat2(cos(twist),-sin(twist),sin(twist),cos(twist))*iso;
 vec2 reflectUV=orbCenter+turned/vec2(1.,1.5)+interior*vec2(.0028*sin(idle)*enabledMotion+.004*beat,.0018*(1.-cos(idle))*enabledMotion);
 vec3 orbColor=ink(reflectUV)+vec3(.19,.12,.25)*beat*bell(distArt(radial-vec2(-.009,-.013)),.012);
 animated=mix(animated,orbColor,orbMask);
 // Composite the softened chamber inside the stationary printed frame.
 vec3 result=mix(original,animated,mask.r*smoothstep(2.,20.,clearance));
 float brightness=dot(original,vec3(.21,.72,.07));
 // Separate stamping passes: brushed silver on the frame, curved interference
 // on field glass, and a tight prismatic caustic inside the suspended drop.
 float travel=tilt.x*.83+tilt.y*.34;
 float energy=clamp(length(tilt)*1.3+.24*(1.-cos(idle*.52))*enabledMotion+beat*.75,0.,1.);
 float phase=p.x*.80-p.y*.59-travel*.66+sin(idle*.52)*.10;
 vec3 spectrum=.54+.46*cos(6.28318*(phase*1.25+vec3(.04,.72,.49)));
 float broad=bell(phase-.12,.22), fine=bell(phase-.105,.035);
 float stamp=(1.-mask.r)*smoothstep(.15,.63,brightness);
 vec3 silver=mix(vec3(.85,.91,1.),spectrum,.74);
 vec3 coating=stamp*energy*(silver*(broad*.57+fine*.43)-original*broad*.22);
 float curve=phase+.23*sin(3.9*p.x+2.*p.y);
 float interference=bell(curve-.06,.13)+.32*bell(curve+.11,.033);
 coating+=mask.r*(1.-subject)*glass*energy*spectrum*interference*.49;
 float caustic=bell((orbUV.x-orbCenter.x)*12.+(orbUV.y-orbCenter.y)*7.-travel*.23,.10);
 coating+=orbMask*energy*caustic*mix(spectrum,vec3(.8,.94,1.),.36)*.67;
 result=clamp(result,0.,1.);
 gl_FragColor=vec4(result+(1.-result)*(1.-exp(-max(coating,vec3(0.)))),1.);
}
