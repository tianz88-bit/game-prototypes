import type Phaser from 'phaser';
import { BATTLECRUISER, GUNS, MISSILE_CRUISER } from '../../sim/chassis';
import { missileRefillSeconds } from '../../sim/ship';
import { TUNE } from '../../sim/tune';
import { SLOTS } from '../../sim/weapons';
import { text, titleType } from '../scenes/common';
import { shipPreview } from './shipPreview';
import { css, metal, metalPanel, turntable } from './ui';
import { shopAction } from './credits';
import { emblem } from './slotArt';

function bonus(factor:number){
  const value=Math.round((factor-1)*100);
  return (value>0?'+':'')+value+'%';
}

// Both the offer and the hangar describe the fixed kit, independent of fighter variants.
export function cruiserTraits(missiles:boolean,carrier=false){
  if(carrier)return {title:'CARRIER WINGS',role:'ESCORT',slot:2,
    lines:['4 fighters + 4 repair drones','40° bow lock directs attacks','Safe return halves cooldown'],
    offer:'4 + 4 craft\nLock to focus',requirements:[[2,4],[3,2]]};
  const m=TUNE.missileCruiser,b=TUNE.battlecruiser;
  const guns=GUNS[BATTLECRUISER].length;
  const refill=missileRefillSeconds({chassis:MISSILE_CRUISER,missileTier:m.minMissiles},TUNE);
  const damage=bonus(m.missileDamageFactor),range=bonus(m.rangeFactor);
  return missiles?{
    title:m.capacity+' CRUISER MISSILES',
    role:'SIEGE',slot:1,
    lines:['ALT becomes a full missile rack',damage+' damage  /  '+range+' lock range','1 cannon  ·  '+Number(refill.toFixed(2))+'s per missile refill'],
    offer:m.capacity+' missiles\n'+damage+' damage',
    requirements:[[1,m.minMissiles],[3,m.minMines]]
  }:{
    title:guns+'× HEAVY CANNONS',
    role:'FRONTLINE',slot:0,
    lines:['PRIMARY fires in sequence',b.baseTurrets+' deck turrets minimum  /  '+TUNE.ciws.shots+'-shot bursts','Heavy shields  ·  Slower turns'],
    offer:guns+'× cannons\n'+TUNE.ciws.shots+'-shot turrets',
    requirements:[[0,b.minGuns],[2,b.minTurrets]]
  };
}

export function evolutionCard(scene:Phaser.Scene,build:0|1|2,name:string,status:string,active:boolean,
    x:number,y:number,w:number,h:number,palette:number,price:number|null,short:boolean){
  const missile=build===1,trait=cruiserTraits(missile,build===2),slot=SLOTS[trait.slot];
  const g=scene.add.graphics(),left=x-w/2,top=y-h/2,bottom=top+h;
  const compact=h<330,small=h<165,accent=slot.colour;
  const label=(cx:number,cy:number,value:string,size:number,colour:string,width:number,display=false)=>{
    const t=text(scene,cx,cy,value,size,colour).setOrigin(.5);
    if(display)titleType(t);
    t.setScale(Math.min(1,width/Math.max(1,t.width)),1);
  };
  metalPanel(g,left,top,w,h,active?'evolution':'standard');
  const tiny=h<122;
  const head=tiny?18:compact?24:44,foot=tiny?19:compact?25:45,req=tiny?18:compact?23:47;
  const base=bottom-foot-req,body=base-top-head;
  const artH=compact?body:Math.min(220,body-113);
  const artW=compact?Math.min(w*.31,body+16):w-18;
  const ax=left+9,ay=top+head;
  label(x,top+head/2,name.toUpperCase(),compact?14:21,css(metal.light),w-32,true);
  turntable(g,ax,ay,artW,artH);
  const cx=ax+artW/2,cy=ay+artH/2;
  for(const dir of [-1,1]){
    const a=dir===1?0:Math.PI;
    g.lineStyle(2,accent,.76).beginPath().arc(cx,cy,Math.min(artW,artH)*.42,a-.52,a+.52).strokePath();
  }
  shipPreview(scene,build===2?6:missile?MISSILE_CRUISER:BATTLECRUISER,palette,cx,cy,artW-5,artH-4,{spin:true});
  if(!compact){
    g.fillStyle(accent,.16).fillRect(ax+6,ay+7,82,21);
    label(ax+47,ay+17,trait.role,12,css(accent),76);
  }
  // Signature ability and its trade-offs sit directly above the required tracks.
  const sx=compact?ax+artW+5:ax,sw=left+w-9-sx;
  const sy=compact?ay:ay+artH,available=base-sy;
  const step=Math.min(compact?18:23,available/(tiny?3.2:4.5));
  const mid=sy+available/2,headline=mid-step*(tiny?.82:1.48);
  const band=step*1.4;
  g.fillStyle(accent,.13).fillRect(sx,headline-band/2,sw,band);
  g.fillStyle(accent).fillRect(sx,headline-band/2,3,band);
  emblem(g,build===2?'drone':missile?'missile':'primary',sx+band*.66,headline,band*.45,accent);
  label(sx+sw/2+band*.5,headline,trait.title,compact?14:20,css(accent),sw-band*1.4,true);
  if(tiny)label(sx+sw/2,mid+step*.69,trait.lines[1],10,css(metal.light),sw-4);
  else trait.lines.forEach((line,i)=>label(sx+sw/2,mid+step*(i-.13),line,compact?(small?11:13):16,
    i===1?'#ffffff':'#c1ccd6',sw-4));
  const ry=base+req/2;
  trait.requirements.forEach(([id,level],i)=>{
    const track=SLOTS[id],tw=(w-24)/2,tx=left+10+i*(tw+4);
    const bh=compact?18:28;
    g.fillStyle(0x0f141a).fillRoundedRect(tx,ry-bh/2,tw,bh,3);
    g.fillStyle(track.colour).fillRect(tx+3,ry-bh*.3,3,bh*.6);
    label(tx+tw/2+2,ry,'REQ  '+track.label+'  LV '+level,compact?11:14,css(track.colour),tw-12);
  });
  const by=bottom-foot/2-1;
  shopAction(scene,x,by,w-20,foot-5,status,price,active,short);
}
