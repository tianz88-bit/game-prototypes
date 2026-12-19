import {calibratedRig} from './capitalRig';
import type {RigModule} from './shipRig';
import type {ShipProfile} from './shipProfiles';
import {CARRIER,GUNS} from '../../sim/chassis';

// Design units at the standard 0.18 world scale. Each mount inherits only
// its parent's facing correction, never a second copy of its translation.
export function flagship(kind:'carrier'|'hive'|'sting'|'dartlet'|'medic'):ShipProfile{
  const modules:RigModule[]=[],widths:Record<string,number>={};
  function put(id:string,asset:string,x:number,y:number,width:number,band:number,parent='chassis',extra:Partial<RigModule>={}){
    modules.push({id,asset,x,y,band,parent:id==='chassis'?undefined:parent,...extra});
    widths[asset]=width;
  }
  function engine(side:number,x:number,y:number,w:number){
    const id=side<0?'engineL':side>0?'engineR':'engineCentre';
    const motion={motion:'engine' as const,motionGroup:id,side};
    put(id,'booster-core',x,y,w,23,'chassis',motion);
    put(id+'Cap','booster-cowling',x,y-w*.39,w*1.16,36,id,motion);
  }
  function bridge(x:number,y:number,w:number){
    put('cockpit','cockpit-base',x,y,w,50,'armour');
    put('canopy','cockpit-canopy',x,y,w*.78,51,'cockpit');
  }
  if(kind==='carrier'){
    // Long port catapult and a stepped gun spine share one flight deck.
    put('chassis','chassis',0,-42,420,20);
    put('armour','armour',0,-42,420,30);
    put('runway','runway',-90,-148,142,32,'armour');
    put('hangar','hangar',-90,151,179,40,'armour');
    engine(0,0,322,190);
    bridge(91,134,193);
    const gun=GUNS[CARRIER][0];
    put('gunCentre','gun',gun.right/.18,108-gun.forward/.18,90,39,'armour',{side:0,recoilScale:1.35});
  }else if(kind==='dartlet'||kind==='medic'){
    const medic=kind==='medic';
    put('chassis','chassis',0,0,medic?163:108,20);
    put('armour','armour',0,-8,medic?146:96,30);
    for(const side of [-1,1])put('wing'+side,'wing',side*(medic?83:75),medic?0:30,medic?62:109,18,'chassis',{side,mirror:side===1});
    engine(0,0,medic?76:91,63);
    bridge(0,-14,medic?103:77);
    if(!medic)put('gunCentre','gun',0,-92,43,35,'armour',{side:0});
  }else if(kind==='hive'){
    put('chassis','chassis',0,-46,245,20);
    put('armour','armour',0,-105,290,30);
    put('abdomen','abdomen',0,198,391,33);
    put('hatch','hatch',0,193,210,40,'abdomen');
    for(const side of [-1,1]){
      const flip={side,mirror:side===1};
      put('wing'+side,'wing',side*227,-79,313,10,'chassis',flip);
      put('foil'+side,'foil',side*208,33,232,12,'chassis',flip);
      put('horn'+side,'horn',side*110,-279,115,41,'armour',flip);
      engine(side,side*141,30,82);
    }
    bridge(0,-203,230);
    put('gunCentre','gun',0,-305,79,39,'armour',{side:0});
  }else{
    put('chassis','chassis',0,0,99,20);
    put('armour','armour',0,-8,103,30);
    for(const side of [-1,1])put('wing'+side,'wing',side*86,40,139,10,'chassis',{side,mirror:side===1});
    engine(0,0,131,71);
    bridge(0,-12,78);
    put('gunCentre','gun',0,-123,57,39,'armour',{side:0});
  }
  return {shipId:kind==='hive'?'vey-hive':kind==='sting'?'veyr-sting':kind,modules,assets:Object.keys(widths),calibration:calibratedRig(kind,modules,widths)};
}
