import { metalPanel } from './ui';
import type Phaser from 'phaser';
import type { MenuRect } from './landingLayout';
import { hangarStructure } from './hangarParts';

const hangarLightKey = 'menu-hangar-light';
export const menuIce = 0xa5ddeb;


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
  // A single machined console holds the launch controls. The deck remains visible under the ship.
  const inset=w>990?16:9,x=warp.x-warp.w/2-inset, width=warp.w+2*inset;
  const bottom=Math.min(footer-3,warp.y+warp.h/2+69);
  metalPanel(g,x,formTop-4,width,bottom-formTop+4,'recess');
  if(formTop>85&&h>=500){
    for(const side of [-1,1]){
      const y=side===1?bottom+2:formTop-20;
      g.fillStyle(0x080c10,.94).fillRect(x+16,y,width-32,14);
      for(let i=0;i<8;i++)g.fillStyle(0x65696c,.6).fillRect(x+23+i*6,y+3,3,7);
      g.lineStyle(1,0x969da1,.4).lineBetween(x+86,y+6,x+width-25,y+6);
    }
  }
  // Small utility dock instead of a full-width opaque footer.
  const dw=Math.min(w-12,w>=1000?432:380);
  metalPanel(g,(w-dw)/2,footer,dw,54,'recess');
  for(const side of [-1,1])g.lineStyle(1,0x838b91,.34).lineBetween(w/2+side*dw/6,footer+15,w/2+side*dw/6,footer+39);
}

export function warpFace(g:Phaser.GameObjects.Graphics,b:MenuRect):void{
  const x=b.x-b.w/2,y=b.y-b.h/2;
  const w=b.w,h=b.h,corner=10;
  // Enamel launch key, with an exposed black housing under its leading edge.
  const key=(offset:number)=>[{x,y:y+corner+offset},{x:x+corner,y:y+offset},
    {x:x+w,y:y+offset},{x:x+w,y:y+h-corner+offset},{x:x+w-corner,y:y+h+offset},{x,y:y+h+offset}];
  g.fillStyle(0x060c13).fillPoints(key(6),true);
  g.fillStyle(0x6f8993).fillPoints(key(4),true);
  g.fillStyle(0xdce6e6).fillPoints(key(0),true);
  g.fillStyle(0xfafff8,.7).fillPoints([{x,y:y+corner},{x:x+corner,y},{x:x+w*.61,y},{x:x+w*.47,y:y+h},{x,y:y+h}],true);
  g.lineStyle(2,0xffffff,.9).lineBetween(x+corner,y+1,x+w-2,y+1);
  g.lineStyle(2,0x95aab3,.7).lineBetween(x+1,y+h-1,x+w-corner,y+h-1);
  const panel=x+w-h*1.35;
  g.fillStyle(0x152935).fillPoints([{x:panel+16,y},{x:x+w,y},{x:x+w,y:y+h-corner},{x:x+w-corner,y:y+h},{x:panel,y:y+h}],true);
  if(w>214)for(let i=1;i<4;i++){
    const a=panel-i*8;
    g.fillStyle(0x192c37,.78-i*.18).fillPoints([{x:a+16,y},{x:a+21,y},{x:a+5,y:y+h},{x:a,y:y+h}],true);
  }
  // A cutaway warp gate with concentric emitter hoops and light streaks.
  const cx=x+b.w-b.h*.73,r=b.h*.37;
  for(let i=0;i<6;i++){
    const dy=(i-2.5)*r*.29;
    g.lineStyle(i%2+1,menuIce,.32).lineBetween(cx-r*(.94+i%3*.21),b.y+dy,cx,b.y+dy);
  }
  g.fillStyle(0x07151d).fillEllipse(cx,b.y,r*1.45,2*r);
  for(const [offset,size,c,weight] of [[-5,1,0x708a90,3],[0,1,0xd9eef1,3],[0,.76,0x5bdcff,2],[0,.53,0x3384a4,1]]){
    g.lineStyle(weight,c,1).strokeEllipse(cx+offset,b.y,r*size*1.35,2*r*size);
  }
  g.fillStyle(0xdffaff).fillTriangle(cx-r*.32,b.y-r*.3,cx+r*.35,b.y,cx-r*.32,b.y+r*.3);
}

export function menuButtonFace(g:Phaser.GameObjects.Graphics,b:MenuRect,style:'secondary'|'utility'|'selected'='secondary'):void{
  if(style==='utility')return;
  metalPanel(g,b.x-b.w/2,b.y-b.h/2,b.w,b.h,style==='selected'?'selected':'standard');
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
    // Dock shutter with a recessed open doorway.
    g.fillStyle(0xc4cdd1).fillPoints([{x:x-9,y:y+6},{x:x-9,y:y-3},{x,y:y-8},{x:x+9,y:y-3},{x:x+9,y:y+6}],true);
    g.fillStyle(0x222830).fillRect(x-6,y-2,12,8);
    for(let i=0;i<3;i++)g.fillStyle(0x8e999e).fillRect(x-5,y-1+i*2,10,1);
  }else if(id==='learn'){
    for(const s of [-1,1]){
      g.fillStyle(0xc8d2d7).fillTriangle(x,y-8,x+s*6,y+5,x,y+2);
      g.fillStyle(0x8a969c).fillTriangle(x+s*5,y-2,x+s*11,y-2,x+s*7,y+2);
    }
    g.fillStyle(0x9eacb1).fillTriangle(x-2,y+4,x+2,y+4,x,y+8);
  }else if(id==='account'){
    g.fillStyle(0xb9c5ca).fillCircle(x,y-1,7);
    g.fillStyle(0x13181e).fillRoundedRect(x-6,y-3,12,5,2);
    g.fillStyle(0x809098).fillRect(x-3,y+4,6,3);
    g.lineStyle(1,0xd5e2e8).lineBetween(x-4,y,x-2,y-2);
  }else{
    g.lineBetween(x-4,y,x+4,y-4);g.lineBetween(x-4,y,x+4,y+4);
    for(const [dx,dy] of [[-4,0],[4,-4],[4,4]])g.strokeCircle(x+dx,y+dy,1.4);
  }
}
