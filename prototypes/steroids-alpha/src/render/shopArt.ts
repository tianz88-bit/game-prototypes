import type Phaser from 'phaser';
import type { Unlock } from '../../sim/unlocks';
import { BATTLECRUISER, MISSILE_CRUISER } from '../../sim/chassis';
import { text } from '../scenes/common';
import { drawUnlockEmblem } from './flightIndicators';
import { shipPreview } from './shipPreview';
import { css, turntable } from './ui';

/** Show the cosmetic on a fighter or a sample pilot plate, at shop-card scale. */
export function shopArt(scene:Phaser.Scene,u:Unlock,x:number,y:number,w:number,h:number,chassis:number,palette:number,name:string){
  const g=scene.add.graphics(), d=Math.min(w,h,176);
  turntable(g,x-w/2,y-h/2,w,h);
  const colour=u.colour??u.palette?.[2]??0x90e6ff;
  const fx=scene.add.graphics();
  const animate=(draw:(t:number)=>void)=>{
    const tick=(ms:number)=>{fx.clear();draw(ms*.001);};
    tick(400);
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    scene.events.on('update',tick);
    fx.once('destroy',()=>scene.events.off('update',tick));
  };
  if(u.slot==='flame'){
    const p=u.palette!,k=d/100;
    animate(t=>{
      for(const side of [-1,1]){
        const px=x+side*d*.15,py=y+d*.07;
        const length=d*(.32+.032*Math.sin(t*22+side));
        for(let i=0;i<3;i++){
          const a=(10-i*3)*k;
          fx.fillStyle(p[i+1],i===0?.84:1).fillTriangle(px-a,py,px+a,py,px,py+length*(1-i*.21));
        }
        for(let j=0;j<7;j++){
          const q=(t*1.8+j*.37)%1;
          fx.fillStyle(p[j%4],1-q).fillRect(px+Math.sin(j*12+side)*10*k,py+q*d*.38,2*k,5*k);
        }
      }
    });
    shipPreview(scene,chassis,palette,x,y-d*.11,d*.63,d*.57);
  }else if(u.slot==='shield'){
    shipPreview(scene,chassis,palette,x,y,d*.55,d*.54);
    animate(t=>{
      const r=.386*d;
      fx.fillStyle(colour,.14).fillCircle(x,y,r);
      for(let i=0;i<12;i++){
        const a=i*Math.PI/6;
        fx.lineStyle(d*.04,colour,.7+.28*Math.sin(t*3+a)).beginPath().arc(x,y,r,a,a+.48).strokePath();
      }
      const a=t*1.3;
      fx.lineStyle(2,0xffffff,.9).beginPath().arc(x,y,r-3,a,a+.65).strokePath();
    });
  }else if(u.slot==='killfx'){
    animate(t=>{
      const q=(t*.66)%1,r=d*(.11+q*.36);
      fx.lineStyle(3,colour,1-q).strokeCircle(x,y,r);
      for(let i=0;i<24;i++){
        const a=i*2.399+t*.15,dx=Math.cos(a),dy=Math.sin(a),l=r*(.65+.35*Math.cos(i*45));
        fx.fillStyle(i%3?colour:0xffe2ad,.94-q*.65).fillTriangle(x+dx*l,y+dy*l,x-dy*d*.04,y+dx*d*.04,x+dy*d*.04,y-dx*d*.04);
      }
      fx.fillStyle(0xfff4df).fillCircle(x,y,d*.08);
    });
  }else if(u.slot==='tag'||u.slot==='badge'){
    const badge=u.slot==='badge',bw=Math.min(w-8,184);
    const cy=y+(badge?d*.27:0);
    if(badge)drawUnlockEmblem(g,u,x,y-d*.12,d*.55);
    g.fillStyle(0x111d2a).fillRoundedRect(x-bw/2,cy-14,bw,28,4);
    g.fillStyle(badge?0xf4c584:colour).fillRect(x-bw/2+2,cy-9,3,18);
    const tag=text(scene,x,cy,name||'Pilot 01',Math.min(20,d*.22),badge?'#f3f7fd':css(colour)).setOrigin(.5);
    tag.setScale(Math.min(1,(bw-20)/tag.width));
  }else if(u.slot==='qol'){
    const k=Math.min(w/165,h/88,1.25);
    for(let i=0;i<3;i++){
      const py=y+(i-1)*24*k;
      g.fillStyle(0x192d3b).fillRoundedRect(x-76*k,py-10*k,152*k,20*k,3);
      g.fillStyle(i===1?0xf47760:0x76eac7).fillCircle(x-65*k,py,4*k);
      text(scene,x-55*k,py,['EXTRACTED','DESTROYED','EXTRACTED'][i],11*k).setOrigin(0,.5);
      text(scene,x+66*k,py,['04:12','01:32','03:48'][i],11*k,'#afc5df').setOrigin(1,.5);
    }
  }else{
    const craft=u.slot==='ship'?u.index!:u.slot==='evolution'?(u.index?MISSILE_CRUISER:BATTLECRUISER):chassis;
    shipPreview(scene,craft,u.slot==='palette'?u.index!:palette,x,y,w-4,h-4,{spin:true});
  }
}
