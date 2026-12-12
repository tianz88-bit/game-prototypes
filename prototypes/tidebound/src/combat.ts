import t from '../tune.json'
import {completedLine} from './chain'

export const crew=['Reef','Gale','Ember']
export const rivals=['Coral watch','Twin currents','Crown of storms']
export const relics=['Sun dial','Pearl shell','Storm seal']
export const cells=[0,1,2,3,4,5,6,7,8]
export const ranges=[cells,[0,1,2,3,4,6],[0,1,3,4]]
export type Order={kind:'attack'|'move'|'guard'|'wait',tiles:number[],zone:number[]}
export type Unit={pos:number,hp:number,max:number,order:Order|null,boost:number,shape:number[],armor:number[]}
export type State={
  wave:number,turn:number,party:Unit[],foes:Unit[],hero:number,supply:number,
  gold:number,xp:number,stock:number[],gear:number[],chains:number
}
export type Action={kind:'attack'|'home'|'hero'|'gear'|'item'|'buy',index:number}|
  {kind:'reset'|'clear'|'engage'}
type Hit={tile:number,amount:number,chain:boolean}
export type Frame={state:State,title:string,enemy:boolean,lines:number[][],hits:Hit[]}
export const key='tidebound:save:v2'
export const order=(kind:Order['kind'],tiles:number[],zone=tiles):Order=>({kind,tiles,zone})
const unit=(pos:number,hp:number,shape=[0],armor:number[]=[]):Unit=>
  ({pos,hp,max:hp,shape,armor,boost:0,order:null})
export const occupies=(u:Unit,i:number)=>u.shape.includes(i-u.pos)
export const alive=(u:Unit)=>u.hp>0
const field=(wave:number)=>{
  if(wave===0)return [unit(0,t.scoutHP),unit(1,t.scoutHP),unit(2,t.scoutHP)]
  if(wave===1)return [unit(0,t.wardenHP,[0,3],[3]),unit(2,t.rayHP)]
  return [unit(0,t.bossHP,[0,1,2,3,5],[0,2])]
}
function fresh():State{
  return {wave:0,turn:1,party:[unit(2,t.health),unit(1,t.health+t.galeHP),unit(0,t.health+t.emberHP)],
    foes:field(0),hero:0,supply:t.supplies,gold:0,xp:0,
    stock:[t.potions,t.tonics,t.rations,t.revives],gear:[],chains:0}
}
function load(){
  try{
    const data=JSON.parse(localStorage.getItem(key)||'null')
    if(data?.party?.length===3 && data.foes?.length && data.stock?.length===4)return data as State
  }catch{}
}
export const strikes=(team:Unit[])=>team.flatMap(u=>alive(u)&&u.order?.kind==='attack'?u.order.tiles:[])
export function lines(team:Unit[],defenders:Unit[]=[]){
  const covered=strikes(team).filter(i=>!defenders.some(u=>alive(u)&&u.order?.kind==='guard'&&occupies(u,i)))
  const shapes=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]]
  return shapes.filter(line=>line.every(i=>covered.includes(i)))
}
export const vacant=(team:Unit[],i:number)=>cells.includes(i)&&!team.some(u=>
  occupies(u,i)||(u.order?.kind==='move'&&u.order.tiles.includes(i)))
export const canChain=(team:Unit[],i:number)=>completedLine([...strikes(team),i],i).length>0

export class Combat {
  s:State
  random:()=>number
  constructor(random=Math.random,initial=load()){
    this.random=random
    this.s=initial??fresh()
    if(!initial)this.plan()
  }
  get phase(){
    if(!this.s.party.some(alive)||this.s.supply<=0)return 'lost'
    if(!this.s.foes.some(alive))return this.s.wave===rivals.length-1?'won':'loot'
    return 'play'
  }
  get ready(){return this.s.party.every(u=>!alive(u)||u.order)}
  get level(){return 1+Math.floor(this.s.xp/t.levelAt)}
  count(id:number){return this.s.gear.filter(g=>g===id).length}
  power(id:number){
    return t.power+[0,t.galePower,t.emberPower][id]+this.level-1+this.count(0)*t.gearPower+this.s.party[id].boost
  }
  multi(id:number){return [t.reefChain,t.galeChain,t.emberChain][id]+this.count(2)*t.gearChain}
  pick(pool:number[]){return pool[Math.floor(this.random()*pool.length)]}
  plan(){
    const {foes,party,wave,turn}=this.s
    const row=(n:number)=>[3*n,3*n+1,3*n+2]
    const occupied=party.filter(alive).map(u=>u.pos)
    for(const [id,u] of foes.entries()){
      if(!alive(u))continue
      const roll=this.random()
      const opening=turn===1
      if(!opening && roll<t.guardChance){u.order=order('guard',[u.pos]);continue}
      if(!opening && roll<t.guardChance+t.moveChance && u.shape.length===1){
        const choices=cells.filter(i=>i<6&&vacant(foes.filter(alive),i))
        u.order=choices.length?order('move',[this.pick(choices)]):order('guard',[u.pos])
        continue
      }
      if(!opening && roll>1-t.restChance){u.order=order('wait',[]);continue}
      if(!wave && opening){
        u.order=order('attack',[id])
        continue
      }
      const aim=this.pick(occupied)
      const col=aim%3
      if(wave===2 && turn%2===0){
        const pool=[...cells],targets:number[]=[]
        while(targets.length<t.stormHits && pool.length)targets.push(pool.splice(Math.floor(this.random()*pool.length),1)[0])
        u.order=order('attack',targets,cells)
      }else if(wave===2 || (wave===1 && !id)){
        u.order=order('attack',row(Math.floor(aim/3)))
      }else{
        const zone=[col,col+3,col+6]
        u.order=order('attack',[this.pick(zone.filter(i=>occupied.includes(i)))],zone)
      }
    }
  }
  use(i:number){
    const s=this.s,u=s.party[s.hero]
    if(!s.stock[i] || !u)return
    if(i===0 && alive(u) && u.hp<u.max)u.hp=Math.min(u.max,u.hp+t.heal)
    else if(i===1 && alive(u) && !u.boost)u.boost=t.boost
    else if(i===2 && s.supply<t.supplies)s.supply=Math.min(t.supplies,s.supply+t.refill)
    else if(i===3 && !alive(u)){u.hp=Math.min(u.max,t.heal);u.order=null}
    else return
    s.stock[i]--
  }
  act(a:Action):Frame[]{
    const s=this.s
    let frames:Frame[]=[]
    if(a.kind==='reset' && ['lost','won'].includes(this.phase)){this.s=fresh();this.plan()}
    else if(this.phase==='loot'){
      if(a.kind==='buy' && s.gold>=t.price){s.gold-=t.price;s.stock[a.index]++}
      if(a.kind==='gear'){
        s.gear.push(a.index)
        s.foes=field(++s.wave);s.turn=1;s.hero=0
        for(const u of s.party){u.hp=u.hp?Math.min(u.max,u.hp+t.campHeal):1;u.order=null}
        this.plan()
      }
    }else if(this.phase==='play'){
      const u=s.party[s.hero]
      if(a.kind==='hero' && s.party[a.index])s.hero=a.index
      if(a.kind==='item')this.use(a.index)
      if(a.kind==='clear')for(const h of s.party)h.order=null
      if(a.kind==='engage' && this.ready)frames=this.resolve()
      if(alive(u) && (a.kind==='attack'||a.kind==='home')){
        let next:Order|undefined
        if(a.kind==='attack' && ranges[s.hero].includes(a.index))next=order('attack',[a.index])
        if(a.kind==='home'){
          if(u.pos===a.index)next=order('guard',[u.pos])
          else if(vacant(s.party,a.index))next=order('move',[a.index])
          else{
            const index=s.party.findIndex(h=>h.pos===a.index)
            if(index>=0)s.hero=index
          }
        }
        if(next){
          u.order=next
          const open=s.party.findIndex(h=>alive(h)&&!h.order)
          if(open>=0)s.hero=open
        }
      }
    }
    try{localStorage.setItem(key,JSON.stringify(this.s))}catch{}
    return frames
  }

  private resolve(){
    const s=this.s,frames:Frame[]=[]
    const capture=(title:string,enemy=false,paths:number[][]=[],hits:Hit[]=[])=>{
      frames.push({state:structuredClone(s),title,enemy,lines:paths,hits})
    }
    const threats=lines(s.foes)
    capture(threats.length?'Enemy chain incoming':'Enemy targets locked',true,threats)
    for(const u of [...s.party,...s.foes])if(u.order?.kind==='move')u.pos=u.order.tiles[0]
    const broken=threats.length>lines(s.foes,s.party).length || lines(s.party).length>lines(s.party,s.foes).length
    capture(broken?'Guard broke a chain':'Movement & guards')
    const volley=(enemy:boolean)=>{
      const [src,dst]=enemy?[s.foes,s.party]:[s.party,s.foes]
      const paths=lines(src,dst)
      const hits:Hit[]=[]
      if(!enemy && paths.length)s.chains++
      for(const [id,u] of src.entries()){
        if(!alive(u)||u.order?.kind!=='attack')continue
        const base=enemy?t.damage+s.wave*t.growth:this.power(id)
        const motion=enemy?(u.order.tiles.length>1?t.sweep:1):(id===2?t.heavy:1)
        const roll=base*motion*(1+(this.random()*2-1)*t.variance)
        for(const tile of u.order.tiles){
          const chain=paths.some(path=>path.includes(tile))
          const victim=dst.findIndex(h=>alive(h)&&occupies(h,tile))
          if(victim<0){hits.push({tile,amount:0,chain});continue}
          const target=dst[victim]
          let damage=Math.floor(roll*(chain?(enemy?t.enemyChain:this.multi(id)):1))
          if(target.armor.includes(tile-target.pos))damage=Math.floor(damage/2)
          if(target.order?.kind==='guard'){
            const block=enemy?[t.reefBlock,t.galeBlock,t.emberBlock][victim]:t.enemyBlock
            damage=Math.floor(damage*(1-block))
          }
          if(enemy)damage-=this.count(1)*t.armor
          damage=Math.max(1,damage)
          target.hp=Math.max(0,target.hp-damage)
          hits.push({tile,amount:damage,chain})
        }
      }
      const cancelled=enemy && !paths.length && threats.length && !broken
      capture((enemy?'Enemy':'Crew')+(paths.length?' chain!':cancelled?' chain interrupted':hits.length?' strikes':' holds'),enemy,paths,hits)
    }
    volley(false)
    if(s.foes.some(alive))volley(true)
    for(const u of [...s.party,...s.foes]){u.order=null;u.boost=0}
    if(!s.foes.some(alive)){s.gold+=t.reward;s.xp+=t.experience}
    else if(s.party.some(alive)){
      s.supply--;s.turn++
      s.hero=s.party.findIndex(alive)
      if(s.supply)this.plan()
    }
    return frames
  }
}
