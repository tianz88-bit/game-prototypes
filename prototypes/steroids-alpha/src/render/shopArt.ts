import type Phaser from 'phaser';
import type { Unlock } from '../../sim/unlocks';
import { BATTLECRUISER, MISSILE_CRUISER, shipMotion } from '../../sim/chassis';
import { text } from '../scenes/common';
import { drawUnlockEmblem } from './flightIndicators';
import { shipPreview } from './shipPreview';
import { css, turntable } from './ui';
import { CelFx } from './celFx';
import { EnergyFx } from './energyFx';
import { ShipView } from './shipView';
import { TUNE } from '../../sim/tune';

/** Use Flight's ShipView, nozzles, particle simulation, cel atlas and energy pass.
 * Flame cards run at top speed. Shield cards take hits with engines off. */
export class HangarEffects {
  private cel?:CelFx;
  private energy?:EnergyFx;
  private layer?:Phaser.GameObjects.Layer;
  private clip?:Phaser.GameObjects.Graphics;
  private draws:((time:number)=>void)[]=[];
  private elapsed=0;
  private readonly reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  constructor(private scene:Phaser.Scene){}

  clear(){
    this.draws.length=0;
    this.elapsed=0;
    this.layer?.clearMask(true);
    this.cel?.begin();
    this.energy?.begin();
    this.clip?.destroy();
    this.clip=undefined;
    this.layer=undefined;
  }

  add(x:number,y:number,w:number,h:number,chassis:number,palette:number,item:Unlock){
    if(!this.layer){
      this.cel??=new CelFx(this.scene);
      this.energy??=new EnergyFx(this.scene);
      this.clip=this.scene.make.graphics({x:0,y:0},false);
      this.layer=this.scene.add.layer().setDepth(5).setMask(this.clip.createGeometryMask());
    }
    this.clip!.fillStyle(0xffffff).fillRect(x-w/2,y-h/2,w,h);
    const ship=new ShipView(this.scene,false,chassis,palette);
    const top=shipMotion(chassis,TUNE).maxSpeed;
    const shield=item.slot==='shield';
    ship.setLook(null,item.palette??null,shield?item.colour!:null);
    const at={enginesOff:shield,x:0,y:0,scale:1,visible:true,brightness:1,shadowAlpha:0,shadowX:0,shadowY:0,orbitalGroundAlpha:0};
    let lastHit=-1;
    const draw=(ms:number)=>{
      // Cycle through incoming hit directions. Let Flight handle impact and decay.
      const hit=Math.floor((ms+190)/390);
      if(shield && hit!==lastHit){
        ship.shieldHit(-Math.PI/4+hit*Math.PI/2);
        lastHit=hit;
      }
      ship.update(at,-Math.PI/2,ms,shield?0:top,false,undefined,top);
    };
    this.cel!.begin(this.layer);
    this.energy!.begin(this.layer);
    draw(0);
    const size=shield?Math.min(w,h,190)*.49:Math.min(w*.78,h*.52,95);
    Object.assign(at,ship.fitHangar(this.layer,x,shield?y:y-h*.19,size));
    this.draws.push(draw);
  }

  update(delta:number){
    if(!this.layer || (this.reduced&&this.elapsed>0))return;
    // Warm up to a settled stream when switching cards, including reduced motion.
    const frames=this.elapsed===0?7:1;
    for(let i=0;i<frames;i++){
      this.elapsed+=frames>1?40:Math.min(50,delta);
      this.cel!.begin(this.layer);
      this.energy!.begin(this.layer);
      for(const draw of this.draws)draw(this.elapsed);
      this.cel!.end();
      this.energy!.end();
    }
  }
}

/** Show the cosmetic on a fighter or a sample pilot plate, at shop-card scale. */
export function shopArt(scene:Phaser.Scene,u:Unlock,x:number,y:number,w:number,h:number,chassis:number,palette:number,name:string,effects:HangarEffects){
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
  if(u.slot==='flame'||u.slot==='shield'){
    effects.add(x,y,w,h,chassis,palette,u);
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
