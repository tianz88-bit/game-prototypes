import { Room } from '../../server/src/room';
import { TUTORIAL } from '../../sim/planets';
import { TUNE } from '../../sim/tune';
import { wrap } from '../../sim/wrap';
import { flights, VeyrRun } from './veyrRuns';
import { hullCapacity, maxShield } from '../../sim/ship';
import type { ShipState } from '../../sim/ship';
import { roomSocket } from './localServer';

import type { Biome } from '../render/arcadeSurfaces';
const hz=TUNE.net.tickHz, duration=1200*hz;
const key='steroids.survival.best.v1';
export function clockText(seconds:number){
  return Math.floor(seconds/60).toString().padStart(2,'0')+':'+(seconds%60).toString().padStart(2,'0');
}
export function survivalBest(){
  try {return Math.max(0,Number(localStorage.getItem(key))||0);}catch{return 0;}
}

// One fresh in-memory room per attempt. Never contacts a bank or the multiplayer server.
export class SurvivalRun {
  readonly room:Room;
  ticks=0;
  kills=0;
  rocks=0;
  record=survivalBest();
  finished=false;
  saved=true;
  private pilot?:ShipState;
  private nextRaid=3*hz;
  private nextRock=0;
  private pilots=new Map<number,VeyrRun>();
  private nextPattern=0;
  private primes=new Set<number>();
  private primeDue=false;
  private hiveId=0;
  get hive(){return this.room.sim.ships.get(this.hiveId);}
  private chainUntil=0;
  chain=0;
  bonus=0;
  get wave(){return Math.min(20,1+Math.floor(this.ticks/(60*hz)));}
  get seconds(){return Math.ceil((duration-this.ticks)/hz);}
  get won(){return this.ticks>=duration;}
  get score(){return this.bonus+this.rocks*10+this.kills*125+Math.floor(this.ticks/hz)*5+(this.won?5000:0);}
  // Wave four can still have all four raiders alive. Leave room for the first Prime.
  get limit(){return this.wave===5 ? 5 : 2+Math.floor(this.wave*.55);}
  connect=(url:string)=>roomSocket(this.room,url);

  private finish(){
    if(this.finished)return;
    this.finished=true;
    if(this.trial){this.saved=false;return;}
    this.record=Math.max(survivalBest(),this.score);
    try{localStorage.setItem(key,String(this.record));}catch{this.saved=false;}
  }

  readonly biome:Biome=(['ocean','ember','ice'] as const)[Math.floor(Math.random()*3)];
  constructor(readonly owned:readonly string[]=[],readonly trial?:'carrier'|'kestrel'|'puffin'|'spread'|'missiles'){
    this.room=new Room(undefined,undefined,undefined,async()=>[...owned]);
    const r=this.room,w=r.sim;
    r.setPlanet(TUTORIAL);
    r.setLockstep(true);r.setManualBots(true);
    r.setTutorialRules({fire:true,shop:true,minerals:true,warp:false});
    w.lessonProtection=false;
    w.teamMode=true;
    w.hotZone={x:0,y:0,r:0,until:Number.MAX_SAFE_INTEGER};
    w.onLocalRockBreak=by=>{if(!this.finished&&this.pilot&&w.ships.get(by)===this.pilot)this.rocks++;};
    r.localPilot=(id,b)=>this.pilots.get(id)!.step(b,this.pilot!);
    r.onTutorialTick=(id,s,events)=>{
      if(this.finished||s.arrival)return;
      if(this.trial&&!this.pilot){
        if(this.trial==='missiles')Object.assign(s,{chassis:4,loadout:0,missileTier:4,missileCharges:8});
        else if(this.trial==='spread')Object.assign(s,{chassis:0,loadout:1});
        else if(this.trial==='puffin'){
          Object.assign(s,{chassis:8,loadout:0});
          this.nextRaid=20*hz;
          for(const distance of [290,590,920,1300]){
            const rock=w.spawnAsteroid(1,wrap(s.x+distance*Math.cos(s.heading),TUNE.world.width),wrap(s.y+distance*Math.sin(s.heading),TUNE.world.height));
            Object.assign(w.asteroids.get(rock)!,{vx:0,vy:0});
          }
        }else this.ticks=9*60*hz-1;
        if(this.trial==='kestrel')Object.assign(s,{chassis:5,loadout:0});
        else if(this.trial==='carrier')Object.assign(s,{chassis:6,loadout:0,turrets:4,mineTier:2,mineCharges:2,damageTier:2});
        s.hp=hullCapacity(s,TUNE);
        s.shield=maxShield(s,TUNE);
      }
      this.pilot=s;
      if(this.ticks>=this.chainUntil)this.chain=0;
      for(const d of events.deaths){
        this.pilots.delete(d.id);
        const prime=this.primes.delete(d.id);
        if(d.killer!==id)continue;
        this.kills++;
        this.chain=Math.min(5,this.chain+1);
        this.chainUntil=this.ticks+8*hz;
        this.bonus+=(this.chain-1)*25+(prime?375:0);
        // Kills, as well as mining, advance this run's upgrade choices.
        w.spawnPickup('mineral',d.x,d.y,prime?5:1);
        if(prime)w.spawnPickup('heal',d.x,d.y,0);
      }
      if(s.hp<=0){this.finish();return;}
      const n=this.wave;
      this.ticks++;
      if(this.won){this.finish();return;}
      if(this.wave!==n){
        s.hp=Math.min(hullCapacity(s,TUNE),s.hp+12);
        s.shield=maxShield(s,TUNE);
        // The preview starts damaged so repair craft deploy on the first pass.
        if(this.trial==='carrier'&&this.ticks===9*60*hz){s.hp-=12;s.shield*=.65;}
        this.nextRaid=this.ticks;
        if(this.wave%5===0)this.primeDue=true;
      }
      if(this.ticks>=this.nextRock){
        this.nextRock=this.ticks+Math.max(19,57-2*n);
        const count=this.ticks===1?4:1;
        for(let i=0;i<count&&w.asteroids.size<58;i++){
          const a=s.heading+(Math.random()-.5)*(i?4:1.6);
          const d=420+Math.random()*190;
          const rock=w.spawnAsteroid(Math.random()<.1+n*.022?0:1,
            wrap(s.x+Math.cos(a)*d,TUNE.world.width),wrap(s.y+Math.sin(a)*d,TUNE.world.height));
          const b=w.asteroids.get(rock)!;
          const speed=64+6*n+Math.random()*34;
          b.vx=-speed*Math.cos(a);b.vy=-speed*Math.sin(a);b.family=(n+i)%3;
        }
      }
      if(this.ticks>=this.nextRaid){
        this.nextRaid=this.ticks+Math.round((8.8-.32*n)*hz);
        // Alternate fly-by, pincer and surrounding formations. The last wave closes in.
        const ring=n===20 || (n>=4&&n%4===0);
        const pincer=!ring&&n>=3&&n%3===0;
        const count=Math.min(this.limit-r.tutorialBots.length,ring?6:pincer?2:1+Math.floor(n/6));
        const angle=s.heading+(this.primeDue?.42:(Math.random()-.5)*(n<4?1.6:4));
        for(let j=0;j<count;j++){
          const a=angle+(ring?j*Math.PI*2/count:pincer?j*Math.PI:(j-(count-1)/2)*.58);
          const elite=this.primeDue;
          this.primeDue=false;
          const kind=elite?(this.wave%10===0?'Hive':'Prime'):flights[this.nextPattern++%flights.length];
          const bot=r.addTutorialBot('noob',s.x+780*Math.cos(a),s.y+780*Math.sin(a),'Veyr '+kind);
          this.pilots.set(bot,new VeyrRun(kind,bot));
          if(elite)this.primes.add(bot);
          const b=w.ships.get(bot)!;
          w.clanOf.set(bot,2);
          b.heading=b.travelHeading=a+Math.PI;
          b.arrival=TUNE.warp.remoteArrivalSeconds;
          b.shield=elite?60:6+n*2;
          b.hp=Math.min(b.hp,elite?50:19+n*2);
          b.damageTier=elite?2:n>=12?1:0;
          if(kind==='Hive'){this.hiveId=bot;b.chassis=7;b.hp=220;b.shield=110;b.turrets=2;}
        }
      }
    };
  }
}
