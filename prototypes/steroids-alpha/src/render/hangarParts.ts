import type Phaser from 'phaser';

const key='menu-hangar-parts';
type Part='wall'|'brace'|'crate'|'grate';

/** Compact painted metal pieces used by the hangar composition on both renderers. */
function parts(scene:Phaser.Scene):boolean{
  if(scene.textures.exists(key))return true;
  const texture=scene.textures.createCanvas(key,512,96);
  if(!texture)return false;
  const c=texture.getContext();
  function paint(id:Part,index:number,draw:()=>void):void{
    texture!.add(id,0,index*128,0,128,96);
    c.save();
    c.translate(index*128,0);
    c.beginPath();c.rect(0,0,128,96);c.clip();
    draw();
    c.restore();
  }
  function metal(x:number,y:number,w:number,h:number,top:string,bottom:string):void{
    const gradient=c.createLinearGradient(0,y,0,y+h);
    gradient.addColorStop(0,top);gradient.addColorStop(1,bottom);
    c.fillStyle=gradient;c.fillRect(x,y,w,h);
  }
  function bolts(points:number[][]):void{
    for(const [x,y] of points){
      c.fillStyle='#0d151d';c.fillRect(x-2,y-2,4,4);
      c.fillStyle='#71828b';c.fillRect(x-1,y-1,2,2);
    }
  }
  paint('wall',0,()=>{
    metal(0,0,128,96,'#394650','#1e2a34');
    c.fillStyle='#101820';c.fillRect(0,0,128,7);c.fillRect(0,91,128,5);c.fillRect(123,0,5,96);
    c.fillStyle='#53646e';c.fillRect(2,7,120,1);c.fillRect(2,90,120,1);c.fillRect(122,7,1,83);
    metal(12,20,96,55,'#2f3e48','#222f38');
    c.strokeStyle='#182530';c.strokeRect(12,20,96,55);
    bolts([[18,26],[102,26],[18,69],[102,69]]);
    c.fillStyle='#0f1d25';c.fillRect(34,34,54,23);
    for(let y=36;y<55;y+=5){c.fillStyle='#425661';c.fillRect(37,y,48,2);}
  });
  paint('brace',1,()=>{
    metal(9,0,110,96,'#4c5d66','#25333f');
    c.fillStyle='#121c24';c.fillRect(9,0,13,96);c.fillRect(103,0,16,96);
    metal(30,0,65,96,'#536571','#2d3e47');
    c.fillStyle='#1b2730';c.fillRect(56,0,12,96);
    c.fillStyle='#6b8189';c.fillRect(30,0,3,96);c.fillRect(91,0,2,96);
    for(const y of [14,76]){c.fillStyle='#17242d';c.fillRect(35,y-5,52,10);bolts([[41,y],[80,y]]);}
  });
  paint('crate',2,()=>{
    c.fillStyle='#0d161c';c.fillRect(10,16,110,67);
    metal(9,14,109,63,'#59666b','#36454d');
    c.fillStyle='#78888c';c.fillRect(12,15,103,3);c.fillRect(10,18,3,54);
    c.fillStyle='#203039';c.fillRect(18,22,91,46);
    for(const x of [23,53,83])metal(x,25,20,40,'#50626b','#3d4f57');
    bolts([[17,22],[110,22],[17,68],[110,68]]);
    c.fillStyle='#a4aaa1';c.fillRect(51,39,25,3);
  });
  paint('grate',3,()=>{
    metal(0,0,128,96,'#4b5a61','#37444c');
    c.fillStyle='#233039';c.fillRect(4,4,120,88);
    for(let i=0;i<11;i++){
      c.fillStyle='#101b23';c.fillRect(9,8+i*7,110,4);
      c.fillStyle='#62737a';c.fillRect(9,12+i*7,110,1);
    }
    bolts([[7,7],[121,7],[7,89],[121,89]]);
  });
  texture.refresh();
  return true;
}

export function hangarStructure(scene:Phaser.Scene,w:number,h:number,x:number,y:number,padW:number,padH:number): ((time:number)=>void)|undefined {
  if(!parts(scene))return undefined;
  const gutter=Math.max(25,Math.min(56,w*.059));
  const rail=scene.add.graphics().setDepth(-3.75);
  rail.fillStyle(0x121f28,1).fillRect(0,0,gutter,h).fillRect(w-gutter,0,gutter,h);
  rail.fillStyle(0x16232d,1).fillRect(0,0,w,gutter*.52).fillRect(0,h-gutter*.52,w,gutter*.52);
  const laneX=Math.min(w-gutter-10,Math.max(x+padW/2+23,w*.55));
  rail.fillStyle(0x1b2930,.78).fillRect(laneX-8,0,16,h);
  rail.lineStyle(1,0x82929a,.44).lineBetween(laneX-8,0,laneX-8,h).lineBetween(laneX+8,0,laneX+8,h);
  for(let py=gutter;py<h;py+=25){
    rail.fillStyle(0x778d98,.40).fillRect(laneX-1,py,2,10);
  }

  const wallW=gutter*.88,wallH=Math.max(62,gutter*2);
  for(const edge of [0,w]){
    const side=edge===0?1:-1;
    for(let py=wallH/2;py<h;py+=wallH){
      scene.add.image(edge+side*wallW/2,py,key,'wall').setDisplaySize(wallW,wallH-2).setDepth(-3.6).setTint(0x879aa4);
    }
    const crateW=Math.min(68,gutter*1.45);
    for(let i=0;i<2;i++){
      const px=edge+side*(gutter+crateW*.55+i*crateW*.47),py=h*.79-i*crateW*.77;
      if(Math.abs(px-x)<padW/2+crateW*.4&&Math.abs(py-y)<padH/2+crateW*.35)continue;
      scene.add.image(px,py,key,'crate').setDisplaySize(crateW,crateW*.77).setDepth(-3).setTint(i?0x8ea5ad:0xb1c1c2);
    }
  }
  const exhaust: {x:number; band:number; sprite:Phaser.GameObjects.Image}[]=[];
  for(const at of [x-padW/2-gutter*.59,x+padW/2+gutter*.59]){
    if(at<gutter||at>w-gutter)continue;
    const grateWidth=gutter*.58,grateHeight=padH*.81;
    scene.add.image(at,y,key,'grate').setDisplaySize(grateWidth,grateHeight).setDepth(-3.25).setTint(0x85969e);
    // Offset narrow strips of the grate a fraction of a pixel to refract its actual slats.
    for(let band=0;band<6;band++){
      const sprite=scene.add.image(at,y,key,'grate').setDisplaySize(grateWidth,grateHeight)
        .setCrop(0,band*16,128,16).setDepth(-3.24).setTint(0x85969e).setAlpha(0);
      exhaust.push({x:at,band,sprite});
    }
  }
  const braceY=Math.max(gutter*.42,y-padH/2-gutter*.48);
  scene.add.image(x,braceY,key,'brace').setDisplaySize(gutter*.38,padW*.64).setAngle(90).setDepth(-3.15).setTint(0x899ba4);

  const trolley=scene.add.image(laneX,y,key,'crate').setDisplaySize(20,15).setDepth(-3.12).setTint(0x91a8ae);
  const service=scene.add.graphics().setDepth(-3.10);
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const update=(time:number)=>{
    const t=reduced?0:time/1000;
    for(const {x,band,sprite} of exhaust){
      const heat=Math.sin(t*3.4-band*.96);
      sprite.setX(x+(reduced?0:heat*1.45)).setAlpha(reduced?0:.22+heat*.13);
    }
    const serviceY=y+Math.sin(t*.19)*Math.min(80,h*.135);
    trolley.setY(serviceY);
    service.clear();
    service.fillStyle(0x8cc9d8,.12+.09*Math.sin(t*1.4)).fillEllipse(laneX,serviceY,30,22);
    service.fillStyle(0xc7f1f4,.64+.2*Math.sin(t*1.4)).fillRect(laneX-5,serviceY-4,10,2);
  };
  update(0);
  return update;
}
