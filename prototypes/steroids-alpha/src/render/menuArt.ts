import type Phaser from 'phaser';
import type { MenuRect } from './landingLayout';
import { hangarStructure } from './hangarParts';

const hangarLightKey = 'menu-hangar-light';
export const menuIce = 0xa5ddeb;
const graphite = 0x101820;

/** Steel maintenance bay with a shared pool of overhead light. */
export function menuHangar(scene: Phaser.Scene, w: number, h: number, hero: MenuRect): void {
  const bay=scene.add.graphics().setDepth(-3);
  const x=hero.x, deck=hero.y+hero.h*.28;
  const half=Math.max(hero.h*.86,Math.min(hero.w*.41,260));
  const wallLeft=x-half,wallRight=x+half,beam=Math.min(18,half*.13);
  const roof=Math.max(26,hero.y-hero.h*.68),floor=Math.min(h-12,deck+Math.max(13,hero.h*.14));
  scene.add.rectangle(w/2,h/2,w,h,0x111921).setDepth(-4);
  hangarStructure(scene,w,h,x,roof,floor);
  const duct=scene.add.graphics().setDepth(-2.7);
  const cornice=Math.max(28,h*.13);
  const truss=[{x:0,y:0},{x:w,y:0},{x:w,y:cornice*1.22},{x:x+half*.52,y:cornice*.65},{x:x-half*.52,y:cornice*.65},{x:0,y:cornice*1.22}];
  duct.fillStyle(0x101921,.97).fillPoints(truss,true);
  duct.lineStyle(2,0x485f70,.58).strokePoints(truss,true);
  for(const side of [-1,1]){
    const edge=side<0?0:w,joint=x+side*half*.54,elbow=x+side*half*1.12;
    if(side<0?elbow<=edge:elbow>=edge)continue;
    duct.lineStyle(Math.max(5,h*.018),0x26343f,1).beginPath().moveTo(edge,cornice*.35).lineTo(elbow,cornice*.35).lineTo(joint,cornice*.72).strokePath();
    duct.lineStyle(2,0x617984,.56).beginPath().moveTo(edge,cornice*.32).lineTo(elbow,cornice*.32).lineTo(joint,cornice*.67).strokePath();
    duct.lineStyle(2,0x758e9a,.48).lineBetween(edge,cornice*1.2,elbow,cornice*.83);
  }
  for(const px of [w*.18,w*.49,w*.79]){
    const width=Math.min(w*.12,126),y=cornice*.58;
    duct.fillStyle(0x080f17,.95).fillRoundedRect(px-width/2-5,y-5,width+10,12,3);
    duct.fillStyle(0xa2bfca,.72).fillRoundedRect(px-width/2,y,width,2,1);
  }
  bay.fillStyle(0x202932,1).fillRect(0,floor,w,h-floor);
  bay.lineStyle(4,0x111a22,.9).lineBetween(0,floor,w,floor);
  bay.fillStyle(0x26323c,1).fillRect(wallLeft,roof,half*2,floor-roof);
  const panel=[{x:wallLeft,y:roof},{x:wallRight,y:roof},{x:wallRight-beam,y:floor},{x:wallLeft+beam,y:floor}];
  bay.fillStyle(0x313e48,1).fillPoints(panel,true);
  bay.lineStyle(1,0x58707c,.55).strokePoints(panel,true);

  const doorW=half*.96,doorTop=roof+beam*1.6,doorH=Math.max(24,floor-doorTop-10),doorX=x-doorW/2;
  bay.fillStyle(0x141e27,1).fillRect(doorX-beam,doorTop-5,doorW+beam*2,doorH+11);
  bay.fillStyle(0x2e3b46,1).fillRect(doorX,doorTop,doorW,doorH);
  bay.fillStyle(0x1b2933,.65).fillRect(doorX,doorTop+doorH*.52,doorW,doorH*.48);
  // A segmented blast door, with recessed service intakes in the wall on either side.
  bay.lineStyle(2,0x101921,.95).lineBetween(x,doorTop,x,floor-4);
  for(const row of [.28,.51,.74]){
    const y=doorTop+doorH*row;
    bay.lineStyle(2,0x1a2630,.9).lineBetween(doorX,y,doorX+doorW,y);
    bay.lineStyle(1,0x6b7d88,.28).lineBetween(doorX+4,y+2,doorX+doorW-4,y+2);
  }
  for(const side of [-1,1]){
    const serviceX=x+side*half*.72;
    bay.fillStyle(0x131f28,1).fillRoundedRect(serviceX-beam*.78,doorTop+8,beam*1.56,doorH*.66,3);
    for(let i=0;i<5;i++){
      const y=doorTop+12+i*doorH*.09;
      bay.lineStyle(1,0x637783,.55).lineBetween(serviceX-beam*.6,y,serviceX+beam*.6,y);
    }
    const edge=x+side*half;
    const beamShape=[{x:edge,y:roof},{x:edge+side*beam,y:0},{x:edge+side*beam*2.1,y:0},{x:edge+side*beam*.72,y:floor},{x:edge,y:floor}];
    bay.fillStyle(0x0e161e,1).fillPoints(beamShape,true);
    bay.lineStyle(2,0x687d89,.44).lineBetween(edge,roof,edge,floor);
    bay.lineStyle(1,0x8999a2,.33).lineBetween(edge,roof,edge+side*beam,0);
  }

  // Floor seams converge under the ship. Near panels are broader than the back panels.
  for(const side of [-1,1])for(const lane of [.4,.78,1.2]){
    bay.lineStyle(1,0x68808f,.33).lineBetween(x+side*half*lane,floor,x+side*w*lane*.94,h);
  }
  for(const row of [.12,.32,.66]){
    const y=floor+(h-floor)*row;
    bay.lineStyle(2,0x101820,.75).lineBetween(0,y,w,y);
    bay.lineStyle(1,0x5e7581,.25).lineBetween(0,y+2,w,y+2);
  }

  bay.fillStyle(0x141d26,1).fillRect(wallLeft,roof-beam*.72,half*2,beam);
  const lampW=half*.94;
  bay.fillStyle(0xccd8d5,1).fillRoundedRect(x-lampW/2,roof-beam*.38,lampW,Math.max(2,beam*.21),2);
  bay.lineStyle(1,0x8ca2ad,.5).lineBetween(wallLeft+beam,roof-beam,wallRight-beam,roof-beam);
  if(!scene.textures.exists(hangarLightKey)){
    const light=scene.textures.createCanvas(hangarLightKey,256,256);
    if(light){
      const c=light.getContext(),glow=c.createRadialGradient(128,111,12,128,128,126);
      glow.addColorStop(0,'rgba(179,215,226,.19)');glow.addColorStop(.5,'rgba(139,189,210,.10)');glow.addColorStop(1,'rgba(139,189,210,0)');
      c.fillStyle=glow;c.fillRect(0,0,256,256);light.refresh();
    }
  }
  if(scene.textures.exists(hangarLightKey)){
    scene.add.image(x,roof+(floor-roof)*.45,hangarLightKey).setDisplaySize(half*2.1,Math.max(140,(floor-roof)*2)).setDepth(-2);
  }
}

export function drawMenuStage(g: Phaser.GameObjects.Graphics, hero: MenuRect, warp: MenuRect, formTop: number, footer: number, w: number, h: number): void {
  const y=hero.y+hero.h*.29, rx=Math.min(hero.w*.42,hero.h*.63), ry=Math.max(6,rx*.22);
  const pad=[{x:hero.x-rx*.72,y:y-ry},{x:hero.x+rx*.72,y:y-ry},{x:hero.x+rx,y:y+ry},{x:hero.x-rx,y:y+ry}];
  g.fillStyle(0x0e171f,1).fillPoints(pad.map(point=>({x:point.x,y:point.y+5})),true);
  g.fillStyle(0x2d404a,1).fillPoints(pad,true);
  g.lineStyle(1,0x7c96a1,.68).strokePoints(pad,true);
  g.fillStyle(0x0e1922,.55).fillEllipse(hero.x,y-1,rx*1.30,ry*1.0);
  for(const side of [-1,1]){
    const x=hero.x+side*rx*.7;
    g.lineStyle(2,menuIce,.72).lineBetween(x-4,y+ry-3,x+4,y+ry-3);
    g.lineStyle(1,0x879597,.56).lineBetween(x+side*7,y-ry+2,x+side*12,y-ry+6);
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

export function menuButtonFace(g: Phaser.GameObjects.Graphics,b: MenuRect,style:'secondary'|'utility'|'selected'='secondary'): void {
  const x=b.x-b.w/2,y=b.y-b.h/2, utility=style==='utility', selected=style==='selected';
  g.fillStyle(0x070f17,.93).fillRoundedRect(x,y+3,b.w,b.h,4);
  g.fillStyle(selected?0x2b414b:utility?0x17232d:0x24343f,1).fillRoundedRect(x,y,b.w,b.h,4);
  g.lineStyle(1,selected?menuIce:0x77909e,utility?.48:.77).strokeRoundedRect(x+.5,y+.5,b.w-1,b.h-1,4);
  g.lineStyle(1,0xa5c3cf,.32).lineBetween(x+6,y+3,x+b.w-6,y+3);
  if(!utility){
    g.fillStyle(selected?menuIce:0x7397aa,.72).fillRect(x+4,y+9,2,b.h-18);
    g.lineStyle(1,0x09151e,.9).lineBetween(x+7,y+b.h-5,x+b.w-7,y+b.h-5);
  }
}

export function menuPressFace(g: Phaser.GameObjects.Graphics, b: MenuRect, progress: number): void {
  const x=b.x-b.w/2+2,y=b.y-b.h/2+2,alpha=1-progress;
  g.clear();
  g.fillStyle(0x081720,.23*alpha).fillRoundedRect(x,y,b.w-4,b.h-4,3);
  g.lineStyle(2,menuIce,.35+.55*alpha).strokeRoundedRect(x+1,y+1,b.w-6,b.h-6,4);
  const spread=Math.max(10,(b.w-14)*(1-progress*.72));
  g.fillStyle(0xd5f5ff,.85*alpha).fillRect(b.x-spread/2,y+b.h-7,spread,2);
}

export function utilityIcon(g: Phaser.GameObjects.Graphics, id: string, x: number, y: number): void {
  g.lineStyle(1.25,0x96b3c4,.95);
  if(id==='settings'){
    for(const [offset,knob] of [[-4,-2],[0,3],[4,-1]]){
      g.lineBetween(x-6,y+offset,x+6,y+offset);g.fillStyle(0x96b3c4,1).fillRect(x+knob-1,y+offset-1,2,2);
    }
  }else if(id==='hangar'){
    g.strokeRect(x-6,y-5,12,10);
    g.lineBetween(x,y-5,x,y+5);
    g.lineBetween(x-3,y+1,x-1,y+1);g.lineBetween(x+1,y+1,x+3,y+1);
  }else if(id==='learn'){
    g.beginPath().moveTo(x-6,y+4).lineTo(x,y-5).lineTo(x+6,y+4).lineTo(x,y+1).closePath().strokePath();
  }else if(id==='account'){
    g.strokeCircle(x,y-3,2.4);
    g.beginPath().arc(x,y+6,5,Math.PI,Math.PI*2,false).strokePath();
  }else{
    g.lineBetween(x-4,y,x+4,y-4);g.lineBetween(x-4,y,x+4,y+4);
    for(const [dx,dy] of [[-4,0],[4,-4],[4,4]])g.strokeCircle(x+dx,y+dy,1.4);
  }
}
