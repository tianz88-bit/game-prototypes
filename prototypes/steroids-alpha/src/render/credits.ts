import type Phaser from 'phaser';
import { text } from '../scenes/common';
import { metalPanel } from './ui';

export const cr = (value:number) => value.toLocaleString('en-US');

/** Mint enamel chip with a cut C and two short currency bars. */
export function creditMark(g:Phaser.GameObjects.Graphics,x:number,y:number,size:number) {
  const k=size/32;
  const shape=(r:number,dy=0)=>Array.from({length:6},(_,i)=>{
    const a=i*Math.PI/3-Math.PI/2;
    return {x:x+Math.cos(a)*r*k,y:y+(Math.sin(a)*r+dy)*k};
  });
  g.fillStyle(0x04151f).fillPoints(shape(16.6,1.6),true);
  g.fillStyle(0x147788).fillPoints(shape(16,1),true);
  g.fillStyle(0x84ffec).fillPoints(shape(15,-1),true);
  g.fillStyle(0x123948).fillPoints(shape(12,-.4),true);
  g.fillStyle(0x25647a).fillTriangle(x-9*k,y-5*k,x,y-10*k,x+9*k,y-5*k);
  g.lineStyle(3.7*k,0xccfff3).beginPath().arc(x,y,6*k,.73,Math.PI*2-.73).strokePath();
  g.fillStyle(0xccfff3).fillRect(x-k,y-9.5*k,2*k,3*k).fillRect(x-k,y+6*k,2*k,3*k);
}

/** Balance and transient receipt share the same corner across menu and store. */
export function wallet(scene:Phaser.Scene,right:number,top:number,balance:number|null,large=false) {
  const w=large?184:140,h=large?58:40,x=right-w;
  const g=scene.add.graphics();
  metalPanel(g,x,top,w,h,'recess');
  g.fillStyle(0x44ffdf,.10).fillRect(x+5,top+5,w-10,h-10);
  g.fillStyle(0x67eed6).fillRect(x+9,top+h-3,w-18,2);
  creditMark(g,x+h*.54,top+h*.5,h*.74);
  const label=text(scene,right-12,top+(large?6:3),'CREDITS',large?12:9,'#92e9db').setOrigin(1,0).setLetterSpacing(1);
  const amount=text(scene,right-12,top+(large?19:13),'',large?30:21,'#effffb').setOrigin(1,0);
  const update=(value:number|null)=>{
    amount.setText(value===null?'—':cr(value));
    amount.setScale(Math.min(1,(w-h-16)/Math.max(1,amount.width)),1);
  };
  update(balance);
  return {label,amount,update};
}

/** Shared action rail on all hangar cards, including both cruisers. */
export function shopAction(scene:Phaser.Scene,x:number,y:number,w:number,h:number,label:string,price:number|null,active:boolean,short=false) {
  const g=scene.add.graphics(), left=x-w/2,top=y-h/2;
  const buy=price!==null, highlight=buy&&!short;
  const edge=short?0xe69169:buy?0x79f3d9:active?0x7ebedb:0x98aebb;
  g.fillStyle(highlight?0x135149:short?0x352524:active?0x142839:0x293644).fillRoundedRect(left,top,w,h,4);
  g.lineStyle(1.1,edge,active?.6:1).strokeRoundedRect(left,top,w,h,4);
  g.fillStyle(edge,.45).fillRect(left+5,top+2,w-10,1);
  const size=Math.min(16,Math.max(10,h*.5));
  const t=text(scene,x,y,label,size,highlight?'#cefff4':short?'#ffd2b8':'#dbeaf4').setOrigin(.5);
  if(buy && price>0){
    const mark=Math.min(22,h*.83),v=text(scene,0,y,cr(price),size,'#ffffff').setOrigin(0,.5);
    const space=Math.min(w-12,t.width+v.width+mark+19);
    const start=x+space/2-v.width;
    v.setX(start);
    creditMark(g,start-mark/2-4,y,mark);
    t.setOrigin(0,.5).setX(x-space/2).setScale(Math.min(1,Math.max(1,space-v.width-mark-9)/t.width),1);
  } else t.setScale(Math.min(1,(w-10)/Math.max(1,t.width)),1);
}
