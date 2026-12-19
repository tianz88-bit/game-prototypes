import type Phaser from 'phaser';
import {logicalSize} from '../base';
import {clientTune} from '../clientTune';
import {intents} from '../input/intents';
import {escorts} from '../render/shipArt';
import {ShipView} from '../render/shipView';
import {veyrProfile} from '../render/veyr';
import {fitCamera} from './common';

export function capitalLab(scene:Phaser.Scene){
  const bg=scene.add.graphics().setDepth(-20);
  const formation=new URLSearchParams(location.search).get('trial')==='formation';
  const wing=new URLSearchParams(location.search).get('trial')==='wing';
  const ships=wing?[new ShipView(scene,false,6),new ShipView(scene,false,3,0,escorts.dartlet),new ShipView(scene,false,3,0,escorts.medic)]:formation?[0,5,8].map(i=>new ShipView(scene,false,i)):[new ShipView(scene,false,6),new ShipView(scene,false,7,0,veyrProfile(scene,'Veyr Hive')),
    new ShipView(scene,false,3,0,veyrProfile(scene,'Veyr Sting'))];
  const labels=[...(wing?['CARRIER','INTERCEPTOR','MEDIC']:formation?['FALCON','KESTREL','PUFFIN']:['CARRIER','VEYR HIVE','STING']),'AUTO','↑','→','↓','←',formation?'TRAILS':'FIGHT'].map((label,i)=>
    scene.add.text(0,0,label,{fontFamily:'Arial',fontStyle:'bold',fontSize:i<3?'14px':'17px',color:(formation||wing||i===0)?'#87eaff':i<3?'#ff9378':'#f3faff'}).setOrigin(.5).setDepth(90));
  let angle=0,mode=0,last=0,burst=0,oldW=0,oldH=0;
  intents.drainTaps();
  return (time:number)=>{
    const {w,h}=logicalSize();
    if(w<10||h<10)return;
    if(w!==oldW||h!==oldH){fitCamera(scene);oldW=w;oldH=h;}
    const cell=Math.min(84,w/6),left=(w-6*cell)/2;
    for(const tap of intents.drainTaps()){
      const i=Math.floor((tap.x-left)/cell);
      if(tap.y<h-58||i<0||i>5)continue;
      if(i===5){location.search=formation?'?trial=missiles':'?trial=carrier';return;}
      mode=i;
    }
    const dt=Math.min(60,time-last);last=time;
    angle=mode?(mode-1)*Math.PI/2:angle+dt*Math.PI/6000;
    bg.clear().fillStyle(0x091522).fillRect(0,0,w,h);
    bg.fillStyle(0x24394d);
    for(let x=w/2%32;x<w;x+=32)for(let y=12;y<h-58;y+=32)bg.fillRect(x,y,1.6,1.6);
    for(let i=0;i<6;i++){
      const x=left+(i+.5)*cell;
      bg.fillStyle(mode===i?0x176080:i===5?0x904327:0x1b3043).fillRoundedRect(x-cell/2+2,h-52,cell-4,44,6);
      labels[i+3].setPosition(x,h-30);
    }
    const portrait=h>w,span=Math.min(w*.36,(h-90)*(portrait?.45:.75),328);
    const fire=time-burst>1560;
    if(fire)burst=time;
    ships.forEach((ship,i)=>{
      const x=w*(formation&&!portrait?[.17,.5,.83]:portrait?[.26,.74,.5]:[.21,.605,.885])[i],y=portrait?(h-60)*(i===2?.74:.28):(h-60)*.53;
      const d=wing&&i?span*(i===1?.62:.46):formation?Math.min(w*.29,span):span*(i===2?.48:1);
      labels[i].setPosition(x,portrait&&i===2?(h-60)*.52:Math.max(20,(h-60)*.53-span*.54-22));
      bg.lineStyle(1,i&&!formation&&!wing?0x583647:0x245777,.72).strokeCircle(x,y,d*.54);
      const scale=d/((wing&&i?(i===1?310:265):formation?550:i===2?402:900)*clientTune.render.shipScale);
      if(fire)ship.fire(formation?(Math.floor(time/1560)%2?1:-1):0);
      ship.update({x,y,visible:true,scale,brightness:1,wingman:true,shadowAlpha:.42,
        shadowX:x+d*.036,shadowY:y+d*.063},angle-Math.PI/2,time,55,false);
    });
  };
}
