import { HIVE } from './chassis';
import { hullCapacity, maxShield, powerGrowth, shipVelocity, type ShipState } from './ship';
import { angleDelta, wrap, wrapDelta } from './wrap';
import type { Tune } from './tune';

export const WING_CD=5;
const FUEL_SECONDS=16;
type Phase='return'|'repair'|'deck'|'launch'|'regroup'|'attack'|'break';
export class Fighter {
  constructor(readonly index:number,readonly support=false){this.timer=.25+.36*(index%4)+(support?.18:0);}
  shield=10;fuel=1;repairing=false;
  hit(damage:number){
    const absorbed=Math.min(this.shield,damage);
    this.shield-=absorbed;
    this.hp=Math.max(0,this.hp-damage+absorbed);
    if(!this.hp)this.destroy();
  }
  phase:Phase='deck';
  timer:number;
  x=0;y=0;heading=0;speed=0;hp=18;
  target=0;rounds=0;cooldown=0;shots=0;
  get side(){return this.index%2?1:-1;}
  enter(phase:Phase,seconds:number){this.phase=phase;this.timer=seconds;}
  destroy(){this.hp=0;this.target=0;this.shots=0;this.enter('deck',WING_CD);}
}

// A wing belongs to one pilot. The bow gun's lock and impacts direct its attack runs.
// Fighters keep their own world positions, headings, attack windows and replacement timers.
export class StrikeWing {
  readonly fighters:Fighter[];
  constructor(count:2|4=4){this.fighters=Array.from({length:count===4?8:2},(_,i)=>new Fighter(i,i>=4));}
  private runwayDelay=0;
  focus=0;
  remaining=0;
  designate(id:number){this.focus=id;this.remaining=3;}
  step(host:ShipState,ships:ReadonlyMap<number,ShipState>,t:Tune,dt:number,
       hostile:(id:number)=>boolean,fire:(fighter:Fighter)=>void){
    const {width:W,height:H}=t.world;
    const grow=powerGrowth(host.hullMax,t),c=Math.cos(host.heading),s=Math.sin(host.heading);
    const valid=(id:number,b:ShipState|undefined)=>b&&b!==host&&b.hp>0&&!b.arrival&&!b.warping&&hostile(id)
      && Math.hypot(wrapDelta(b.x,host.x,W),wrapDelta(b.y,host.y,H))<1050;
    this.remaining=this.remaining<=dt+1e-8?0:this.remaining-dt;
    if(!this.remaining||!valid(this.focus,ships.get(this.focus))){this.focus=0;this.remaining=0;}
    const hpCap=hullCapacity(host,t),shieldCap=maxShield(host,t);
    this.runwayDelay-=dt;
    const hive=host.chassis===HIVE;
    for(const f of this.fighters){
      f.repairing=false;
      f.timer-=dt;
      f.cooldown-=dt;
      if(f.phase==='deck'){
        if(f.timer>1e-8)continue;
        // Carrier uses a single port runway. Stings fan out from the abdomen.
        if(f.support&&host.hp>=hpCap&&host.shield>=shieldCap)continue;
        if(!hive){
          if(this.runwayDelay>1e-8)continue;
          this.runwayDelay=.15;
        }
        const side=(hive?f.side*13:-16.2)*grow,aft=(hive?34:17)*grow;
        f.x=wrap(host.x-s*side-aft*c,W);
        f.y=wrap(host.y+c*side-aft*s,H);
        f.heading=host.heading+(hive?f.side*1.08:0);f.speed=host.speed+245;f.hp=18;
        f.shield=hive?0:10;f.fuel=1;f.cooldown=0;f.shots=0;
        f.enter('launch',.42);
      }
      const homeX=wrapDelta(host.x,f.x,W),homeY=wrapDelta(host.y,f.y,H);
      const away=Math.hypot(homeX,homeY);
      if(!hive){
        f.fuel=Math.max(0,f.fuel-dt/FUEL_SECONDS);
        if(!f.fuel&&f.phase!=='return'){f.target=0;f.enter('return',0);}
        if(f.phase==='return'){
          // Approach the moving hangar, even through a wrap seam or host dash.
          const dx=homeX+(s*16.2-c*17)*grow,dy=homeY-(c*16.2+s*17)*grow;
          const d=Math.hypot(dx,dy);
          f.heading=Math.atan2(dy,dx);f.speed=Math.max(740,host.speed+350);
          if(d<=Math.max(14,dt*f.speed)){
            f.enter('deck',WING_CD*.5);
          }else{
            f.x=wrap(f.x+dx/d*f.speed*dt,W);
            f.y=wrap(f.y+dy/d*f.speed*dt,H);
          }
          continue;
        }
      }
      if(f.phase==='launch'&&f.timer<=0)f.enter(f.support?'repair':'regroup',0);
      if(f.phase==='repair'){
        // A loose moving diamond leaves the flight path clear.
        const side=f.side*92,ahead=f.index<6?54:-70;
        const dx=homeX+c*ahead-s*side,dy=homeY+s*ahead+c*side;
        const k=Math.min(1,dt*5,dt*720/Math.max(1,Math.hypot(dx,dy)));
        f.heading=Math.atan2(dy,dx);f.speed=Math.hypot(dx,dy)*k/Math.max(.001,dt);
        f.x=wrap(f.x+dx*k,W);f.y=wrap(f.y+dy*k,H);
        if(away<160&&(host.hp<hpCap||host.shield<shieldCap)){
          f.repairing=true;
          if(host.hp<hpCap)host.hp=Math.min(hpCap,host.hp+dt*.65);
          if(host.shield<shieldCap)host.shield=Math.min(shieldCap,host.shield+dt*1.25);
        }
        continue;
      }
      if(f.phase==='break'&&f.timer<=0)f.enter('regroup',.28);
      if(f.phase==='attack'&&(!valid(f.target,ships.get(f.target))||away>1100)){
        f.target=0;f.enter('regroup',.2);
      }
      if(f.phase==='regroup'&&away<630&&(f.timer<=0||this.focus)){
        let pick=this.focus,best=840;
        if(!pick)for(const [id,b] of ships){
          if(!valid(id,b))continue;
          const dx=wrapDelta(b.x,f.x,W),dy=wrapDelta(b.y,f.y,H);
          const cost=Math.hypot(dx,dy)+80*Math.abs(angleDelta(Math.atan2(dy,dx),f.heading));
          if(cost<best){best=cost;pick=id;}
        }
        if(pick){f.target=pick;f.rounds=3;f.enter('attack',2.6);}
      }
      let aim=f.heading,speed=440;
      if(f.phase==='launch'){
        speed=host.speed+310;
        if(f.timer<.23)aim+=f.side*(host.chassis===HIVE?-3:1.65)*dt;
      }else if(f.phase==='regroup'){
        const side=f.side*(125+32*(f.index>>1)),ahead=f.index<2?110:-85;
        const dx=homeX+c*ahead-s*side,dy=homeY+s*ahead+c*side;
        aim=Math.atan2(dy,dx);
        speed=away>460?630:Math.min(480,host.speed+Math.hypot(dx,dy)*.7);
      }else if(f.phase==='attack'){
        if(this.focus&&f.target!==this.focus){f.target=this.focus;f.timer=2.6;}
        const b=ships.get(f.target)!;
        const dx=wrapDelta(b.x,f.x,W),dy=wrapDelta(b.y,f.y,H),range=Math.hypot(dx,dy);
        const v=shipVelocity(b),lead=range/t.ciws.speed;
        aim=Math.atan2(dy+v.vy*lead,dx+v.vx*lead);
        if(range<395&&range>38&&f.rounds&&f.cooldown<=0&&Math.abs(angleDelta(aim,f.heading))<.17){
          fire(f);f.rounds--;f.shots++;f.cooldown=.125;
        }
        if(range<52||!f.rounds||f.timer<=0){f.enter('break',.85);aim=f.heading;}
      }else{
        // Fly through, then roll out to port or starboard. Never fire on the return leg.
        if(f.timer<.58)aim+=f.side*3.9*dt;
      }
      const turn=5.6*dt;
      f.heading+=Math.max(-turn,Math.min(turn,angleDelta(aim,f.heading)));
      f.speed+=(speed-f.speed)*Math.min(1,dt*8);
      f.x=wrap(f.x+Math.cos(f.heading)*f.speed*dt,W);
      f.y=wrap(f.y+Math.sin(f.heading)*f.speed*dt,H);
    }
  }
}
