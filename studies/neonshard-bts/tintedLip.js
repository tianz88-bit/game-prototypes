// Local coordinates follow the painted mouth. Keep the face samples still
// while the colour on each lip follows its own moving boundary.
export const tintedLip=`
 if(activity>.0001 && abs(d.x)<1.45 && d.y>-.64 && d.y<1.51){
   bool tee=lipStyle==4;
   bool myuse=lipStyle==5;
   bool ginni=lipStyle==6;
   bool seeker=lipStyle==7;
   bool kimi=lipStyle==8||lipStyle==9;
   bool gemma=lipStyle==10;
   bool front=lipStyle==3||tee||myuse||ginni||seeker;
   bool profileView=lipStyle==1;
   vec2 origin=vec2(lip.x,sizePx.y-lip.y)/sizePx;
   vec2 unit=vec2(1.,-1.)*lip.w/sizePx;
   float x=clamp(d.x,-1.,1.);
   // Avoid the bright silhouette on the right and the prop below Roxxy's chin.
   float top=front?-.47:kimi?-.56:-.40;
   float bottom=front?.78:profileView?1.23:kimi?.88:.74;
   float sx=front?x:clamp(x,-.87,.51);
   vec3 above=textureLod(map,origin+axis*vec2(sx,top)*unit,.65).rgb;
   vec3 below=textureLod(map,origin+axis*vec2(front?x*.82:profileView?-.36:-.16,bottom)*unit,.65).rgb;
   vec3 skin=mix(above,below,smoothstep(top,bottom,d.y));
   float cover=(1.-smoothstep(1.03,1.25,abs(d.x)))*
     smoothstep(top,top+.17,d.y)*(1.-smoothstep(bottom-.22,bottom,d.y+(profileView?.45:.22)*x*x));
   if(!front)cover=max(cover,(1.-smoothstep(1.13,1.34,abs(d.x)))*
     smoothstep(-.54,-.24,d.y)*(1.-smoothstep(.26,.52,d.y)));
   // Keep the cool rim of Kimi's cheek outside the skin replacement.
   if(kimi)cover*=1.-smoothstep(.80,1.14,d.x);
   vec3 base=mix(cel.rgb,skin,cover);
   float width=mix(1.,voice.x*(front?.93:1.04),activity);
   float u=(d.x-(front?0.:.058*voice.w))/width;
   float q=clamp(u,-1.,1.);
   float arch=max(0.,1.-q*q);
   vec2 vowel=trace(-u);
   if(front)vowel=mix(vowel,trace(u),ginni?.23:seeker?.57:.50);
   float depth=max(0.,vowel.y-vowel.x)*activity*(front?.91:profileView||gemma?.83:.74);
   // Tee's lifted chin leaves a shallow arch between the two painted corners.
   float rest=tee?-.18*arch:ginni?-.12*arch:seeker?.065*arch:
      kimi||gemma?restingY(q):front?.015+.018*q*q-.018*arch*sin(4.*q)*sin(4.*q):
      profileView?.095-.061*q:.225*arch-.026*q;
   float lipY=rest*(1.-.65*voice.w);
   float upperY=lipY-activity*((front?.145:.24)*depth+.044*arch);
   if(front)upperY=mix(upperY,lipY-.105*activity*arch,.53);
   float lowerY=upperY+depth;
   float dy=d.y-upperY;
   float edge=max(max(-dy,d.y-lowerY),(abs(u)-1.)*width);
   float feather=clamp(length(fwidth(d))*.57,.043,.136);
   float inkWidth=(front?.042:.043)*mix(.58,1.,sqrt(arch));
   float v=clamp(dy/max(.001,depth),0.,1.);
   vec3 ink=skin*(tee?vec3(.33,.13,.15):front?vec3(.55,.104,.18):vec3(.34,.10,.15));
   vec3 cavity=skin*mix(vec3(.14,.025,.054),vec3(.47,.11,.17),v);
   float tongueX=myuse||seeker?u:ginni?u-.07:u+.13;
   float tongue=smoothstep(.48,.71,v-.29*tongueX*tongueX);
   cavity=mix(cavity,skin*vec3(.86,.36,.45),tongue);
   float toothX=u-(ginni?.075:front?0.:.14);
   float band=min(.114,depth*.32)*voice.z*max(0.,1.-1.38*toothX*toothX);
   float teeth=(1.-smoothstep(band-feather,band+feather,dy))*smoothstep(.01,.072,band);
   cavity=mix(cavity,mix(skin,vec3(1.,.92,.86),.75),teeth);
   if(lipStyle<=2){
     // Roxxy's three paintings have different lip volumes and highlights.
     // Carry each painted lip outward from its own moving edge. Keep the
     // sampling within the lip so the chin prop never travels with it.
     // Fade with the unclamped coordinate. Otherwise the last sample
     // repeats as a stripe across both cheeks when the mouth narrows.
     float lipX=(d.x-.058*voice.w)/mix(1.,width,.56);
     float fullness=max(0.,1.-lipX*lipX);
     lipX=clamp(lipX,-.92,.92);
     float paintedY=profileView?.095-.061*lipX:.225*fullness-.026*lipX;
     bool lowerLip=d.y>(upperY+lowerY)*.5;
     float gap=max(0.,lowerLip?d.y-lowerY:-dy);
     float span=lowerLip?(profileView?.69:lipStyle==2?.40:.35):(profileView?.29:.19);
     span*=mix(.50,1.,fullness);
     float sampleY=paintedY+(lowerLip?1.:-1.)*clamp(gap,.068,span);
     vec3 pigment=textureLod(map,origin+axis*vec2(lipX,sampleY)*unit,.22).rgb;
     float fade=1.-smoothstep(span*.65,span*1.22,gap);
     fade*=smoothstep(.04,.36,fullness)*smoothstep(-.64,-.39,d.y)*(1.-smoothstep(1.25,1.50,d.y));
     base=mix(base,pigment,fade);
   }else{
     float tint=(myuse?.32:tee?.28:gemma?.18:kimi?.48:seeker?.36:.65)*arch;
     float upper=(dy+.079)*8.,lower=(d.y-lowerY-.122)*6.;
     base=mix(base,skin*vec3(1.02,.41,.52),tint*(.78*exp(-upper*upper)+exp(-lower*lower)));
     vec2 shine=vec2((q-(myuse?0.:-.09))*6.5,(d.y-lowerY-.155)*20.);
     base+=(myuse?.28:tee?.40:1.)*vec3(.32,.22,.18)*exp(-dot(shine,shine));
   }
   float line=1.-smoothstep(inkWidth-feather,inkWidth+feather,edge);
   float inside=(1.-smoothstep(-feather,feather,edge+inkWidth*.67))*smoothstep(.015,.115,depth);
   vec3 result=mix(base,mix(ink,cavity,inside),line);
   cel.rgb=mix(cel.rgb,result,smoothstep(0.,.26,activity));
 }
`
