import type Phaser from 'phaser';
import type { MenuRect } from './landingLayout';
import { hangarStructure } from './hangarParts';

const hangarLightKey = 'menu-hangar-light';
export const menuIce = 0xa5ddeb;
const graphite = 0x101820;

/** Overhead service deck. Raised pieces share a short, downward-facing edge. */
export function menuHangar(scene: Phaser.Scene, w: number, h: number, hero: MenuRect): (time:number)=>void {
  const deck=scene.add.graphics().setDepth(-4);
  const tile=Math.max(56,Math.min(120,hero.h*.57));
  deck.fillStyle(0x27333c,1).fillRect(0,0,w,h);
  for(let y=-tile*.35,row=0;y<h;y+=tile,row++){
    for(let x=(row%2-.7)*tile,col=0;x<w;x+=tile*1.6,col++){
      const shade=[0x2c3942,0x29353e,0x303d45][(row*3+col)%3];
      deck.fillStyle(shade,1).fillRect(x+1,y+1,tile*1.6-2,tile-2);
      deck.lineStyle(1,0x56636b,.24).lineBetween(x+2,y+2,x+tile*1.6-2,y+2);
      deck.fillStyle(0x15232a,.65).fillRect(x+tile*1.6-9,y+tile-9,3,3);
    }
  }

  const padW=Math.min(hero.w*.84,hero.h*1.32),padH=hero.h*1.13;
  const edge=Math.min(28,Math.max(10,padW*.12));
  const updateStructure=hangarStructure(scene,w,h,hero.x,hero.y,padW,padH);

  const left=hero.x-padW/2,right=hero.x+padW/2,top=hero.y-padH/2,bottom=hero.y+padH/2;
  const pad=[{x:left+edge,y:top},{x:right-edge,y:top},{x:right,y:top+edge},
    {x:right,y:bottom-edge},{x:right-edge,y:bottom},{x:left+edge,y:bottom},
    {x:left,y:bottom-edge},{x:left,y:top+edge}];
  const lift=scene.add.graphics().setDepth(-2.7);
  lift.fillStyle(0x101b22,.95).fillPoints(pad.map(p=>({x:p.x,y:p.y+5})),true);
  lift.fillStyle(0x3b4c55,1).fillPoints(pad,true);
  lift.lineStyle(1.5,0x81929a,.62).strokePoints(pad,true);
  const innerW=padW-edge*1.64,innerH=padH-edge*1.64;
  lift.fillStyle(0x293942,1).fillRoundedRect(hero.x-innerW/2,hero.y-innerH/2,innerW,innerH,edge*.55);
  lift.lineStyle(1,0x152630,.9).strokeRoundedRect(hero.x-innerW/2,hero.y-innerH/2,innerW,innerH,edge*.55);
  lift.lineStyle(1,0x95aab1,.31).strokeCircle(hero.x,hero.y,Math.min(innerW,innerH)*.43);
  if(padW>80){
    for(const side of [-1,1]){
      const x=hero.x+side*(padW/2-6);
      lift.fillStyle(0x1a2b33,1).fillRect(x-3,hero.y-innerH*.31,6,innerH*.62);
      for(const offset of [-.24,0,.24]){
        lift.fillStyle(menuIce,.75).fillRect(x-1.5,hero.y+innerH*offset-3,3,6);
      }
    }
  }

  if(!scene.textures.exists(hangarLightKey)){
    const light=scene.textures.createCanvas(hangarLightKey,192,192);
    if(light){
      const c=light.getContext(),glow=c.createRadialGradient(96,96,6,96,96,94);
      glow.addColorStop(0,'rgba(191,219,226,.18)');glow.addColorStop(.56,'rgba(134,177,193,.08)');glow.addColorStop(1,'rgba(134,177,193,0)');
      c.fillStyle=glow;c.fillRect(0,0,192,192);light.refresh();
    }
  }
  const span=Math.max(90,hero.h*1.3);
  const glow=scene.textures.exists(hangarLightKey)
    ? scene.add.image(hero.x,hero.y,hangarLightKey).setDisplaySize(span,span).setDepth(-2.6)
    : undefined;
  // A small contact shadow offsets the ship vertically in the same direction as the cargo edges.
  const shadow=scene.add.graphics().setDepth(-2.5);
  shadow.fillStyle(0x071017,.18).fillEllipse(hero.x,hero.y+hero.h*.12,padW*.55,padH*.38);
  shadow.fillStyle(0x071017,.11).fillEllipse(hero.x,hero.y+hero.h*.14,padW*.63,padH*.46);
  const signals=scene.add.graphics().setDepth(-2.45);
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return time=>{
    updateStructure?.(time);
    const wave=reduced?0:Math.sin(time/920);
    glow?.setAlpha(.78+wave*.12);
    signals.clear();
    for(const side of [-1,1]){
      const x=hero.x+side*(padW/2-6),y=hero.y-innerH*.24;
      signals.fillStyle(menuIce,.10+wave*.04).fillCircle(x,y,8);
      signals.fillStyle(0xb7f5fb,.56+wave*.27).fillRect(x-1,y-2,2,4);
    }
  };
}

export function drawMenuStage(g: Phaser.GameObjects.Graphics, warp: MenuRect, formTop: number, footer: number, w: number, h: number): void {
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
