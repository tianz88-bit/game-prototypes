import type Phaser from 'phaser';
import type { OrbitalPose } from './orbitalTransition';

export const LANDING_SPARK_MS = 1400;

/** A white ignition glint dissolves into blue square ions, anchored at the completed arrival. */
export function drawLandingSpark(g:Phaser.GameObjects.Graphics,x:number,y:number,scale:number,age:number,heading:number):void {
  const p=Math.max(0,Math.min(1,age/LANDING_SPARK_MS)),fade=Math.pow(1-p,1.5),k=Math.max(.7,scale*1.8);
  if(!fade)return;
  const core=Math.exp(-p*12),dx=Math.cos(heading),dy=Math.sin(heading);
  g.fillStyle(0x63cfff,.2*fade);g.fillCircle(x,y,(8+6*p)*k);
  g.fillStyle(0xebfdff,core);g.fillRect(x-9*k,y-1.5*k,18*k,3*k);g.fillRect(x-1.5*k,y-9*k,3*k,18*k);
  for(let i=0;i<16;i++){
    const angle=i*2.39996,reach=(10+(i%5)*5)*(0.4+p)*k;
    const px=x+Math.cos(angle)*reach-dx*p*38*k,py=y+Math.sin(angle)*reach-dy*p*38*k;
    const size=(i%3?2:3)*k,twinkle=.55+.45*Math.sin(age*.018+i*4);
    g.fillStyle(i%3===0?0xf0fdff:i%3===1?0x9deeff:0x4db8ff,fade*twinkle);
    g.fillRect(px-size/2,py-size/2,size*(i%4===0?2:1),size);
  }
}

// Fixed lanes in ship space. Fade both ends of each pass so wrapping never pops.
const lanes = Array.from({length:112},(_,i)=>({
  side:(i%2?1:-1)*(.046+.52*((i*.618034)%1)**1.5),
  phase:(i*.754878)%1, speed:.52+.91*((i*.414214)%1),
  tint:i%13===0?0xffbf88:i%5===0?0xb89aff:i%3===0?0xe5ffff:0x56cdff
}));

/** Layered slipstream behind the pilot. The world is revealed while the streaks are still moving. */
export function drawOrbitalEffects(g:Phaser.GameObjects.Graphics,pose:OrbitalPose,w:number,h:number,heading=0,time=0):void {
  g.clear();if(pose.phase==='flight')return;
  const strength=pose.speedlines,space=pose.spaceAlpha;
  if(space>0){g.fillStyle(0x03091e,space);g.fillRect(0,0,w,h);}
  if(strength<=0)return;
  const span=Math.hypot(w,h),k=Math.max(.7,Math.min(w,h)/680);
  g.save();g.translateCanvas(w/2,h/2);g.rotateCanvas(heading);
  // Off-axis bands frame a dark corridor. Thin bright edges separate the near and far flows.
  for(const sign of [-1,1]){
    for(let j=0;j<6;j++){
      const y=sign*span*(.09+j*.043+.014*Math.sin(time*.002+j+sign));
      const depth=sign*span*(.035+j*.022);
      g.fillStyle(j%2?0x5544df:0x127bf4,.16*strength);
      g.fillTriangle(span*.65,y*.62,-span*.65,y,-span*.65,y+depth);
      g.fillStyle(0x51dfff,.16*strength);
      g.fillTriangle(span*.56,y*.64,-span*.65,y,-span*.65,y+sign*3*k);
    }
  }
  // A diffuse wake in the centre keeps the ship readable against the moving outer bands.
  for(let j=1;j<=10;j++){
    g.fillStyle(j<5?0x22baff:0x463ef4,.046*strength);
    g.fillEllipse(-span*.14,0,span*(.38+j*.058),k*(20+j*12),24);
  }
  for(const lane of lanes){
    const u=(lane.phase+time*.001*lane.speed)%1;
    const x=(.68-1.36*u)*span,y=lane.side*span*(.74+.52*u);
    const len=span*(.024+.15*strength)*lane.speed,tail=y+lane.side*len*.38;
    const alpha=strength*Math.min(1,u*6,(1-u)*6),width=k*lane.speed**2;
    if(lane.speed>1){
      g.fillStyle(0x388aff,.24*alpha);
      g.fillTriangle(x,y-4*width,x,y+4*width,x-len*1.25,y+(tail-y)*1.25);
    }
    g.fillStyle(lane.tint,.78*alpha);
    g.fillTriangle(x,y-width,x,y+width,x-len,tail);
  }
  g.restore();
}

/** Sparse square residuals follow the visitor's bearing and expire with a bounded presentation window. */
export function drawArrivalTrail(g:Phaser.GameObjects.Graphics,x:number,y:number,angle:number,scale:number,strength:number,time:number,seed:number,remaining=0,alien=false):void {
  if(strength<=0)return;
  const dx=Math.cos(angle),dy=Math.sin(angle);
  const tint=alien?0xdb84ff:0x76eaff;
  if(remaining>0){
    // Streamers contract along the projected flight axis. Brake flare peaks at the overshoot.
    const brake=Math.exp(-100*(remaining-.28)**2);
    g.save();g.translateCanvas(x,y);g.rotateCanvas(angle);g.scaleCanvas(scale,scale);
    for(let i=-2;i<=2;i++){
      const side=i*9,reach=(110+205*remaining)*(1-.22*Math.abs(i));
      g.fillStyle(tint,.28*strength).fillTriangle(-5,side-6,-5,side+6,-reach,side*1.6);
      g.fillStyle(0xf7ffff,.84*strength).fillTriangle(-8,side-2,-8,side+2,-reach*.8,side*1.5);
    }
    g.lineStyle(4,tint,.86*brake).strokeEllipse(3,0,44+brake*32,70+brake*55);
    g.fillStyle(0xffffff,.82*brake).fillEllipse(21,0,5,110*brake);
    g.restore();
  }
  for(let i=0;i<18;i++){
    const p=(i*.618+time*.0005)%1,behind=(18+p*110)*scale,side=Math.sin(i*17+seed)*14*scale;
    const size=(i%3===0?4:2)*scale;
    g.fillStyle(i%7===0?0xffb278:i%3===0?0xedfcff:tint,strength*(1-p)*.75);
    g.fillRect(x-dx*behind-dy*side,y-dy*behind+dx*side,size*(i%2?2:1),size);
  }
}
