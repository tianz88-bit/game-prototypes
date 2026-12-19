import type Phaser from 'phaser';
import { panel } from './ui';
import type { Unlock } from '../../sim/unlocks';

type Point = {x:number;y:number;visible:boolean};

/** Small authored canvas emblems: the same cream bevels and navy cuts as the ships. */
export function drawUnlockEmblem(g:Phaser.GameObjects.Graphics,u:Unlock,x:number,y:number,size=42):void {
  const k=size/42,p=(a:number,b:number)=>({x:x+a*k,y:y+b*k});
  g.fillStyle(0x060f1d,.9);g.fillRoundedRect(x-size/2,y-size/2,size,size,7*k);
  g.lineStyle(k,0x52677c,.8);g.strokeRoundedRect(x-size/2,y-size/2,size,size,7*k);
  const colour=u.colour??u.palette?.[Math.max(0,(u.palette?.length??1)-2)]??0xffce73;
  if(u.slot==='flame'){
    const colours=u.palette??[0xff8450,0xffce75,0xfff1d3];
    const plume=[p(-11,13),p(-8,-2),p(-3,3),p(2,-17),p(8,-3),p(11,3),p(10,13)];
    g.fillStyle(0x081426,1);g.fillPoints(plume,true);
    g.lineStyle(3*k,0x081426,1);g.strokePoints(plume,true);
    g.fillStyle(colours[0],1);g.fillPoints(plume,true);
    g.fillStyle(colours[Math.min(1,colours.length-1)],1);g.fillPoints([p(-7,12),p(-5,2),p(0,5),p(3,-9),p(7,6),p(7,12)],true);
    g.fillStyle(colours[colours.length-1]??0xfff5da,1);g.fillPoints([p(-3,12),p(-2,6),p(1,9),p(3,1),p(4,12)],true);
    g.fillStyle(0xdacaa9,1);g.fillRoundedRect(x-10*k,y+12*k,20*k,5*k,k);
    g.lineStyle(k,0x071426,1);g.lineBetween(x-5*k,y+13*k,x-5*k,y+17*k);g.lineBetween(x+5*k,y+13*k,x+5*k,y+17*k);
  }else if(u.slot==='shield'){
    const shape=[p(-13,-12),p(0,-16),p(13,-12),p(11,3),p(0,16),p(-11,3)];
    g.fillStyle(colour,.18);g.fillPoints(shape,true);g.lineStyle(3*k,0x071426,1);g.strokePoints(shape,true);
    g.lineStyle(2*k,colour,1);g.strokePoints(shape,true);
    g.fillStyle(0xf6edcf,.95);g.fillPoints([p(-8,-9),p(0,-11),p(0,10),p(-6,2)],true);
    g.lineStyle(k,colour,.9);g.lineBetween(x,y-11*k,x,y+10*k);g.lineBetween(x-6*k,y-1*k,x+6*k,y-1*k);
    g.fillStyle(0xe6fff5,1);g.fillRect(x-2*k,y-3*k,4*k,4*k);
  }else if(u.slot==='killfx'){
    g.lineStyle(2*k,colour,.7);g.strokeCircle(x,y,13*k);g.lineStyle(k,0xf7e9ca,.8);g.strokeCircle(x,y,8*k);
    for(let i=0;i<8;i++){const a=i*Math.PI/4,c=Math.cos(a),s=Math.sin(a);g.fillStyle(i%2?colour:0xffedc7,1);g.fillTriangle(x+c*18*k,y+s*18*k,x+c*6*k-s*2*k,y+s*6*k+c*2*k,x+c*6*k+s*2*k,y+s*6*k-c*2*k);}
    g.fillStyle(0xeafcff,1);g.fillRect(x-3*k,y-3*k,6*k,6*k);
  }else if(u.slot==='badge'){
    g.fillStyle(0x473b2b,1);g.fillCircle(x,y,15*k);g.lineStyle(k,0xeab56a,.7);g.strokeCircle(x,y,15*k);
    g.fillStyle(0xffdc8b,1);
    if(u.id.endsWith('crown')){
      g.fillPoints([p(-12,-7),p(-6,-2),p(0,-12),p(6,-2),p(12,-7),p(9,8),p(-9,8)],true);
      g.fillStyle(0x8e5d39,1);g.fillRect(x-9*k,y+7*k,18*k,4*k);
      g.fillStyle(0xfff4d1,1);for(const dx of [-8,0,8])g.fillRect(x+(dx-1)*k,y+2*k,2*k,2*k);
    }else if(u.id.endsWith('skull')){
      g.fillRoundedRect(x-10*k,y-10*k,20*k,18*k,7*k);g.fillRect(x-6*k,y+5*k,12*k,8*k);
      g.fillStyle(0x162435,1);g.fillRect(x-7*k,y-4*k,5*k,5*k);g.fillRect(x+2*k,y-4*k,5*k,5*k);g.fillTriangle(x,y+1*k,x-2*k,y+5*k,x+2*k,y+5*k);
      for(const dx of [-3,2])g.fillRect(x+dx*k,y+9*k,k,4*k);
    }else{
      g.fillPoints([p(0,-14),p(4,-4),p(14,0),p(4,4),p(0,14),p(-4,4),p(-14,0),p(-4,-4)],true);
      g.fillStyle(0xf9f4d6,1);g.fillTriangle(x,y-9*k,x+2*k,y-2*k,x-2*k,y+2*k);
    }
  }else if(u.slot==='tag'){
    g.fillStyle(colour,.22);g.fillRoundedRect(x-16*k,y-9*k,32*k,18*k,3*k);
    g.lineStyle(k,colour,1);g.strokeRoundedRect(x-16*k,y-9*k,32*k,18*k,3*k);
    g.fillStyle(colour,1);for(let i=0;i<3;i++)g.fillRect(x+(-11+i*8)*k,y-2*k,(i===1?6:5)*k,4*k);
  }else{
    g.fillStyle(0xe6d7b8,1);g.fillRoundedRect(x-12*k,y-15*k,24*k,30*k,3*k);
    for(let i=0;i<4;i++){g.fillStyle(i===0?0x218da7:0x4b6676,1);g.fillRect(x-7*k,y+(-9+i*6)*k,14*k,2*k);}
  }
}

/** Quiet identification plates replace the persistent neon circumference; drawn once per ship. */
export function drawShipMarkerPlates(g:Phaser.GameObjects.Graphics,r:number,mine:boolean,sourceScale:number):void {
  // Other pilots already have names and an engaged-only target meter. Keep idle silhouettes clean.
  if(!mine)return;
  const edge=1/Math.max(.05,sourceScale),w=r*.24,h=r*.085;
  for(const side of [-1,1])for(const end of [-1,1]){
    const x=side*r*.78,y=end*r*.66;
    const points=[{x:x-w/2,y:y-h/2},{x:x+w/2-edge,y:y-h/2},{x:x+w/2,y:y},
      {x:x+w/2,y:y+h/2},{x:x-w/2+edge,y:y+h/2},{x:x-w/2,y:y}];
    g.fillStyle(0x112335,.76);g.fillPoints(points,true);
    g.lineStyle(edge,0x071321,.85);g.strokePoints(points,true);
    g.lineStyle(edge*.65,0xe9dcc3,.48);g.lineBetween(x-w*.32,y-h*.3,x+w*.3,y-h*.3);
    g.fillStyle(0x78bdc9,.72);g.fillRect(x-w*.12,y-h*.12,w*.24,h*.3);
  }
}

/** Engaged-only miniature armour plate, sharing the HUD's bevel and restrained material colours. */
export function drawTargetMeter(g:Phaser.GameObjects.Graphics,x:number,y:number,w:number,h:number,share:number,onShield:boolean,fade:number):void {
  const k=Math.max(.6,h/5),f=Math.max(0,Math.min(1,share)),c=onShield?0x79becb:0xe3af79,pad=1.5*k;
  const points=[{x:x-pad,y:y},{x,y:y-pad},{x:x+w,y:y-pad},{x:x+w+pad,y},
    {x:x+w+pad,y:y+h},{x:x+w,y:y+h+pad},{x,y:y+h+pad},{x:x-pad,y:y+h}];
  g.fillStyle(0x102234,.9*fade);g.fillPoints(points,true);g.lineStyle(k,0x061321,.9*fade);g.strokePoints(points,true);
  g.lineStyle(.7*k,0xe8d7b7,.32*fade);g.lineBetween(x+k,y-pad*.45,x+w-k,y-pad*.45);
  g.fillStyle(0x061422,.9*fade);g.fillRect(x,y,w,h);
  g.fillStyle(c,.85*fade);if(f>0)g.fillRect(x,y,w*f,h);
  g.fillStyle(0xfff0d2,.25*fade);if(f>0)g.fillRect(x,y,w*f,Math.max(.5,k*.7));
  g.lineStyle(.7*k,0x102234,.55*fade);for(let i=1;i<4;i++)g.lineBetween(x+w*i/4,y,x+w*i/4,y+h);
}

/** A small material chevron, without the extra outline/dots of a screen-space targeting reticle. */
export function drawNoseMarker(g:Phaser.GameObjects.Graphics,x:number,y:number,dir:number,k:number):void {
  const c=Math.cos(dir),s=Math.sin(dir),p=(u:number,v:number)=>({x:x+(c*u-s*v)*k,y:y+(s*u+c*v)*k});
  const pts=[p(0,0),p(-5,-3.5),p(-3,0),p(-5,3.5)],a=p(-4.4,-2.6),b=p(-.6,0),d=p(-4.4,2.6);
  g.fillStyle(0x132638,.78);g.fillPoints(pts,true);g.lineStyle(1.4*k,0x071321,.85);g.strokePoints(pts,true);
  g.lineStyle(.9*k,0xe9dcc3,.7);g.lineBetween(a.x,a.y,b.x,b.y);
  g.lineStyle(.9*k,0x79bdc9,.75);g.lineBetween(b.x,b.y,d.x,d.y);
}

// Sample the actual world perimeter, including wrap and curvature. Light rises
// vertically from each projected segment. Leave the interior clear for combat.
export function drawSalvageZoneRing(g:Phaser.GameObjects.Graphics,zone:{x:number;y:number;r:number},project:(x:number,y:number)=>Point,inside:boolean,now:number,colour=inside?0x49ff9c:0x24ebbc,pad=false):void {
  const n=pad?32:96, tick=now*.001, glow=inside?1:.78;
  let prev:Point|null=null;
  for(let i=0;i<=n;i++){
    const a=i/n*Math.PI*2,q=project(zone.x+Math.cos(a)*zone.r,zone.y+Math.sin(a)*zone.r);
    if(prev?.visible && q.visible){
      const p=prev,phase=.5+.5*Math.cos(a*5-tick*2.8);
      const height=(pad?9:inside?32:26)*(1+.15*Math.sin(tick*3));
      const band=(bottom:number,top:number,alpha:number)=>{
        g.fillStyle(colour,alpha*glow).fillPoints([{x:p.x,y:p.y-bottom},{x:q.x,y:q.y-bottom},
          {x:q.x,y:q.y-top},{x:p.x,y:p.y-top}],true);
      };
      const line=(w:number,c:number,alpha:number,dy=0)=>g.lineStyle(w,c,alpha).lineBetween(p.x,p.y-dy,q.x,q.y-dy);
      // Soft ground spill, then stepped translucent curtain and travelling bright panels.
      line(pad?8:20,colour,.065);line(pad?5:10,colour,.16);
      band(0,height*.22,.38);band(height*.22,height*.52,.19);band(height*.52,height,.06+.1*phase);
      line(4,colour,.85);line(1.6,0xe4fff9,.94);
      if(i%4!==0)line(1,colour,.18+.4*phase,height);
      if(i%4===0)g.lineStyle(1.3,colour,.35+.5*phase).lineBetween(q.x,q.y,q.x,q.y-height);
      if(!pad){
        const rise=(tick*.62+i*.618)%1;
        g.fillStyle(0xc1fff1,(1-rise)*.93).fillRect(q.x-1,q.y-height*rise*1.45,2,2+phase*4);
      }
    }
    prev=q;
  }
}

/** Style an existing text object; no modal input layer or new text allocation is introduced. */
export function drawConnectionBanner(g:Phaser.GameObjects.Graphics,t:Phaser.GameObjects.Text,w:number,h:number,status:string,touch:boolean):void {
  if(status==='open'){
    t.setFontSize(18).setWordWrapWidth(0).setPosition(w/2,h*.3);return;
  }
  if(!['connecting','reconnecting','closed','lost','full'].includes(status)||!t.text)return;
  const alert=status==='lost'||status==='closed',colour=alert?0xf39872:0x8edbe7;
  // On phones use the space beneath vitals and left of the upgrade drawer/combat controls.
  const width=touch?Math.min(340,w*.44):Math.min(440,w-36);
  const x=touch?12+width/2:w/2,y=touch?Math.max(156,h*.36):Math.max(126,h*.28),size=touch?12:14;
  t.setFontSize(size).setWordWrapWidth(width-62).setAlign('center').setPosition(x+13,y);
  const height=Math.max(56,Math.min(110,t.height+24));
  panel(g,x-width/2,y-height/2,width,height,colour);
  const bx=x-width/2+23;
  g.lineStyle(2,colour,.9);g.beginPath();g.arc(bx,y,9,-Math.PI*.8,Math.PI*.8);g.strokePath();
  g.fillStyle(0xffedc7,.95);g.fillTriangle(bx-3,y-4,bx+3,y,bx-3,y+4);
  if(alert){g.lineStyle(2,colour,1);g.lineBetween(bx-8,y+11,bx+8,y-11);}
}

/**
 * Weak-link pill, top centre under the objective line: signal bars with the top ones out, and
 * "WEAK CONNECTION". Draws only; play goes on underneath (CLAUDE.md: never block the player).
 */
export function drawWeakLink(g:Phaser.GameObjects.Graphics,t:Phaser.GameObjects.Text,w:number,now:number):void {
  const blink=.6+.4*Math.abs(Math.sin(now/300)),bars=26,width=bars+t.width+22,x=w/2-width/2,y=104;
  g.fillStyle(0x1a1008,.88).fillRoundedRect(x,y-12,width,24,12);
  g.lineStyle(1.5,0xffa24a,.5+.5*blink).strokeRoundedRect(x,y-12,width,24,12);
  for(let i=0;i<4;i++){const bh=4+i*3,bx=x+11+i*5;
    g.fillStyle(i===0?0xffa24a:0x5a4636,i===0?blink:.9).fillRect(bx,y+6-bh,3,bh);}
  t.setPosition(x+bars+10,y).setAlpha(.75+.25*blink);
}
