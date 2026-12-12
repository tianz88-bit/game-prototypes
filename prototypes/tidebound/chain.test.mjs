// Run with Node 24 from this folder using node --test chain.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import {completedLine} from './src/chain.ts'

test('each cell can complete every legal line',()=>{
  for(const line of [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]]){
    for(const last of line)assert.deepEqual(completedLine(line,last),line)
  }
})
test('a crossing awards one line',()=>{
  assert.deepEqual(completedLine([1,3,5,7,4],4),[3,4,5])
})
test('no wrap and no retriggering a previous line',()=>{
  assert.deepEqual(completedLine([2,3,4],4),[])
  assert.deepEqual(completedLine([0,1,2,6],6),[])
})
