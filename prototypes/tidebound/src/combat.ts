import t from '../tune.json'
import {completedLine} from './chain'

export const crew=['Reef','Gale','Ember']
export const rivals=['Coral warden','Dusk ray','Crown of storms']
export const relics=['Sun dial','Pearl shell','Storm seal']
export type Action={kind:'attack'|'hero'|'gear',index:number}|{kind:'heal'|'buy'|'reset'}
export type Impact={tile:number,line:number[],damage:number,retaliation:number,target:number}
const key='tidebound:save:v1'
function fresh(){
  return {wave:0,turn:0,enemy:t.enemyHealth,marks:[] as number[],hp:crew.map(()=>t.health),
    hero:0,gold:0,xp:0,potions:t.potions,gear:[] as number[],chains:0}
}
type State=ReturnType<typeof fresh>
function load():State{
  try{
    const data=JSON.parse(localStorage.getItem(key) || 'null')
    if(data?.hp?.length===3 && Array.isArray(data.marks) && Array.isArray(data.gear))return data
  }catch{}
  return fresh()
}
export class Combat {
  s=load()
  get phase(){
    if(this.s.hp.every(n=>n<=0))return 'lost'
    if(this.s.enemy<=0)return this.s.wave===rivals.length-1?'won':'loot'
    return 'play'
  }
  get level(){return 1+Math.floor(this.s.xp/t.levelAt)}
  get maxEnemy(){return t.enemyHealth+this.s.wave*t.waveGrowth}
  get power(){return t.power+this.level-1+this.s.gear.filter(x=>x===0).length*t.gearPower}
  get bonus(){return t.chainPower+this.s.gear.filter(x=>x===2).length*t.gearChain}
  get incoming(){return Math.max(1,t.damage+this.s.wave-this.s.gear.filter(x=>x===1).length*t.armor)}
  get warning(){return (this.s.turn*2+this.s.wave)%3}
  line(i:number){return completedLine([...this.s.marks,i],i)}
  act(a:Action):Impact|undefined{
    const s=this.s
    let impact:Impact|undefined
    if(a.kind==='reset' && (this.phase==='lost'||this.phase==='won'))this.s=fresh()
    else if(this.phase==='loot'){
      if(a.kind==='buy' && s.gold>=t.price){s.gold-=t.price;s.potions++}
      if(a.kind==='gear'){
        s.gear.push(a.index)
        s.wave++;s.turn=0;s.enemy=this.maxEnemy;s.marks=[]
        s.hp=s.hp.map(h=>Math.min(t.health,h+t.heal))
      }
    }else if(this.phase==='play'){
      if(a.kind==='hero' && s.hp[a.index]>0)s.hero=a.index
      if(a.kind==='heal' && s.potions>0 && s.hp[s.hero]<t.health){
        s.hp[s.hero]=Math.min(t.health,s.hp[s.hero]+t.heal);s.potions--
      }
      if(a.kind==='attack' && !s.marks.includes(a.index)){
        const i=a.index,line=this.line(i),target=s.hero
        const damage=this.power+(line.length?this.bonus:0)
        const retaliation=i%3===this.warning?this.incoming*2:this.incoming
        s.enemy=Math.max(0,s.enemy-damage)
        s.turn++;s.marks.push(i)
        if(line.length){s.chains++;s.marks=s.marks.filter(n=>!line.includes(n))}
        impact={tile:i,line,damage,retaliation:s.enemy?retaliation:0,target}
        if(!s.enemy){s.gold+=t.reward;s.xp+=t.experience}
        else{
          s.hp[target]=Math.max(0,s.hp[target]-retaliation)
          for(let d=1;d<=3;d++){
            const next=(target+d)%3
            if(s.hp[next]){s.hero=next;break}
          }
        }
      }
    }
    try{localStorage.setItem(key,JSON.stringify(this.s))}catch{}
    return impact
  }
}
