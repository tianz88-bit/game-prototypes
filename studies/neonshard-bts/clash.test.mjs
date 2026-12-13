// Run with node --test clash.test.mjs
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {choose,deal,resolve,margin} from './clash.js'
const card=(id,n,owner=-1)=>({id,s:[n,n,n,n],owner})
test('neutral centre, nine unique cards and 20 points each',()=>{
 const s=deal(),all=[...s.hands[1],...s.hands[-1],s.board[4]]
 assert.equal(s.board[4].owner,0)
 assert.equal(new Set(all.map(c=>c.id)).size,9)
 for(const c of all)assert.equal(c.s.reduce((a,b)=>a+b),20)
})
test('captured Myuse halts propagation and preview leaves the board intact',()=>{
 const board=[null,card(4,6),card(2,3),null,null,null,null,null,null]
 const st={board,turn:1,hands:{1:[card(1,7)],'-1':[]}}
 assert.equal(resolve(st,0,0).flips.length,1)
 assert.equal(board[1].owner,-1)
 board[1].id=6
 assert.equal(resolve(st,0,0).flips.length,2)
})
test('Claudia and Roxxy optimise for their side after the player replies',()=>{
 let seed=71077
 const random=Math.random
 try{
   Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
   for(let i=0;i<50;i++){
     let s={...deal(),turn:-1}
     for(let j=0;j<6;j++)s=choose(s,0).next
     const worstReply=next=>margin(choose(next,1).next.board)
     const best=Math.min(...s.board.map((c,t)=>c?Infinity:worstReply(resolve(s,0,t))))
     for(const level of [2,3])assert.equal(worstReply(choose(s,level).next),best)
   }
 }finally{Math.random=random}
})
test('bonuses are reported on the attacking edge without changing the printed stats',()=>{
 const board=Array(9).fill(null)
 board[4]=card(7,7)
 const claudia=card(2,6,1)
 const next=resolve({board,turn:1,hands:{1:[claudia],'-1':[]}},0,7)
 assert.deepEqual(next.boosts,[3,0,0,0])
 assert.deepEqual(next.effects,[2])
 assert.deepEqual(next.board[7].s,[6,6,6,6])
 assert.equal(next.flips[0].boost,3)
})
