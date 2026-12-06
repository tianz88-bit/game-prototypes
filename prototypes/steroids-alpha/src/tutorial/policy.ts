/**
 * Tutorial v2 (owner, 6 December 2026): five short lessons a player can replay from a list.
 * 0 Turning, 1 Fighting, 2 Levelling, 3 Threats, 4 Banking. What the room allows in each.
 */
export const LESSON_COUNT=5;
export const tutorialPolicy=(lesson:number)=>({shop:lesson===2||lesson===4,minerals:lesson===2||lesson===4,fire:lesson===1||lesson===3||lesson===4,warp:lesson===4});
/** How a lesson-4 missile ended: the method the player used, or that it hit them. */
export type MissileOutcome='hit'|'outran'|'mined'|'shot';
export function missileOutcome(lastLife:number,hitPlayer:boolean,mineBlast:boolean):MissileOutcome{
  if(hitPlayer)return 'hit';
  if(lastLife<=1)return 'outran';
  return mineBlast?'mined':'shot';
}
/** Swept gate entry avoids missing a ring at dash speed, including a wrapped world edge. */
export function crossedTutorialGate(from:{x:number;y:number},to:{x:number;y:number},gate:{x:number;y:number},width:number,height:number,radius=95):boolean {
  const delta=(a:number,b:number,n:number)=>((a-b+n*1.5)%n)-n/2;
  const dx=delta(to.x,from.x,width),dy=delta(to.y,from.y,height),gx=delta(gate.x,from.x,width),gy=delta(gate.y,from.y,height);
  const t=Math.max(0,Math.min(1,(gx*dx+gy*dy)/Math.max(.001,dx*dx+dy*dy)));
  return Math.hypot(gx-dx*t,gy-dy*t)<radius;
}
