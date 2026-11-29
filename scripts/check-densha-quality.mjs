import assert from 'node:assert/strict';import {build} from 'esbuild';
const b=await build({stdin:{contents:"export {LEVELS,LEVEL_SOURCES,ALL_SOURCES} from './prototypes/densha-domino/src/game/levels';export {PACK} from './prototypes/densha-domino/src/game/pack';export {PUZZLE_CONTRACTS} from './prototypes/densha-domino/src/game/puzzle-contracts';export {solve} from './prototypes/densha-domino/src/game/solver';export * from './prototypes/densha-domino/src/game/rules';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false,tsconfig:'tsconfig.json'});
const R=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
assert.equal(R.PUZZLE_CONTRACTS.length,R.LEVELS.length);const sources=R.ALL_SOURCES;
const slack=JSON.parse((await import('node:fs')).readFileSync('prototypes/densha-domino/tune.json','utf8')).rules.limitSlack;
for(const [i,l]of R.LEVELS.entries()){
 const contract=sources[i].quality??R.PUZZLE_CONTRACTS.find(c=>c.name===l.name);assert.ok(contract,l.name+' has no quality contract');
 const sol=R.solve(l);assert.ok(!sol.truncated,l.name+' needs an exact par');assert.equal(sol.par,contract.par,l.name+' has a new shortcut or lost setup');
 let state=R.initialState(l),max=0,final=0,chains=0;for(const move of contract.plan){assert.ok(R.canRun(l,state,move.train,move.dir),l.name+' proof contains an illegal move');const r=R.applyTap(l,state,move);state=r.state;max=Math.max(max,r.exited);final=r.exited;if(r.exited>=2)chains++;}
 assert.ok(R.isCleared(state),l.name+' proof fails');assert.equal(contract.plan.length,sol.par,l.name+' climax plan is not optimal');assert.ok(max>=contract.minChain,l.name+' lost its chain');assert.ok(final>=contract.minFinal,l.name+' lost its finale');
 // Kyoto Crossing (level 7) onward (owner rule, 20 November 2026): at least two chains, and more trains than the move limit,
 // so clearing trains one at a time always runs out of moves.
 if(i>=R.LEVELS.findIndex(x=>x.name==='Kyoto Crossing')){assert.ok(chains>=2,l.name+' needs at least two chains');assert.ok(l.trains.length>sol.par+slack,l.name+' can be cleared one train at a time');}
 console.log('ok L'+(i+1)+' par '+sol.par+' optimal chain '+max+' final '+final+' chains '+chains);
}
const fifth=R.LEVELS.find(x=>x.name==='Kyoto Crossing'),pink=fifth.trains.find(t=>t.letter==='E');assert.equal(pink.headDir,1);assert.equal(R.canRun(fifth,R.initialState(fifth),pink.id,1),false);const kyoto=R.PUZZLE_CONTRACTS.find(c=>c.name==='Kyoto Crossing');assert.equal(kyoto.par,4);assert.equal(kyoto.minChain,6);
const back=R.LEVELS.find(x=>x.name==='Back It Up'),backPlan=R.PUZZLE_CONTRACTS.find(c=>c.name==='Back It Up').plan[0];assert.notEqual(backPlan.dir,back.trains[backPlan.train].headDir,'Back It Up must open with a reverse');
console.log('PASS: all '+R.LEVELS.length+' exact pars, optimal-chain plans and finale targets; Kyoto Crossing onward have two chains and beat one-at-a-time play; Kyoto pink E prefers right, initially blocked, six-train finale in four moves; Back It Up opens with a reverse.');
