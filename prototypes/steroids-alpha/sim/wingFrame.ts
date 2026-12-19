import { MSG } from './protocol';
import { StrikeWing } from './strikeWing';
import { wrapDist2 } from './wrap';
import type { Tune } from './tune';

// Optional, server-only fan-out. One complete visible set per viewer, then a
// single empty frame when the last wing leaves. No per-tick cost in empty rooms.
const phases=['deck','launch','regroup','attack','break','repair','return'] as const;
const bytes=5+8*11;
export function wingFrame(wings:ReadonlyMap<number,StrikeWing>,x:number,y:number,t:Tune){
  const near=[];
  for(const pair of wings){
    const fighters=pair[1].fighters;
    if(fighters.length===8&&fighters.some(f=>f.phase!=='deck'&&
      wrapDist2(f.x,f.y,x,y,t.world.width,t.world.height)<=t.net.interestRadius**2))near.push(pair);
  }
  const buf=new ArrayBuffer(1+near.length*bytes),v=new DataView(buf);
  v.setUint8(0,MSG.WINGS);
  let i=1;
  for(const [id,wing] of near){
    v.setUint16(i,id);v.setUint16(i+2,wing.focus);
    v.setUint8(i+4,Math.round(wing.remaining*60));i+=5;
    for(const f of wing.fighters){
      v.setUint8(i,phases.indexOf(f.phase)|(f.repairing?8:0)|(wing.focus&&f.target===wing.focus?16:0));
      v.setUint16(i+1,Math.round(f.x*16));v.setUint16(i+3,Math.round(f.y*16));
      v.setUint8(i+5,Math.round(f.heading*128/Math.PI));v.setUint8(i+6,f.shots);
      v.setUint8(i+7,Math.ceil(f.hp));v.setUint8(i+8,Math.ceil(f.shield));
      v.setUint8(i+9,Math.round(f.fuel*255));v.setUint8(i+10,f.phase==='launch'?Math.round(f.timer*200):0);
      i+=11;
    }
  }
  return buf;
}

export function readWings(buf:ArrayBuffer,previous:ReadonlyMap<number,StrikeWing>){
  if(!buf.byteLength||(buf.byteLength-1)%bytes)return previous;
  const v=new DataView(buf),next=new Map<number,StrikeWing>();
  for(let i=1;i<buf.byteLength;){
    const id=v.getUint16(i),wing=previous.get(id)??new StrikeWing();
    wing.focus=v.getUint16(i+2);wing.remaining=v.getUint8(i+4)/60;i+=5;
    for(const f of wing.fighters){
      const flags=v.getUint8(i);
      f.phase=phases[flags&7]??'deck';f.repairing=!!(flags&8);f.target=flags&16?wing.focus:0;
      f.x=v.getUint16(i+1)/16;f.y=v.getUint16(i+3)/16;
      f.heading=v.getInt8(i+5)*Math.PI/128;f.shots=v.getUint8(i+6);
      f.hp=v.getUint8(i+7);f.shield=v.getUint8(i+8);f.fuel=v.getUint8(i+9)/255;f.timer=v.getUint8(i+10)/200;
      i+=11;
    }
    next.set(id,wing);
  }
  return next;
}
