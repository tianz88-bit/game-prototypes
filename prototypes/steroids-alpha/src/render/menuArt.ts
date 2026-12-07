import type Phaser from 'phaser';
import type { MenuRect } from './landingLayout';

const backdropKey = 'menu-orbit-backdrop';
export const menuIce = 0xa5ddeb;
const graphite = 0x101820;

/** A cached orbital backdrop shared by both renderers and reused on menu resizes. */
export function menuOrbit(scene: Phaser.Scene, w: number, h: number, hero: MenuRect): void {
  scene.add.rectangle(w/2,h/2,w,h,0x080e16).setDepth(-3);
  if(!scene.textures.exists(backdropKey)){
    const texture=scene.textures.createCanvas(backdropKey,768,384);
    if(texture){
      const c=texture.getContext();
      const haze=c.createRadialGradient(370,184,30,370,184,362);
      haze.addColorStop(0,'#334c62');haze.addColorStop(.48,'#192939');haze.addColorStop(1,'#080e16');
      c.fillStyle=haze;c.fillRect(0,0,768,384);
      let seed=17;
      const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
      for(let i=0;i<235;i++){
        const x=Math.floor(random()*768),y=Math.floor(random()*384),light=random();
        c.globalAlpha=.14+light*.52;c.fillStyle=i%4===0?'#9acde7':'#e4edf4';
        c.fillRect(x,y,light>.965?2:1,1);
      }
      c.globalAlpha=1;
      const x=354,y=536,r=306;
      const world=c.createLinearGradient(0,230,0,377);
      world.addColorStop(0,'#65889b');world.addColorStop(.1,'#334f60');world.addColorStop(.55,'#17232f');world.addColorStop(1,'#0a1119');
      c.save();
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.clip();
      c.fillStyle=world;c.fillRect(0,219,768,165);
      for(let i=0;i<45;i++){
        const at=244+random()*118,start=random()*768,length=18+random()*148;
        c.fillStyle=i%3?'rgba(137,176,183,.048)':'rgba(6,14,23,.21)';
        c.beginPath();c.moveTo(start,at);c.lineTo(start+length*.43,at-5-i%5);c.lineTo(start+length,at+2);c.lineTo(start+length*.62,at+9);c.closePath();c.fill();
      }
      c.restore();
      c.beginPath();c.arc(x,y,r,Math.PI*1.1,Math.PI*1.9);
      c.lineWidth=2;c.strokeStyle='#98c5d4';c.stroke();
      c.beginPath();c.arc(x,y,r+4,Math.PI*1.12,Math.PI*1.87);
      c.lineWidth=3;c.strokeStyle='rgba(127,186,217,.22)';c.stroke();
      texture.refresh();
    }
  }
  if(scene.textures.exists(backdropKey)){
    const scale=Math.max(w/768,h/384);
    scene.add.image(hero.x, h*.49,backdropKey).setDisplaySize(768*scale,384*scale).setDepth(-2);
  }
}


export function drawMenuStage(g: Phaser.GameObjects.Graphics, hero: MenuRect, warp: MenuRect, formTop: number, footer: number, w: number, h: number): void {
  const frameHalf=Math.min(hero.w/2,hero.h*.76+24);
  const left=Math.max(0,hero.x-frameHalf),right=Math.min(w,hero.x+frameHalf);
  const y=hero.y+hero.h*.27,rx=Math.min(hero.w*.43,hero.h*.64),ry=Math.max(7,rx*.23);
  g.fillStyle(0x081019,.55).fillEllipse(hero.x,y+4,rx*2,ry*2);
  g.lineStyle(1,0x93b9ca,.35).strokeEllipse(hero.x,y,rx*2,ry*2);
  g.lineStyle(1,0x93b9ca,.19).strokeEllipse(hero.x,y,rx*1.64,ry*1.58);
  g.lineStyle(1,menuIce,.7);
  for(const side of [-1,1]){
    const x=hero.x+side*rx;
    g.lineBetween(x-4,y,x+4,y);g.lineBetween(x,y-4,x,y+4);
  }
  if(hero.h>120){
    const top=hero.y-hero.h/2+12,low=y+ry+18;
    g.lineStyle(1,0x7c9aac,.42);
    for(const [x,side] of [[left,1],[right,-1]]){
      g.lineBetween(x,top,x+side*26,top);g.lineBetween(x,top,x,top+17);
      g.lineBetween(x,low,x+side*26,low);g.lineBetween(x,low,x,low-17);
    }
  }
  const panelX=warp.x-warp.w/2-9, panelW=warp.w+18, panelBottom=footer-6;
  if(panelBottom>formTop){
    const panelH=Math.min(panelBottom-formTop,warp.y+warp.h/2+65-formTop);
    g.fillStyle(graphite,.93).fillRoundedRect(panelX,formTop,panelW,panelH,5);
    g.lineStyle(1,0x546b7b,.65).strokeRoundedRect(panelX+.5,formTop+.5,panelW-1,panelH-1,5);
    g.lineStyle(2,menuIce,.52).lineBetween(panelX+8,formTop+.5,panelX+39,formTop+.5);
  }
  g.fillStyle(0x0a1119,.94).fillRect(0,footer,w,h-footer);
  g.lineStyle(1,0x607789,.48).lineBetween(0,footer+.5,w,footer+.5);
}

export function warpFace(g: Phaser.GameObjects.Graphics, b: MenuRect): void {
  const x=b.x-b.w/2,y=b.y-b.h/2,cut=Math.min(16,b.h*.28);
  const shape=[{x,y},{x:x+b.w-cut,y},{x:x+b.w,y:y+cut},{x:x+b.w,y:y+b.h},{x:x+cut,y:y+b.h},{x,y:y+b.h-cut}];
  g.fillStyle(0x07131e,.94).fillPoints(shape.map(p=>({x:p.x,y:p.y+4})),true);
  g.fillStyle(0x223c4b,1).fillPoints(shape,true);
  g.lineStyle(1.5,menuIce,.9).strokePoints(shape,true);
  g.fillStyle(menuIce,.85).fillRect(x+5,y+8,3,b.h-16);
  const lineX=x+b.w-42;
  g.lineStyle(1,menuIce,.34).lineBetween(lineX,y+10,lineX,y+b.h-10);
  g.lineStyle(2,menuIce,1);
  for(const offset of [0,5]){
    g.beginPath().moveTo(lineX+13+offset,b.y-6).lineTo(lineX+19+offset,b.y).lineTo(lineX+13+offset,b.y+6).strokePath();
  }
}

export function utilityIcon(g: Phaser.GameObjects.Graphics, id: string, x: number, y: number): void {
  g.lineStyle(1.25,0x96b3c4,.95);
  if(id==='settings'){
    for(const [offset,knob] of [[-4,-2],[0,3],[4,-1]]){
      g.lineBetween(x-6,y+offset,x+6,y+offset);g.fillStyle(0x96b3c4,1).fillRect(x+knob-1,y+offset-1,2,2);
    }
  }else if(id==='account'){
    g.strokeCircle(x,y-3,2.4);
    g.beginPath().arc(x,y+6,5,Math.PI,Math.PI*2,false).strokePath();
  }else{
    g.lineBetween(x-4,y,x+4,y-4);g.lineBetween(x-4,y,x+4,y+4);
    for(const [dx,dy] of [[-4,0],[4,-4],[4,4]])g.strokeCircle(x+dx,y+dy,1.4);
  }
}
