import {flagship} from './flagships';
import { calibratedRig } from './capitalRig';
import { SHIP_PROFILES, type ShipProfile } from './shipProfiles';

// Coordinates in rig pixels. Each row sets port/starboard distance, longitudinal station and width.
export function fleetProfile(deck:boolean,miner=false):ShipProfile {
  if(deck)return flagship('carrier');
  const layout:Record<string,number[]>=miner?{
    chassis:[0,0,245],wing:[127,1,140],armour:[0,7,180],
    'booster-core':[92,122,91],'booster-cowling':[92,84,111],
    'cockpit-base':[0,4,134],'cockpit-canopy':[0,-7,109],gun:[84,-117,82]
  }:{
    chassis:[0,0,265],wing:[137,19,181],armour:[0,-15,184],
    'booster-core':[153,102,71],'booster-cowling':[153,72,90],
    'cockpit-base':[0,-33,141],'cockpit-canopy':[0,-49,111],gun:[105,-89,68]
  };
  const base=SHIP_PROFILES[1],shipId=miner?'puffin':'kestrel';
  const modules=base.modules.map(m=>{
    const [x,y]=layout[m.asset];
    return {...m,x:x*(m.side??0),y,recoilScale:m.asset==='gun'&&!deck?.945:m.recoilScale};
  });
  const calibration=calibratedRig(shipId,modules,Object.fromEntries(Object.entries(layout).map(([key,row])=>[key,row[2]])));
  return {...base,shipId,modules,assets:[...new Set(modules.map(m=>m.asset))],calibration};
}

export function fleetPanel(asset:string,deck:boolean,miner=false,escort?:'dartlet'|'medic'){
  const canvas=document.createElement('canvas');
  const aspect:Record<string,number>={hangar:.72,platform:1,'turret-head':1.24,runway:3.68,'cockpit-base':deck?.6:1,'cockpit-canopy':deck?.54:.87,wing:1.25,chassis:deck?1.87:1.05,armour:deck?1.87:1.32,gun:deck?2.61:3,'booster-core':deck?.94:1.37,'booster-cowling':deck?.68:miner?1.08:1.24};
  if(escort)Object.assign(aspect,escort==='medic'?{wing:2.2,chassis:1,armour:1,'cockpit-canopy':1}:{wing:1.06,chassis:1.8,armour:1.8,gun:2.3});
  if(miner)Object.assign(aspect,{wing:1.38,gun:2,chassis:1.23,armour:1.54});
  canvas.width=deck&&(asset==='chassis'||asset==='armour')?360:160;
  canvas.height=Math.round(canvas.width*(aspect[asset]??.94));
  const c=canvas.getContext('2d')!;
  c.scale(canvas.width/100,canvas.height/100);
  const ink='#060e2e',steel='#1b2d60',blue='#0056ed',sky='#559aff',snow='#ffe2b3',orange='#ff7800',amber='#ffb034',ice='#00e6d5';
  function p(color:string,path:string,line=0){
    const shape=new Path2D(path);
    if(line){c.strokeStyle=ink;c.lineWidth=line;c.lineJoin='round';c.stroke(shape);}
    c.fillStyle=color;c.fill(shape);
    if(line){
      c.save();c.clip(shape);
      c.translate(0,1.5);c.lineWidth=3;c.strokeStyle='rgba(255,255,255,.29)';c.stroke(shape);
      c.translate(0,-4);c.lineWidth=5;c.strokeStyle='rgba(0,9,63,.29)';c.stroke(shape);c.restore();
      c.lineWidth=1.2;c.strokeStyle=ink;c.stroke(shape);
    }
  }
  function pair(fn:()=>void){fn();c.save();c.translate(100,0);c.scale(-1,1);fn();c.restore();}
  const hull='M4 13L17 2H39L48 7L56 16L75 18L88 36V48L98 56V72L89 81L65 94H32L12 83L4 72V54L2 51V31L4 29Z';
  if(escort&&asset==='wing'){
    if(escort==='medic'){
      p(steel,'M8 18L44 3H92V96H44L8 82Z',8);
      p('#16ddad','M14 24L46 10H84V34H14ZM14 65H84V90H46L14 78Z');
      p(snow,'M8 40H88V58H8Z');
    }else{
      p(blue,'M4 77L94 4V91L49 72L4 94Z',8);
      p(snow,'M8 76L90 9V26L8 87Z');
      p(orange,'M44 63L89 37V63L65 58Z');
    }
  }else if(escort&&asset==='chassis'){
    p(steel,'M4 39L33 3H67L96 39V80L72 95H28L4 80Z',7);
  }else if(escort&&asset==='armour'){
    p(blue,'M4 50L38 3H62L96 50L76 92H24Z',6);
    pair(()=>p(snow,'M8 50L38 8V34L16 65Z'));
  }else if(escort==='medic'&&asset==='cockpit-canopy'){
    p('#063d43','M6 23L24 6H76L94 23V77L76 94H24L6 77Z',6);
    p('#67ffd0','M36 10H64V36H90V64H64V90H36V64H10V36H36Z');
  }else if(asset==='hangar'){
    p(blue,'M3 9H97V70L79 94H21L3 70Z',5);
    p(ink,'M10 12H90V46L76 61H24L10 46Z',3);
    p(ice,'M16 15H84V20H16Z');
    pair(()=>p(snow,'M5 14H12V44L29 63H20L5 48Z',2));
    p(steel,'M10 55L24 69H76L90 55V70L76 87H24L10 70Z',3);
    for(let x=28;x<80;x+=12)p(amber,`M${x} 72h7l-6 10h-7Z`);
  }else if(asset==='chassis'&&deck){
    p(steel,hull,4);
    p(ink,'M18 74H83L71 88H29Z');
    p(orange,'M8 60L25 82H72L94 65V74L64 94H33L9 80Z',2);
  }else if(asset==='armour'&&deck){
    p(blue,hull,2);
    // A single swept leading edge wraps from the catapult into the gun deck.
    p(snow,'M5 14L18 3H39L47 8L56 17L75 19L86 35L74 29L49 21L43 11H17L5 21Z');
    p(steel,'M48 24L69 25L82 37V53L91 61L78 71H49Z',2);
    p(blue,'M49 28L67 29L79 39V54L86 60H49Z');
    p(sky,'M52 32L66 33L76 42L62 36L52 37Z');
    p(snow,'M52 49L79 40V45L52 54Z');
    p(orange,'M87 49L96 56V65L87 59Z',2);
    for(const y of [55,58,61]){c.fillStyle=ink;c.fillRect(57,y,19,1.5);}
    p(orange,'M3 32L10 27V47L3 51Z',1.6);
    p(amber,'M4 33L7 31V44L4 46Z');
    p(snow,'M5 55L10 52V61L5 64Z');
    p(steel,'M13 75L50 70L88 75L66 90H34Z',2);
    p(blue,'M18 79L46 73L83 77L64 87H35Z');
    p(snow,'M14 80L32 86L35 91L19 84ZM68 86L86 80L72 87L65 90Z');
  }else if(asset==='chassis'){
    p(steel,'M28 4H72L82 24L96 34V65L77 74V89L66 96H34L23 89V74L4 65V34L18 24Z',6);
    pair(()=>{p(blue,'M8 37L32 20V78L8 61Z',3);p(orange,'M9 42L20 37V61L9 56Z',2);});
    p(ink,'M35 55H65V92H35Z');p(orange,'M40 63H60V90H40Z',2);
  }else if(miner&&asset==='wing'){
    // Ribbed ore hoppers, hard metal outer rails and a recessed gold load.
    p(steel,'M8 20L32 5H92V94H30L8 82Z',8);
    p(amber,'M8 20L32 5H90V20H28V72H8Z');
    p(ink,'M30 21H86V80H30Z');
    p(orange,'M33 57L47 29L60 44L77 26L82 65L50 78Z');
    p('#ffe87b','M38 51L47 29L53 46ZM60 44L77 26L69 58Z');
    for(const y of [20,46,72]){c.fillStyle=snow;c.fillRect(24,y,62,5);}
    p(blue,'M9 70H25L40 94L12 83Z');
  }else if(miner&&asset==='gun'){
    // Diamond-toothed cutter head, hot tip and striped hydraulic housing.
    p(steel,'M50 4L82 32V50L94 57V87L72 96H28L6 87V57L18 50V32Z',7);
    p(ice,'M50 3L73 27H28Z');p(snow,'M50 4L47 26H28Z');
    p(ink,'M15 29H85L78 53H22Z');
    p(sky,'M19 30H81L23 40H75L25 51Z');
    p(orange,'M7 56H93V84H7Z');p(amber,'M7 56H93V71H7Z');
    for(const x of [16,44,72]){c.save();c.translate(x,0);p(ink,'M0 58H13L0 72H-12Z');c.restore();}
    p(snow,'M19 78H79V83H19Z');
  }else if(miner&&asset==='armour'){
    p(steel,'M5 20L22 5H78L95 20V73L73 96H27L5 73Z',7);
    p(orange,'M7 19L22 6H78L93 19V64L73 84H27L7 64Z');
    p(amber,'M7 19L22 6H78L93 19L74 28H26ZM7 24L24 31V68L7 58Z');
    pair(()=>{p(snow,'M9 19L26 6H43L23 24Z');p(blue,'M8 61L31 77V89L8 71Z');});
    p(ink,'M30 71H70V89H30Z');p(ice,'M35 74H65V78H35Z');
  }else if(asset==='runway'){
    p(ink,'M3 7L21 2H78L97 7V99H3Z',3);
    p(steel,'M13 8L27 4H73L87 8V99H13Z');
    pair(()=>{
      p(orange,'M6 9H11V92H6Z');
      p(snow,'M20 10H27V20H20ZM31 10H38V20H31Z');
      for(const y of [24,46,68,88]){c.fillStyle=ice;c.fillRect(4,y,9,3);}
    });
    for(const y of [32,43])p(y===32?snow:amber,`M22 ${y}l28 -6 28 6v5l-28 -6 -28 6Z`);
    for(const y of [53,64,75,86]){c.fillStyle=snow;c.fillRect(47,y,6,6);}
  }else if(asset==='wing'){
    p(steel,'M5 41L26 29L37 13L95 4V96L15 81Z',7);
    p(blue,'M6 41L40 14L95 4V71L9 62Z');p(sky,'M6 41L40 14L95 4L39 24Z');
    p(snow,'M8 52L38 38V54L9 64Z');p(orange,'M10 68L33 62V83L13 78Z');
    for(let i=0;i<3;i++){c.save();c.translate(0,i*19);p(ink,'M39 30L49 23H80L86 36L45 40Z');p(amber,'M45 30L52 26H75L68 31Z');c.restore();}
  }else if(asset==='gun'){
    p(steel,'M31 9H69V53H31Z',5);
    p('#485581','M34 10H44V49H34Z');
    p(steel,'M19 5L30 2H70L81 5V18H19Z',4);
    for(const y of [7,12]){c.fillStyle=ink;c.fillRect(30,y,40,2);}
    p(snow,'M23 17H77V20H23Z',2);
    p(steel,'M19 48H81V56L93 62V91L76 97H24L7 91V62L19 56Z',5);
    p(blue,'M16 63L35 56H65L84 63V88H16Z',3);
    p(orange,'M24 66H76V85H24Z',3);
    p(steel,'M10 86H90V94H10Z',3);pair(()=>{c.fillStyle=snow;c.fillRect(18,88,12,3);});
  }else if(asset==='cockpit-base'){
    p(blue,'M5 38L26 6H74L95 38L82 78L67 94H33L18 78Z',7);
    p(snow,'M6 38L26 7H74L94 38L78 79H22Z',3);
    p('#071a67','M11 39L29 12H71L89 39L76 75H24Z',2);
    pair(()=>p(orange,'M6 39L14 34L26 73L18 76Z',2));
  }else if(asset==='cockpit-canopy'){
    p('#009da9','M5 40L25 6H75L95 40L79 90H21Z',6);
    p(ice,'M6 39L26 7H74L94 39L72 53H28Z');
    p('#e9fff4','M16 35L29 12H38L24 35Z');
    pair(()=>p('#84ffe4','M25 49L29 50L34 89H30Z'));
    if(deck)pair(()=>p(snow,'M31 6H35V90H31Z',2));
    if(miner)p(snow,'M46 6H54V89H46Z',2);
  }else if(deck&&asset==='booster-core'){
    p(steel,'M6 8H94V65L80 93H20L6 65Z',7);
    p(blue,'M8 44H92V67L83 74H17L8 67Z',3);
    p(ink,'M15 69H85L77 94H23Z',3);
    p(ice,'M20 76H80L75 89H25Z');
    p('#eaffff','M30 82H70V90H30Z');
  }else if(deck&&asset==='booster-cowling'){
    p(steel,'M4 25L21 6H79L96 25V78L82 95H18L4 78Z',6);
    p(orange,'M5 34L22 12H78L95 34V70L84 80H16L5 70Z',3);
    p(amber,'M9 34L23 15H77L90 34Z');
    for(const y of [38,51,64]){c.fillStyle=ink;c.fillRect(30,y,40,6);}
    pair(()=>p(snow,'M11 36H20V72L11 62Z',2));
  }else if(asset==='booster-core'){
    p(steel,'M8 18L25 6H75L92 18V71L79 94H21L8 71Z',7);
    p(blue,'M7 53H93V70H7Z',4);
    p(ink,'M19 78H81V91H19Z');p(ice,'M27 86H73V92H27Z');
  }else if(asset==='booster-cowling'){
    p(blue,'M6 23L27 6H73L94 23V89L82 95H18L6 89Z',6);
    p(miner?orange:blue,'M6 33H94V78L84 87H16L6 78Z',3);
    p(snow,'M6 27L19 23H81L94 27V43L82 39H18L6 43Z',3);
    p(steel,'M28 77H72V94H28Z',3);
    if(miner){
      pair(()=>p(steel,'M8 49H20V79H8Z',2));
      p(amber,'M26 49H74V67H26Z',3);
      for(const x of [29,47,65]){c.fillStyle=ink;c.fillRect(x,52,7,12);}
    }else if(!deck){
      p(orange,'M31 46H69V70L50 77L31 70Z',3);
      p(sky,'M10 46H17V71L10 66Z');
    }
  }else{
    p(steel,'M6 34L28 5H72L94 34L89 77L70 95H30L11 77Z',7);
    p(blue,'M6 34L28 5H72L94 34L81 69L50 89L19 69Z',3);
    pair(()=>{p(blue,'M6 34L28 5H49L26 32L21 65Z',3);p(sky,'M7 35L28 6L21 30L21 56Z');p(ink,'M26 77L45 85V93L30 88Z');});
    p(orange,'M37 5H63L70 32L50 46L30 32Z',2);p(amber,'M37 5H63L65 13H35Z');
    if(!deck)p(snow,'M26 65H74L67 73H33Z',2);
    if(deck)for(let i=0;i<3;i++){c.fillStyle=ink;c.fillRect(33,19+i*7,34,4);c.fillStyle=ice;c.fillRect(36,19+i*7,17,2);}
  }
  return canvas;
}
