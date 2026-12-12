import Phaser from 'phaser'
import tune from '../tune.json'

type Mode = 'ready' | 'run' | 'paused' | 'over'
export type Intent = 0 | 1 | 2 | 'pause' | 'start'
export type Hazard = {lane:number, contact:number, flight:number, drone:boolean, result:number}
const key = 'skyline-shift:save:v1'
function readBest():number {
  try { return Number(JSON.parse(localStorage.getItem(key) || '{}').best) || 0 }
  catch { return 0 }
}

export class Run {
  mode:Mode='ready'
  time=0
  score=0
  best=readBest()
  lives=3
  charge=0
  rush=0
  safe=0
  jumps=[-10,-10,-10]
  queued=[-10,-10,-10]
  hurt=[-10,-10,-10]
  hazards:Hazard[]=[]
  next=tune.firstContact
  count=0
  order=[0,1,2]
  get stage(){return 1+Math.floor(this.count/tune.stageSize)}
  constructor(){this.schedule()}

  private schedule(){
    while(this.next < this.time+tune.approach+0.3){
      if(!this.order.length){
        const prev=this.hazards[this.hazards.length-1]?.lane
        do {this.order=Phaser.Utils.Array.Shuffle([0,1,2])} while(this.order[0]===prev)
      }
      const lane=this.order.shift()!
      const level=this.stage-1
      this.hazards.push({lane,contact:this.next,flight:Math.max(tune.fastest,tune.approach-level*tune.acceleration),
        drone:this.stage>=tune.droneStage && Math.random()<tune.droneChance,result:0})
      this.next+=Math.max(tune.minSpacing,tune.spacing-level*tune.tighten)+Math.random()*tune.jitter
    }
  }
  intent(input:Intent){
    if(input==='pause'){
      if(this.mode==='run') this.mode='paused'
      else if(this.mode==='paused') this.mode='run'
      return
    }
    if(this.mode==='paused'){this.mode='run';return}
    if(this.mode==='over'){
      if(input!=='start') return
      Object.assign(this,new Run())
    }
    this.mode='run'
    if(input!=='start') this.queued[input]=this.time+tune.buffer
  }
  height(i:number){
    const u=(this.time-this.jumps[i])/tune.airTime
    return Math.max(0,4*tune.rise*u*(1-u))
  }
  tick(dt:number){
    if(this.mode!=='run')return
    this.time+=dt
    this.rush=Math.max(0,this.rush-dt)
    this.safe=Math.max(0,this.safe-dt)
    this.queued.forEach((deadline,i)=>{
      if(deadline>=this.time && !this.height(i)){
        this.jumps[i]=this.time
        this.queued[i]=-10
      }
    })
    this.schedule()
    for(const h of this.hazards){
      if(h.result)continue
      const delta=this.time-h.contact
      const y=this.height(h.lane)
      if(Math.abs(delta)<=tune.hitWindow && (h.drone ? y>22 : y<33) && !this.rush){
        h.result=-1
        if(this.safe)continue
        this.hurt[h.lane]=this.time
        this.safe=tune.recover
        this.charge=0
        if(--this.lives===0){this.mode='over';break}
      }else if(delta>tune.hitWindow){
        h.result=this.rush?20:10
        this.score+=h.result
        this.count++
        if(this.score>this.best){
          this.best=this.score
          try{localStorage.setItem(key,JSON.stringify({best:this.best}))}catch{}
        }
        if(!this.rush && ++this.charge>=tune.rushGoal){
          this.rush=tune.rushTime
          this.charge=0
        }
      }
    }
    this.hazards=this.hazards.filter(h=>this.time-h.contact<1.2)
  }
}
