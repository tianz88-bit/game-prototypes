import type Phaser from 'phaser';
import { SLOTS } from '../../sim/weapons';
type G = Phaser.GameObjects.Graphics;
const ink=0x090f1c, white=0xf6fcff, tau=Math.PI*2;
export type SymbolId='rail'|'torpedo'|'aegis'|'cluster'|'primary'|'spread'|'missile'|'chain'|'drone'|'repair'|'mine'|'well'|'dash'|'boost'|'shield'|'chat';
const marks:SymbolId[][]=[['primary','spread','rail'],['missile','chain','torpedo'],['drone','repair','aegis'],['mine','well','cluster']];
export function mark(slot:number,variant:number):SymbolId{return marks[slot]?.[variant]??'shield';}

// One set of silhouettes for both the card being offered and the resulting control.
export function emblem(g:G,id:SymbolId,x:number,y:number,r:number,colour:number,ready=true,pressed=false) {
  const k=r/16, light=ready?white:0xa6b2bc,c=ready?colour:0x64717e;
  const poly=(t:number,...v:number[])=>{
    const points=[];
    for(let i=0;i<v.length;i+=2)points.push({x:x+v[i]*k,y:y+v[i+1]*k});
    g.fillStyle(t).fillPoints(points,true);
  };
  const dot=(t:number,a:number,b:number,d:number)=>g.fillStyle(t).fillCircle(x+a*k,y+b*k,d*k);
  switch(id){
    case 'rail':poly(c,-8,13,-4,-6,0,-15,4,-6,8,13,0,7);poly(light,-2,8,0,-13,2,8);break;
    case 'torpedo':poly(c,-11,12,-6,0,-6,-8,0,-15,6,-8,6,0,11,12,0,7);dot(light,0,-4,4);break;
    case 'aegis':poly(c,0,-14,13,-9,10,6,0,14,-10,6,-13,-9);poly(ink,-8,-7,8,-7,6,3,0,9,-6,3);dot(light,0,-1,4);break;
    case 'cluster':for(const [dx,dy] of [[0,-8],[-8,6],[8,6]]){dot(c,dx,dy,6);dot(light,dx,dy,2);}break;
    case 'primary':
      for(const s of [-1,1]){
        const a=s*6;
        poly(c,a-4,12,a-4,-7,a,-14,a+4,-7,a+4,9,a,14);
        poly(light,a-3,5,a-3,-6,a,-12,a+3,-6,a+3,5);
        poly(ink,a-4,6,a+4,6,a+4,8,a-4,8);
      }break;
    case 'spread':
      for(const s of [-1,0,1]){
        const h=s?-4:-11;
        poly(c,s*11-2,h,s*11+2,h,s*4,11);
        dot(c,s*11,h,4.2);dot(light,s*11-1,h-1,2);
      }break;
    case 'chain':
      poly(c,1,-15,14,-15,5,-4,12,-4,-7,16,-3,4,-12,4);
      poly(light,2,-15,11,-15,1,-2,8,-2,-5,12,0,1,-9,1);
      poly(light,-13,-9,-6,-9,-9,-5);poly(light,8,8,15,6,12,12);break;
    case 'missile':
      poly(c,-11,-1,-4,-6,14,-14,10,2,5,6,3,14,-3,8,-10,2,-15,0);
      poly(light,-9,1,-1,-8,7,-12,13,-13,11,-6,7,1,0,8);
      dot(ink,5,-5,3);dot(c,5,-5,1.6);poly(c,-10,5,-5,9,-15,15);break;
    case 'mine':
      for(let j=0;j<6;j++){const a=j*tau/6;dot(light,Math.sin(a)*12,Math.cos(a)*12,3)}
      dot(c,0,0,11);dot(light,0,-1,9);dot(ink,0,0,6);dot(c,0,0,3);break;
    case 'well':
      for(let j=0;j<3;j++){
        const pts=[];
        for(let i=0;i<12;i++){const a=j*tau/3+i*.205,d=(15-i*.92)*k;pts.push({x:x+Math.cos(a)*d,y:y+Math.sin(a)*d})}
        g.lineStyle(3.6*k,j===1?c:light).strokePoints(pts,false);
      }dot(c,0,0,2.8);break;
    case 'repair': case 'drone':
      for(const s of [-1,1])poly(c,8*s,-5,15*s,-10,15*s,4,10*s,10,8*s,4);
      if(id==='repair')poly(light,-3,-11,3,-11,3,-4,8,-4,8,2,3,2,3,9,-3,9,-3,2,-8,2,-8,-4,-3,-4);
      else {poly(light,-7,-6,-3,-10,3,-10,7,-6,7,4,0,11,-7,4);dot(ink,0,-1,4);dot(c,0,-1,2)}break;
    case 'boost': {
      // Accelerator gauge with a redline and a needle that swings on press.
      for(let i=0;i<9;i++){
        const a=(.88+i*.156)*Math.PI;
        g.lineStyle(k*4,i>=7&&ready?0xff8945:c).beginPath().arc(x,y+3*k,13*k,a,a+.395).strokePath();
      }
      const a=pressed?-.25:-1.08,dx=Math.cos(a),dy=Math.sin(a);
      poly(light,-dy*3,3+dx*3,dx*13,3+dy*13,dy*3,3-dx*3);
      dot(light,0,3,4);dot(ink,0,3,1.7);
      break;
    }
    case 'dash':
      poly(light,-3,-12,6,-12,16,0,6,12,-3,12,6,0);
      poly(c,-14,-10,-7,-10,1,0,-7,10,-14,10,-6,0);break;
    case 'chat':
      poly(c,-12,-8,11,-8,15,-4,15,6,11,10,-3,10,-10,15,-10,10,-15,6,-15,-4);
      poly(light,-11,-10,10,-10,13,-7,13,3,10,6,-3,6,-10,11,-10,6,-13,3,-13,-7);
      for (const dx of [-6,0,6]) dot(ink,dx,-2,1.45);
      break;
    case 'shield':poly(light,0,-14,12,-9,9,6,0,14,-9,6,-12,-9);poly(c,0,-10,8,-6,6,4,0,9);break;
  }
}

/** mark: a notch on the progress ring at that share (the dash threshold, owner 19 December 2026), or -1. */
export function pad(g:G,id:SymbolId,x:number,y:number,r:number,c:number,pressed:boolean,ready:boolean,progress=1,label=false,mark=-1){
  const colour=ready?c:0x677687, sink=pressed?2:-1;
  if(pressed)g.fillStyle(c,.22).fillCircle(x,y,r+5);
  g.fillStyle(ink,.92).fillCircle(x,y+2,r+1);
  y+=sink;
  g.fillStyle(0x434a50,.82).fillCircle(x,y,r-1);
  g.fillStyle(0x14181d,.94).fillCircle(x,y+1,r-3);
  g.fillStyle(colour,pressed?.52:ready?.19:.08).fillCircle(x,y,r-5);
  // Cut facets catch the upper light, with a dark lower lip that disappears on press.
  const d=r-6;
  g.fillStyle(white,pressed?.18:.09).fillPoints([
    {x:x-d*.95,y:y-d*.22},{x:x-d*.58,y:y-d*.8},{x:x+d*.12,y:y-d*.98},
    {x:x+d*.64,y:y-d*.71},{x:x-d*.76,y:y+d*.42}
  ],true);
  if(!pressed)g.lineStyle(3.5,ink,.43).beginPath().arc(x,y,d-1,.32,2.82).strokePath();
  g.lineStyle(pressed?3:1.5,pressed?colour:0xabb4be,ready?.78:.42).strokeCircle(x,y,r-4);
  g.lineStyle(1.3,white,.56).beginPath().arc(x,y,r-2.5,3.58,5.18).strokePath();
  if(progress<1){
    g.lineStyle(4,ink,.84).beginPath().arc(x,y,r-4,-Math.PI/2+tau*Math.max(.001,progress),Math.PI*1.5).strokePath();
    g.lineStyle(2.6,c,1).beginPath().arc(x,y,r-4,-Math.PI/2,-Math.PI/2+tau*Math.max(.001,progress)).strokePath();
  }
  if(mark>0&&mark<1){
    const a=-Math.PI/2+tau*mark,cx=Math.cos(a),sy=Math.sin(a);
    g.lineStyle(4,ink,.9).lineBetween(x+cx*(r-9),y+sy*(r-9),x+cx*(r+1),y+sy*(r+1));
    g.lineStyle(2,progress>=mark?c:white,progress>=mark?1:.75).lineBetween(x+cx*(r-8),y+sy*(r-8),x+cx*r,y+sy*r);
  }
  if (ready && progress>=1) {
    // Twin enamel grips. Only the cooldown gets a full sweep.
    for(const a of [-.58,Math.PI-.58]){
      g.lineStyle(3.6,colour).beginPath().arc(x,y,r-4,a,a+1.16).strokePath();
    }
    for(const a of [2.68,5.82]) {
      g.lineStyle(2,ink,.88).lineBetween(x+Math.cos(a)*(r-6),y+Math.sin(a)*(r-6),x+Math.cos(a)*r,y+Math.sin(a)*r);
    }
  }
  emblem(g,id,x,y-(label?6:0),r*(label?.46:.60)*(pressed?.91:1),c,ready,pressed);
}

/**
 * Ammo as pips (owner, 19 December 2026: "the ammo count should be graphical instead of text"): one per
 * charge the slot holds, lit when loaded; the next one fills as it reloads. PC: a bar of upright pips
 * beside the slot. Touch: a row of dots in an arc over the button, clear of the thumbs.
 */
export function ammoPips(g:G,x:number,y:number,r:number,max:number,charges:number,reload:number,c:number,ready:boolean,touch:boolean){
  const n=Math.max(1,Math.round(max)),loaded=Math.max(0,Math.min(n,charges)),fill=ready?c:0x9aabba;
  if(touch){
    const step=Math.min(.3,1.7/n),R=r+10,dot=4;
    for(let i=0;i<n;i++){
      const a=-Math.PI/2+(i-(n-1)/2)*step,px=x+Math.cos(a)*R,py=y+Math.sin(a)*R;
      g.fillStyle(ink,.92).fillCircle(px,py,dot+2);
      if(i<loaded){g.fillStyle(fill,1).fillCircle(px,py,dot);continue;}
      // Empty: a ring in the slot colour, so the charge still reads as spent rather than missing;
      // the one reloading fills from the centre out.
      g.lineStyle(1.5,c,.75).strokeCircle(px,py,dot-.5);
      if(i===loaded&&reload>0)g.fillStyle(c,.85).fillCircle(px,py,(dot-1)*reload);
    }
    return;
  }
  const room=74,gap=3,pw=Math.max(4,Math.min(9,(room-8-gap*(n-1))/n)),ph=18,w=n*pw+gap*(n-1)+10,x0=x+r+6;
  g.fillStyle(ink,.92).fillRoundedRect(x0,y-ph/2-4,w,ph+8,5);
  g.lineStyle(1,ready?c:0x697884,.8).strokeRoundedRect(x0,y-ph/2-4,w,ph+8,5);
  for(let i=0;i<n;i++){
    const px=x0+5+i*(pw+gap),py=y-ph/2;
    if(i<loaded)g.fillStyle(fill,1).fillRoundedRect(px,py,pw,ph,2);
    else{
      g.fillStyle(0x1b2633,1).fillRoundedRect(px,py,pw,ph,2);
      if(i===loaded&&reload>0)g.fillStyle(fill,.55).fillRect(px,py+ph*(1-reload),pw,ph*reload);
    }
  }
}
export const slotColour=(index:number)=>SLOTS[index].colour;
