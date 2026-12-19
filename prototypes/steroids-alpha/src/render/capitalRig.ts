import {checkCalibration,type Calibration,type RigModule} from './shipRig';

// Parent-relative lift (up, side, down), then side-view compression on the north
// and south edges. Keep depth order fixed while blendOffsets interpolates.
type Relief=Record<string,[number,number,number,number?,number?]>;
const carrier:Relief={
  chassis:[0,0,0],hangar:[20,16,12],runway:[2,2,1],armour:[12,10,7],
  'booster-core':[0,0,0],'booster-cowling':[15,12,9],
  'cockpit-base':[22,18,13],'cockpit-canopy':[9,7,5],gun:[6,5,4]
};
const hive:Relief={
  chassis:[0,0,0],horn:[9,7,4,9,-4],abdomen:[10,8,5],hatch:[16,13,9],foil:[-7,-6,-4,25,-10],wing:[-12,-10,-7,33,-12],armour:[24,20,15],
  'booster-core':[6,5,4,18,-7],'booster-cowling':[23,19,13],
  'cockpit-base':[16,13,10],'cockpit-canopy':[12,10,7],gun:[-20,-17,-12]
};
const sting:Relief={
  chassis:[0,0,0],wing:[-4,-3,-2,12,-4],armour:[8,7,5],
  'booster-core':[2,2,1,7,-2],'booster-cowling':[10,8,6],
  'cockpit-base':[8,6,4],'cockpit-canopy':[5,4,3],gun:[-6,-5,-4]
};

const kestrel:Relief={chassis:[0,0,0],wing:[-6,-5,-3,14,-6],armour:[11,9,6],
  'booster-core':[2,2,1,15,-7],'booster-cowling':[12,10,7],'cockpit-base':[15,12,9],'cockpit-canopy':[11,9,6],gun:[9,7,5,-3,1]};
const puffin:Relief={chassis:[0,0,0],wing:[-3,-2,-1,12,-5],armour:[13,11,7],
  'booster-core':[3,2,1,10,-4],'booster-cowling':[14,12,8],'cockpit-base':[18,14,10],'cockpit-canopy':[9,7,5],gun:[6,5,4,-4,2]};

export function calibratedRig(kind:'kestrel'|'puffin'|'carrier'|'hive'|'sting'|'dartlet'|'medic',parts:readonly RigModule[],widths:Record<string,number>):Calibration{
  const dartlet:Relief={...sting,wing:[-2,-2,-1,8,-3]};
  const medic:Relief={...sting,wing:[4,3,2,6,-2]};
  const relief={carrier,hive,sting,kestrel,puffin,dartlet,medic}[kind];
  const lift={dartlet:13,medic:11,carrier:36,hive:42,sting:21,kestrel:27,puffin:26}[kind];
  const cal:Calibration={version:7,hoverLift:lift,shadow:{x:lift*.7,y:lift*1.4,opacity:.55},modules:{}};
  for(const m of parts){
    const [up,side,down,north=0,south=0]=relief[m.asset];
    const y=(v:number)=>({x:0,y:v});
    const z=m.band;
    cal.modules[m.id]={width:widths[m.asset],order:{up:z,right:z,down:z,left:z},
      offsets:{up:y(-up),right:y(-side+(m.side===-1?north:south)),down:y(-down),left:y(-side+(m.side===1?north:south))}};
  }
  return checkCalibration(cal,parts);
}
