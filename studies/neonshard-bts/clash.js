// Signal Clash. The same resolver drives previews, plays and AI search.
// Edges clockwise from north. 1 = player, -1 = rival, 0 = neutral.
export const castCards=[
 ['Gemma','Prism Breach','+2 when facing at least two rival cards.'],
 ['Ginni','Mirror Break','Breaks a defending 8 or 9 on contact.'],
 ['Claudia','Hold Fire','+3 against the centre tile.'],
 ['Tee','Blind Interval','Captures on a tie as well.'],
 ['Myuse','Null Field','When captured, she stops that chain.'],
 ['Roxxy','Event Horizon','+3 on her weakest edges.'],
 ['Kimi','One Will','+1 per adjacent ally.'],
 ['Cid','Off Beat','+2 when played in a corner.'],
 ['D. Seeker','Deep Signal','+2 when played between two corners.']
]
export const rivals=[
 [0,'Easy','Gemma plays on instinct.'],
 [7,'Normal','Cid goes for immediate captures.'],
 [2,'Hard','Claudia anticipates your reply.'],
 [5,'Expert','Roxxy plans traps several moves ahead.']
]
export function shuffle(a){
 for(let i=a.length-1;i>0;i--){
   const j=Math.floor(Math.random()*(i+1))
   ;[a[i],a[j]]=[a[j],a[i]]
 }
 return a
}
function stats(){
 // Uniform over ordered legal rolls. Each side always has 80 points.
 for(;;){
   const s=Array.from({length:3},()=>1+Math.floor(Math.random()*9))
   const fourth=20-s[0]-s[1]-s[2]
   if(fourth>=1&&fourth<=9)return [...s,fourth]
 }
}
export function deal(){
 const deck=shuffle(castCards.map((_,id)=>({id,s:stats()})))
 const board=Array(9).fill(null)
 board[4]={...deck.pop(),owner:0}
 return {board,hands:{1:deck.slice(0,4),'-1':deck.slice(4)},turn:Math.random()<.5?1:-1}
}
const around=Array.from({length:9},(_,i)=>[i-3,i%3===2?-1:i+1,i+3,i%3===0?-1:i-1])
export const margin=b=>b.reduce((n,c)=>n+(c?.owner||0),0)
export function resolve(state,index,tile){
 const {turn,hands}=state, card=hands[turn][index]
 if(!card||tile<0||tile>8||state.board[tile])throw Error('Illegal placement')
 const board=state.board.slice(),flips=[],effects=new Set(),boosts=[0,0,0,0]
 board[tile]={...card,owner:turn}
 const queue=[tile]
 for(const pos of queue){
   const {id,s}=board[pos],near=around[pos]
   if(pos!==tile&&id===4){effects.add(id);continue}
   const allies=near.filter(i=>board[i]?.owner===turn).length
   const rivals=near.filter(i=>board[i]?.owner===-turn).length
   for(const [dir,i] of near.entries()){
     const target=board[i]
     if(!target||target.owner===turn)continue
     const a=s[dir],b=target.s[(dir+2)%4]
     let boost=0
     if(pos===tile)switch(id){
       case 0: if(rivals>=2)boost=2;break
       case 1: if(b>=8)boost=10-a;break
       case 2: if(i===4)boost=3;break
       case 3: if(a===b)boost=1;break
       case 5: if(a===Math.min(...s))boost=3;break
       case 6: boost=allies;break
       case 7: if(tile%2===0)boost=2;break
       case 8: if(tile%2)boost=2;break
     }
     if(boost){boosts[dir]=boost;effects.add(id)}
     if(a+boost<=b)continue
     board[i]={...target,owner:turn}
     flips.push({pos,i,a,b,boost})
     queue.push(i)
   }
 }
 return {board,hands:{...hands,[turn]:hands[turn].filter((_,j)=>j!==index)},turn:-turn,flips,boosts,effects:[...effects]}
}
function moves(state){
 return state.hands[state.turn].flatMap((_,index)=>state.board.flatMap((c,tile)=>c?[]:[{index,tile,next:resolve(state,index,tile)}]))
}
function value(state,depth,alpha=-Infinity,beta=Infinity){
 // Negamax always evaluates from the side about to move.
 const total=state.turn*margin(state.board)
 if(!state.board.includes(null))return Math.sign(total)*100+total
 if(!depth)return total+state.board.reduce((v,c,i)=>v+state.turn*(c?.owner||0)*(i===4?.24:i%2?.12:.04),0)
 let best=-Infinity
 for(const m of moves(state)){
   const score=-value(m.next,depth-1,-beta,-alpha)
   best=Math.max(best,score);alpha=Math.max(alpha,best)
   if(alpha>=beta)break
 }
 return best
}
export function choose(state,level){
 const choices=shuffle(moves(state))
 if(!level)return choices[0]
 const left=state.board.filter(c=>!c).length
 // Roxxy solves the remaining board once five sockets remain.
 const depth=level===3?(left<=5?left-1:3):level-1
 let best=-Infinity,pick
 for(const m of choices){
   const score=-value(m.next,depth)
   if(score>best){pick=m;best=score}
 }
 return pick
}
