// Cid has a wide painted smile, a tilted ink grin and a small neutral lip.
// Keep skin reconstruction stationary. Only the C+ boundaries move.
export const cidLip=`
 if(abs(d.x)<1.38 && d.y>-.6 && d.y<1.64){
   vec2 origin=vec2(lip.x,sizePx.y-lip.y)/sizePx;
   vec2 unit=vec2(1.,-1.)*lip.w/sizePx;
   float x=clamp(d.x,-1.,1.);
   float atRest=cidPose==1?.19*(1.-x*x*x*x)-.035*x:restingY(x);
   float top=cidPose==0?-.36:atRest-.30;
   float bottom=cidPose==0?1.39-.53*x*x:atRest+(cidPose==1?.31:.58);
   vec2 upper=vec2(x*(cidPose==0?.72:.95),top);
   vec2 lower=cidPose==0?vec2(.12,1.45):vec2(.85*x,bottom);
   vec3 above=textureLod(map,origin+axis*upper*unit,.7).rgb;
   vec3 below=textureLod(map,origin+axis*lower*unit,.7).rgb;
   vec3 skin=mix(above,below,smoothstep(top,bottom,d.y));
   float cover=(1.-smoothstep(1.04,1.26,abs(d.x)))*
      smoothstep(top,top+.16,d.y)*(1.-smoothstep(bottom-.17,bottom,d.y));
   vec3 base=mix(cel.rgb,skin,cover);

   float width=mix(1.,voice.x*(cidPose==2?.96:1.08),activity);
   float u=(d.x+(cidPose==2?0.:.045)*voice.w)/width;
   float arch=max(0.,1.-u*u);
   vec2 vowel=trace(u);
   if(cidPose==2)vowel=.5*(vowel+trace(-u));
   float depth=max(0.,vowel.y-vowel.x)*activity;
   float q=clamp(u,-1.,1.);
   float rest=cidPose==1?.19*(1.-q*q*q*q)-.035*q:restingY(q);
   float smile=mix(rest,rest*.58,activity)*(1.-.77*voice.w);
   float upperY=smile+activity*(vowel.x*.70-.035*arch);
   float lowerY=upperY+depth;
   float dy=d.y-upperY;
   float edge=max(max(-dy,d.y-lowerY),(abs(u)-1.)*width);
   float v=clamp(dy/max(.001,depth),0.,1.);
   float feather=clamp(length(fwidth(d))*.62,cidPose==1?.032:.056,.135);
   float inkWidth=(cidPose==1?.024:.043)*mix(.60,1.,sqrt(arch));
   vec3 ink=skin*(cidPose==2?vec3(.32,.11,.14):vec3(.15,.042,.045));
   vec3 mouth=skin*mix(vec3(.105,.018,.043),vec3(.52,.14,.23),v);
   float bias=cidPose==2?0.:.18;
   float tongue=smoothstep(.49,.66,v-.30*(u-bias)*(u-bias));
   mouth=mix(mouth,skin*vec3(.91,.40,.49),tongue);
   float band=min(.125,depth*.32)*voice.z*max(0.,1.-1.36*(u+bias)*(u+bias));
   float teeth=(1.-smoothstep(band-feather,band+feather,dy))*smoothstep(.012,.075,band);
   mouth=mix(mouth,mix(skin,vec3(1.,.92,.86),.78),teeth);
   if(cidPose==2){
     vec2 glint=vec2((u+.13)*5.,(d.y-lowerY-.14)*18.);
     base+=vec3(.22,.15,.10)*exp(-dot(glint,glint));
   }
   float line=1.-smoothstep(inkWidth-feather,inkWidth+feather,edge);
   float inside=(1.-smoothstep(-feather,feather,edge+inkWidth*.74))*smoothstep(.015,.135,depth);
   vec3 result=mix(base,mix(ink,mouth,inside),line);
   // Return to the exact painted expression during rests on the two close-ups.
   cel.rgb=mix(cel.rgb,result,cidPose==0?1.:smoothstep(0.,.32,activity));
 }
`
