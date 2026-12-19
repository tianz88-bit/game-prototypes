import {build} from 'esbuild';
import assert from 'node:assert/strict';
import path from 'node:path';
const {outputFiles}=await build({stdin:{contents:"export * from './sim/ship';export * from './sim/chassis';export {TUNE} from './sim/tune';",resolveDir:path.resolve(import.meta.dirname,'../../prototypes/steroids-alpha')},bundle:true,platform:'node',format:'esm',write:false});
const {TUNE:t,newShip,stepShip,primaryDamageScale,chassisStats,CHASSIS}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const hz=t.net.tickHz;
for(const tier of [0,1,2,3,4]){
 const rows=[3,0,1,5,8].filter(i=>CHASSIS[i]).map(chassis=>{
 const s=Object.assign(newShip(1000,1000,0,0),{chassis,damageTier:tier,hp:50,hullMax:50});
 const input={seq:0,turn:0,aim:0,thrust:0,fire:true,dash:false,mine:false,missile:false,warp:false};
 const hit=t.weapon.damage*primaryDamageScale(s,t);
 let burst=0;
 for(let i=0;i<60*hz;i++){stepShip(s,input,1/hz,t);if(i===2*hz-1)burst=s.shots*hit/2;}
 return {ship:CHASSIS[chassis],hit,peak:hit*hz/chassisStats(chassis,t).fireIntervalSteps,burst,sustained:s.shots*hit/60};
 });
 console.log(tier,rows.map(r=>r.ship+' '+[r.peak,r.burst,r.sustained].map(n=>n.toFixed(1)).join('/')).join('  '));
 if(process.argv.includes('--check'))for(const k of ['peak','burst','sustained'])assert(rows.every(r=>r===rows[3]||r[k]<rows[3][k]),k+' tier '+tier);
}
