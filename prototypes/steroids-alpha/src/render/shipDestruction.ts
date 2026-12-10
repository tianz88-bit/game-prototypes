export const SHIP_DESTRUCTION_MS=800;
export const SHIP_SMALL_BLASTS=[70,220,370,530,650] as const;
export interface ShipDestructionLook {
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
