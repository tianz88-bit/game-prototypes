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

export function drawMenuStage(g: Phaser.GameObjects.Graphics, warp: MenuRect, formTop: number, footer: number, w: number, h: number, scale=1): void {
  // A single machined console holds the launch controls. The deck remains visible under the ship.
  const inset=w>990?16:9,x=warp.x-warp.w/2-inset, width=warp.w+2*inset;
  const bottom=Math.min(footer-3,warp.y+warp.h/2+69*scale);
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
  const dw=Math.min(w-12,w>=1000?432*scale:380);
  metalPanel(g,(w-dw)/2,footer,dw,44*scale+10,'recess');
  for(const side of [-1,1])g.lineStyle(1,0x838b91,.34).lineBetween(w/2+side*dw/6,footer+15,w/2+side*dw/6,footer+44*scale-5);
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
  g.fillStyle(0x103856).fillPoints([{x:panel+16,y},{x:x+w,y},{x:x+w,y:y+h-corner},{x:x+w-corner,y:y+h},{x:panel,y:y+h}],true);
  if(w>214)for(let i=1;i<4;i++){
    const a=panel-i*8;
    g.fillStyle(i===1?0x008ad6:0x1e4d6b,.98-i*.16).fillPoints([{x:a+16,y},{x:a+21,y},{x:a+5,y:y+h},{x:a,y:y+h}],true);
  }
  // A cutaway warp gate with concentric emitter hoops and light streaks.
  const cx=x+b.w-b.h*.73,r=b.h*.37;
  for(let i=0;i<6;i++){
    const dy=(i-2.5)*r*.29;
    g.lineStyle(i%2+1,menuIce,.32).lineBetween(cx-r*(.94+i%3*.21),b.y+dy,cx,b.y+dy);
  }
  g.fillStyle(0x063259).fillEllipse(cx,b.y,r*1.45,2*r);
  for(const [offset,size,c,weight] of [[-5,1,0x008fe9,4],[0,1,0x39edff,4],[0,.9,0xf4ffff,1.6],[0,.69,0x068ce6,2],[0,.52,0x29cffa,1]]){
    g.lineStyle(weight,c,1).strokeEllipse(cx+offset,b.y,r*size*1.35,2*r*size);
  }
  g.fillStyle(0xffffff).fillTriangle(cx-r*.32,b.y-r*.3,cx+r*.35,b.y,cx-r*.32,b.y+r*.3);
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

// Only the icon end of a key is enamel. Keep the label over dark steel.
export const actionTint:Record<string,number>={
  hangar:0xff8835, learn:0x36edb4, settings:0x6cbdff, account:0xb4a0ff, share:0x59ead6, warp:0x3be6ff
};

export function actionBadge(g:Phaser.GameObjects.Graphics,b:MenuRect,id:string){
  const c=actionTint[id],x=b.x-b.w/2+3,y=b.y-b.h/2+3,h=b.h-7,w=Math.min(44,b.w*.31);
  const field=[{x,y:y+7},{x:x+7,y},{x:x+w,y},{x:x+w-9,y:y+h},{x,y:y+h}];
  g.fillStyle(c,.13).fillPoints(field,true);
  g.lineStyle(2,c,.85).lineBetween(x+w,y,x+w-9,y+h);
  g.lineStyle(2,c).lineBetween(x+7,y,x+w,y);
  utilityIcon(g,id,x+(w-5)/2,b.y,Math.min(1.18,w/35));
  return w-4;
}

export function utilityIcon(g:Phaser.GameObjects.Graphics,id:string,x:number,y:number,k=1){
  const c=actionTint[id],ink=0x09131f,white=0xf2fcff;
  const poly=(colour:number,...v:number[])=>{
    const pts=[];
    for(let i=0;i<v.length;i+=2)pts.push({x:x+v[i]*k,y:y+v[i+1]*k});
    g.fillStyle(colour).fillPoints(pts,true);
  };
  const disk=(t:number,a:number,b:number,d:number)=>g.fillStyle(t).fillCircle(x+a*k,y+b*k,d*k);
  if(id==='hangar'){
    // Orange blast doors and the silhouette of a fighter on the lift.
    poly(ink,-12,9,-12,-4,0,-11,12,-4,12,9);
    poly(c,-11,8,-11,-3,0,-10,11,-3,11,8,7,8,7,-1,0,-5,-7,-1,-7,8);
    poly(0xffda94,-11,-3,0,-10,11,-3,11,-1,0,-8,-11,-1);
    poly(white,0,-3,2,2,6,5,2,5,1,8,-1,8,-2,5,-6,5,-2,2);
    for(const s of [-1,1])poly(0xb64314,7*s,4,11*s,1,11*s,4,7*s,7);
  }else if(id==='learn'){
    // Flight school wings.
    for(const s of [-1,1]){
      poly(c,3*s,-4,13*s,-4,10*s,0,5*s,0);
      poly(0x0eaf97,6*s,2,9*s,2,7*s,5);
    }
    poly(white,0,-11,6,5,0,2,-6,5);
    poly(c,0,-6,2,1,0,0,-2,1);
    poly(c,-3,5,0,4,3,5,0,10);
  }else if(id==='settings'){
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4;
      g.lineStyle(3.6*k,c).lineBetween(x+5*k*Math.cos(a),y+5*k*Math.sin(a),x+9*k*Math.cos(a),y+9*k*Math.sin(a));
    }
    disk(c,0,0,7);disk(ink,0,0,4.7);disk(white,0,0,2.6);
  }else if(id==='account'){
    disk(c,0,-1,8);poly(0x7365da,-7,0,7,0,5,7,0,9,-5,7);
    poly(ink,-7,-3,7,-3,6,2,0,4,-6,2);
    poly(white,-6,-2,-1,-2,-4,1,-6,1);
    poly(0xdecfff,-3,5,3,5,2,7,-2,7);
  }else if(id==='share'){
    poly(c,-10,-1,10,-9,5,9,-1,4,-5,8,-5,2);
    poly(ink,-5,2,7,-6,-1,4,-4,7);
    poly(white,-10,-1,10,-9,-5,0);
  }
}

/**
 * Settings tab strip (owner, 17 December 2026): tabs, not buttons. The tabs share one rail; the
 * active tab is lit, carries the accent bar and opens into the content well below it, while the
 * others sit flat and dim on the rail. Returns nothing: the caller keeps the hit boxes.
 */
export function menuTabs(g:Phaser.GameObjects.Graphics,x:number,y:number,w:number,h:number,count:number,active:number,bottom:number):void{
  const tw=w/count,rail=y+h,well=0x111a24,edge=0x74c8ff;
  // The well every tab opens into.
  g.fillStyle(well,.94).fillRect(x,rail,w,Math.max(0,bottom-rail));
  g.lineStyle(1,edge,.32).lineBetween(x,rail,x,bottom).lineBetween(x+w,rail,x+w,bottom).lineBetween(x,bottom,x+w,bottom);
  for(let i=0;i<count;i++){
    const tx=x+i*tw;
    if(i===active)continue;
    g.fillStyle(0x0b1016,.9).fillRect(tx+2,y+6,tw-4,h-6);
    g.lineStyle(1,0x869099,.35).strokeRect(tx+2.5,y+6.5,tw-5,h-6);
  }
  // The rail, broken under the active tab so it reads as one piece with the well.
  const ax=x+active*tw;
  g.lineStyle(1,edge,.6).lineBetween(x,rail,ax,rail).lineBetween(ax+tw,rail,x+w,rail);
  g.fillStyle(well,1).fillRect(ax,y,tw,h+1);
  g.fillStyle(0x1b2d42,.85).fillRect(ax+1,y+1,tw-2,h*.45);
  g.lineStyle(1,edge,.9).lineBetween(ax,rail,ax,y).lineBetween(ax,y,ax+tw,y).lineBetween(ax+tw,y,ax+tw,rail);
  g.fillStyle(0x68ecff,1).fillRect(ax+8,y,tw-16,3);
}
