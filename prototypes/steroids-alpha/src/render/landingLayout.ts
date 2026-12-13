export interface MenuRect{x:number;y:number;w:number;h:number;}

/** A fighter display envelope in logical pixels, independent of device pixel ratio. */
function fighterDisplaySize(w:number,h:number,viewportH:number):number{
 return Math.min(w*.93,h,viewportH*.33,220);
}
/** Ship/action hierarchy reflows without removing utilities on small screens. */
export function landingLayout(w:number,h:number,touch=false){
 if(!touch&&w>=1000&&h>=560){
  const scale=Math.max(1,Math.min(1.58,w/1280,h/740));
  const fw=Math.min(1120*scale,w-96),fh=Math.min(800*scale,h-64),left=(w-fw)/2,top=(h-fh)/2;
  const actionW=352*scale,gap=76*scale,heroW=Math.min(770,fw-actionW-gap);
  const heroX=left+(fw-actionW-gap)/2,actionX=left+fw-actionW/2;
  const heroY=h/2-8,heroH=fighterDisplaySize(heroW,fh-330,h);
  const shipY=heroY+heroH/2+24*scale,actionTop=h/2-85*scale;
  return{desktop:true,compact:false,stack:false,scale,logo:{x:left+195*scale,y:top+65*scale,w:390*scale,h:130*scale},pitchY:top+115*scale,creditX:left+fw,creditY:top+24*scale,
   hero:{x:heroX,y:heroY,w:heroW,h:heroH},shipY,paletteY:shipY+23*scale,
   hangar:{x:actionX-actionW/4-2*scale,y:actionTop+184*scale,w:actionW/2-4*scale,h:44*scale},name:{x:actionX,y:actionTop+34*scale,w:actionW,h:40*scale},
   warp:{x:actionX,y:actionTop+112*scale,w:actionW,h:72*scale},tutorial:{x:actionX+actionW/4+2*scale,y:actionTop+184*scale,w:actionW/2-4*scale,h:44*scale},
   utilities:['settings','account','share'].map((id,i)=>({id,x:w/2+(i-1)*140*scale,y:top+fh-26*scale,w:128*scale,h:44*scale}))};
 }
 const compact=h<300,logoH=Math.min(96,h*.16,(w-158)/3),top=logoH+(compact?20:38),bottom=h-64;
 const bodyH=Math.max(94,bottom-top),stack=h>=480&&(w<520||(touch&&w<800&&h>w*1.08)),actionH=compact?104:168;
 const actionW=stack?w-32:Math.min(340,(w-48)*.52),actionX=stack?w/2:w-16-actionW/2;
 const heroH=stack?Math.max(100,bodyH-actionH-8):bodyH,heroW=stack?w-32:w-actionW-48,heroX=stack?w/2:16+heroW/2;
 const actionTop=stack?top+heroH+8:top+Math.max(0,(bodyH-actionH)/2);
 const name=compact?null:{x:actionX,y:actionTop+34,w:actionW,h:40};
 const warp={x:actionX,y:actionTop+(compact?27:91),w:actionW,h:54};
 // Keep secondary actions side by side when both fit.
 const paired=actionW>=230;
 const tutorial={x:actionX+(paired?actionW/4+2:0),y:actionTop+(compact?82:146),w:paired?actionW/2-4:actionW,h:44};
 const room=heroH-(paired?48:84),heroY=top+Math.max(28,room/2),display=fighterDisplaySize(heroW,Math.max(34,room),h);
 const shipY=Math.min(top+heroH-(paired?28:compact?64:70),heroY+display/2+17);
 const hangar=paired?{...tutorial,x:actionX-actionW/4-2}:{x:heroX,y:Math.min(top+heroH-20,shipY+(compact?44:50)),w:Math.min(166,heroW),h:44};
 const utilities=['settings','account','share'].map((id,i)=>({id,x:w/2+(i-1)*(Math.min(116,(w-48)/3)+8),y:h-30,w:Math.min(116,(w-48)/3),h:44}));
 return{scale:1,desktop:false,compact,stack,logo:{x:16+logoH*1.5,y:8+logoH/2,w:logoH*3,h:logoH},pitchY:logoH+22,creditX:w-16,creditY:12,hero:{x:heroX,y:heroY,w:heroW,h:display},shipY,paletteY:shipY+17,hangar,name,warp,tutorial,utilities};
}
export function menuDialog(w:number,h:number){return{x:w/2,y:h/2,w:Math.min(440,w-24),h:Math.min(360,h-24)};}
