import assert from 'node:assert/strict';
import {build} from 'esbuild';
const r=await build({stdin:{contents:"export * from './prototypes/steroids-alpha/src/render/landingLayout';export {flightHeader,levelStrip,flightControls} from './prototypes/steroids-alpha/src/render/hudLayout'; export {turnCoverScreen} from './prototypes/steroids-alpha/src/render/viewportLayout';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false});
const{landingLayout,menuDialog,flightHeader,levelStrip,flightControls,turnCoverScreen}=await import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].text).toString('base64'));
const overlap=(a,b)=>a&&b&&Math.abs(a.x-b.x)<(a.w+b.w)/2&&Math.abs(a.y-b.y)<(a.h+b.h)/2;
for(const[w,h]of[[2560,1440],[1920,1080],[1280,720],[1000,560],[960,540],[960,320],[844,390],[568,320],[480,600],[320,600],[320,240],[514,882],[600,840],[673,881],[782,700]])for(const touch of[false,true]){
 const l=landingLayout(w,h,touch),rects=[l.name,l.warp,l.tutorial,l.hangar,...l.utilities].filter(Boolean);
 for(const r of [...rects,menuDialog(w,h)])assert(r.x-r.w/2>=0&&r.x+r.w/2<=w&&r.y-r.h/2>=0&&r.y+r.h/2<=h,`all actions fit ${w}x${h}`);
 for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++)assert(!overlap(rects[i],rects[j]),`independent actions never overlap ${w}x${h}`);
 assert(l.hero.h<=220&&l.hero.h<=h*.33,'fighter preview respects the logical-pixel scale standard');
 assert.equal(l.utilities.length,3);assert(!('evolution' in l),'no evolution equip slot on the landing menu');assert(l.tutorial.h>=44&&l.hangar.h>=44&&l.warp.h>=44);assert(l.utilities.every(b=>b.h>=44));
 if(h<300)assert.equal(l.name,null,'short screens retain name editing in Account');
 if(w<520&&h>=480)assert(l.stack&&l.hero.y<l.warp.y,'tall view preserves ship above primary action');
 assert.equal(l.desktop,!touch&&w>=1000&&h>=560);
 if(l.desktop){assert(l.logo.w>=360&&l.warp.h>=70);assert(l.hero.y+l.hero.h/2<l.shipY,'rotating ship clears caption');assert(l.hero.w<800,'desktop content stays bounded');}
 const header=flightHeader(w,touch),nav=[header.warp,header.shop,header.board];
 for(const a of nav){assert(a.x-a.w/2>=0&&a.x+a.w/2<=w);for(const b of nav)if(a!==b)assert(!overlap(a,b),'header buttons stay separate');}
}
for(const [w,h] of [[1920,1080],[2560,1080],[2560,1440],[3440,1440]]) {
 const l=landingLayout(w,h,false);
 assert(l.warp.w>=500&&l.name.h>=56&&l.utilities[0].h>=60,'large PC controls scale together');
 assert(l.logo.x+l.logo.w/2<l.warp.x-l.warp.w/2,'logo clears console');
 assert(l.hero.h<=220,'larger controls preserve native ship scale');
}
// Foldables can move between these sizes without switching to another game scene.
for(const [rawW,rawH,turned] of [[344,848,true],[412,915,true],[500,880,false],[514,882,false],[600,840,false],[673,881,false],[740,670,false]]){
 assert.equal(turnCoverScreen(rawW,rawH,true),turned);
 assert.equal(turnCoverScreen(rawW,rawH,false),false);
 const [w,h]=turned?[rawH,rawW]:[rawW,rawH];
 for(const [m,dr,fr] of [[22,34,34],[34,46,46]]){
  const controls=Object.values(flightControls(w,h,m,dr,fr)),strip=levelStrip(w,h,true,controls);
  const last=strip.x+strip.width;
  assert(strip.cardWidth>=44&&strip.cardHeight>=44,'cards have room to tap');
  assert(strip.x>=12&&last<=w-12&&strip.y>=0&&strip.y+strip.cardHeight<=h-12,'row stays on screen');
  // Owner, 19 December 2026: just above the tallest right-hand control.
  const right=controls.filter(c=>c.x>w/2),padTop=Math.min(...right.map(c=>c.y-c.hh));
  assert(strip.y+strip.cardHeight<=padTop||strip.x+strip.width<=Math.min(...right.map(c=>c.x-c.hw)),'cards sit above (or beside) the right-hand controls');
  if(strip.y+strip.cardHeight<=padTop)assert(padTop-(strip.y+strip.cardHeight)<=12,'cards sit just above the tallest control');
  assert(strip.x+strip.width/2>w/2,'cards sit on the right-hand side');
  for(const b of controls){
   assert(b.x-b.hw>=0&&b.x+b.hw<=w&&b.y-b.hh>=0&&b.y+b.hh<=h);
   assert(b.x-b.hw>=last||b.x+b.hw<=strip.x||b.y+b.hh<=strip.y||b.y-b.hh>=strip.y+strip.cardHeight,'combat controls clear all cards');
  }
 }
 if(!turned&&h>w*1.08)assert(landingLayout(w,h,true).stack);
}
// Desktop: one centred row, its middle at 75% of the height (owner, 19 December 2026).
for(const [w,h] of [[1440,810],[1280,720],[848,344]]){const s=levelStrip(w,h,false);assert(Math.abs(s.x+s.width/2-w/2)<1);assert(Math.abs(s.y+s.cardHeight/2-h*.75)<1,'desktop row centred at 75% height');assert(s.y+s.cardHeight<=h-30);assert(s.cardWidth>=100);}
console.log('Landing/HUD layout: desktop, cover and unfolded displays, touch targets and card spacing pass.');
