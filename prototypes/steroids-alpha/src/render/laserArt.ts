import type Phaser from 'phaser';

// Keep friendly and hostile fire in distinct colour families at every level.
const pilot=[0x64dcff,0x4ebaff,0x838fff,0xb778ff,0xf488ff];
const enemy=[0xffab6a,0xff9053,0xff7048,0xff5053,0xff345d];
const scatter=[0xffab38,0xffb943,0xffca50,0xffdc62,0xffec86];
export function gunTint(b:{mine:boolean;tier?:number;spread?:boolean;tower?:unknown;small?:boolean}){
  if(b.tower)return 0xffae6d;
  if(b.small)return b.mine?0x54cdff:0xff745d;
  return (b.mine?(b.spread?scatter:pilot):enemy)[Math.min(4,b.tier??0)];
}
export const gunScale=(tier=0)=>1+Math.min(4,tier)*.125;

export const classicLaser = new URLSearchParams(location.search).get('laser') === 'classic';

/** A compressed pulse with a short ion wake. The centreline ends at the projected shot head. */
export function drawLaserPulse(g: Phaser.GameObjects.Graphics,head:{x:number;y:number;scale:number},tail:{x:number;y:number},own:boolean,look:number,tint?:number):void {
  const dx=head.x-tail.x,dy=head.y-tail.y,travel=Math.hypot(dx,dy);
  if(travel<.01)return;
  const tx=dx/travel,ty=dy/travel,sx=-ty,sy=tx;
  const k=head.scale,half=Math.max(1.6,2.45*k),length=Math.max(8,travel*1.13);
  const p=(u:number,v:number)=>({x:head.x+tx*u+sx*v,y:head.y+ty*u+sy*v});
  const colour=tint??(own?(look===1?0xb6a6ff:0x6edaff):0xff9a71);
  const penumbra=own?(look===1?0x504aa1:0x245d93):0x903e38;
  const core=own?0xf1ffff:0xfff3d8;
  const wake=[p(-length*1.95,0),p(-length*.40,-half*.88),p(-length*.24,half*.88)];
  g.fillStyle(penumbra,.55).fillPoints(wake,true);
  const pulse=[p(-length*.94,0),p(-length*.50,-half*.69),p(-half*1.45,-half),p(0,-half*.38),p(0,half*.38),p(-half*1.45,half),p(-length*.50,half*.69)];
  g.fillStyle(0x0b1722,.93).fillPoints(pulse,true);
  g.lineStyle(Math.max(1,k),colour,.97).strokePoints(pulse,true);
  g.fillStyle(colour,.9).fillPoints([p(-length*1.39,0),p(-half*1.5,-half*.78),p(0,0),p(-half*1.5,half*.78)],true);
  g.fillStyle(core,1).fillPoints([p(-length*.82,0),p(-half*1.45,-half*.45),p(-.25,0),p(-half*1.45,half*.45)],true);
  for(const sign of [-1,1]){
    const start=p(-length*.48,sign*half*1.24),end=p(-length*1.29,sign*half*1.86);
    g.lineStyle(Math.max(.65,k*.62),colour,.52).lineBetween(start.x,start.y,end.x,end.y);
  }
}

/** Cold emitter flare collapses into a short afterglow at the barrel. */
export function drawLaserMuzzle(g: Phaser.GameObjects.Graphics,x:number,y:number,scale:number,angle:number,age:number,opacity:number):void {
  if(age<0||age>=78)return;
  const t=age/78,alpha=(1-t)**1.6*opacity,c=Math.cos(angle),s=Math.sin(angle);
  const p=(u:number,v:number)=>({x:x+(c*u-s*v)*scale,y:y+(s*u+c*v)*scale});
  const flash=1-t*.58,w=7*flash;
  g.fillStyle(0x54c6ff,.85*alpha).fillPoints([p(-2,0),p(3,-w),p(8,-w*.45),p(23*flash,0),p(8,w*.45),p(3,w)],true);
  g.fillStyle(0xf3ffff,alpha).fillPoints([p(0,0),p(5,-2.7*flash),p(16*flash,0),p(5,2.7*flash)],true);
  if(t<.65){
    const end=10+12*t;
    for(const sign of [-1,1]){
      const start=p(5,sign*(3+t*4)),tip=p(end,sign*(6+t*6));
      g.lineStyle(Math.max(.7,scale),0x9fedff,alpha*.8).lineBetween(start.x,start.y,tip.x,tip.y);
    }
  }
}

/** Fast contact highlight over the slower spark shower. */
export function drawPulseContact(g:Phaser.GameObjects.Graphics,x:number,y:number,k:number,angle:number,age:number):void {
  if(age>=.31)return;
  const progress=age/.31,fade=(1-progress)**1.5,c=Math.cos(angle),s=Math.sin(angle);
  const p=(u:number,v:number)=>({x:x+(c*u-s*v)*k,y:y+(s*u+c*v)*k});
  const r=4.5*(1-progress*.47);
  g.fillStyle(0xfff6e6,fade).fillPoints([p(-r,0),p(0,-r),p(r*1.4,0),p(0,r)],true);
  if(progress>0){
    const offset=3+progress*11,base=p(offset,0);
    for(const side of [-1,1]){
      const end=p(offset+4,side*(4+progress*8));
      g.lineStyle(Math.max(.8,k),0xffae76,fade*.86).lineBetween(base.x,base.y,end.x,end.y);
    }
  }
}
