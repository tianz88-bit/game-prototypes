export const SHIP_DESTRUCTION_MS=800;
export const SHIP_SMALL_BLASTS=[70,220,370,530,650] as const;
export interface ShipDestructionLook {
  /** Spin speed range (radians a second at the start; it slows with the slide). */
  deathSpinMin:number;
  deathSpinMax:number;
  /** Largest random crash pitch and bank (degrees, through the part tilt). */
  deathPitch:number;
  deathBank:number;
  /** Each small blast's time moves up to this many ms either way. */
  deathBlastJitterMs:number;
  /** Chance a small blast blows a part off, and how that part flies (rig-local units a second, radians a second, ms). */
  deathPartChance:number;
  deathPartSpeed:number;
  deathPartSpin:number;
  deathPartLifeMs:number;
  /** Parts torn off the moment the ship dies (one more half the time). */
  deathOpenParts:number;
  /** Rig brightness for the whole collapse, applied on the first frame (no fade). */
  deathBrightness:number;
  /** Time constant (s) of the wreck's slide: it keeps its last velocity and slows exponentially. */
  deathDriftSeconds:number;
}
/**
 * Universal visual crash, independent of gameplay death or respawn timing. The rig darkens at once,
 * shrinks onto its shadow with the landing scale (progress feeds ShipPlacement.landed), and slides on
 * along its last velocity: drift is the seconds of that velocity travelled so far.
 */
export function shipDestructionPose(age:number,look:ShipDestructionLook):{progress:number;brightness:number;drift:number;finished:boolean} {
  const t=Math.max(0,Math.min(1,age/SHIP_DESTRUCTION_MS)),ease=t*t*(3-2*t);
  const tau=Math.max(1e-3,look.deathDriftSeconds),sec=Math.max(0,Math.min(age,SHIP_DESTRUCTION_MS))/1000;
  return{progress:ease,brightness:look.deathBrightness,drift:tau*(1-Math.exp(-sec/tau)),finished:age>=SHIP_DESTRUCTION_MS};
}

export interface BlownPartFlight { id:string; at:number; vx:number; vy:number; spin:number; lifeMs:number }
export interface DeathBlastSpot { angle:number; reach:number; along:number; side:number; blowOff:boolean; pick:number; partSpeed:number; partSpin:number }
/** One death's random look, rolled when it starts so every crash differs. */
export interface DeathCrash {
  heading0:number; spin:number; pitch:number; bank:number;
  /** Small blast times (ms after death), ascending, and where each lands. */
  blastAt:number[]; blastSpots:DeathBlastSpot[];
  /** Parts blown off so far (filled in as the blasts go off). */
  blown:BlownPartFlight[];
  /** How many parts tear off at once on death, and which (0..1 picks into the candidate list). */
  openPicks:number[];
  /** Set once those first parts are off. */
  opened:boolean;
  /** When the final explosion burst the rest of the rig apart (scene time), if it has. */
  burstAt?:number;
}
export function rollDeathCrash(look:ShipDestructionLook,rand:()=>number,heading:number):DeathCrash {
  const sign=()=>rand()<.5?-1:1,between=(a:number,b:number)=>a+(b-a)*rand();
  const last=SHIP_DESTRUCTION_MS-40;
  const blastAt=SHIP_SMALL_BLASTS.map(t=>Math.max(30,Math.min(last,t+(rand()*2-1)*look.deathBlastJitterMs))).sort((a,b)=>a-b);
  const blastSpots=blastAt.map(()=>({angle:rand()*Math.PI*2,reach:between(.4,1),along:between(-.68,.68),side:between(-.3,.3),blowOff:rand()<look.deathPartChance,pick:rand(),partSpeed:look.deathPartSpeed*between(.7,1.3),partSpin:sign()*look.deathPartSpin*between(.5,1)}));
  const openPicks=Array.from({length:Math.max(0,Math.round(look.deathOpenParts))+(rand()<.5?1:0)},()=>rand());
  return{heading0:heading,spin:sign()*between(look.deathSpinMin,look.deathSpinMax),pitch:(rand()*2-1)*look.deathPitch,bank:sign()*look.deathBank*between(.5,1),blastAt,blastSpots,blown:[],openPicks,opened:false};
}
