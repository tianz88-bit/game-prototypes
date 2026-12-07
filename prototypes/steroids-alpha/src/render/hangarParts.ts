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
    c.fillStyle='#0d161c';c.fillRect(9,25,110,65);
    metal(10,20,108,63,'#596064','#293840');
    c.fillStyle='#687178';c.fillRect(13,20,102,5);
    c.fillStyle='#212c33';c.fillRect(19,33,90,43);
    for(const x of [24,55,86]){metal(x,36,18,34,'#43565f','#2b3d48');}
    bolts([[16,28],[112,28],[16,78],[112,78]]);
    c.fillStyle='#899e9d';c.fillRect(50,57,27,3);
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

export function hangarStructure(scene:Phaser.Scene,w:number,h:number,x:number,roof:number,floor:number):void{
  if(!parts(scene))return;
  const wallH=Math.max(80,floor-roof),wallW=Math.max(98,wallH*.70);
  const wallTop=Math.max(0,roof-wallH*.43),bottom=Math.min(h,floor+wallH*.10);
  for(let px=wallW/2;px<w+wallW/2;px+=wallW){
    scene.add.image(px,(wallTop+bottom)/2,key,'wall').setDisplaySize(wallW,bottom-wallTop).setTint(0x728794).setDepth(-3.7);
  }
  const braceW=Math.min(143,Math.max(56,w*.095));
  for(const edge of [0,w]){
    const side=edge===0?1:-1,px=edge+side*braceW*.33;
    scene.add.image(px,(floor+roof)*.5,key,'brace').setDisplaySize(braceW,Math.max(190,floor+24))
      .setRotation(side*-.11).setDepth(-2.1).setTint(0x89989f);
    const crateW=Math.min(braceW*.76,89);
    for(let i=0;i<2;i++){
      const crateX=edge+side*(crateW*.7+i*crateW*.65),cy=floor+crateW*(i?.65:.44);
      if(Math.abs(crateX-x)<80)continue;
      scene.add.image(crateX,cy,key,'crate').setDisplaySize(crateW,crateW*.78).setDepth(-2.2).setTint(i?0x778d99:0x9aabb2);
    }
  }
  const grateW=Math.min(w*.23,220);
  for(const at of [Math.max(grateW/2,x-w*.29),Math.min(w-grateW/2,x+w*.38)]){
    scene.add.image(at,floor+(h-floor)*.34,key,'grate').setDisplaySize(grateW,Math.max(12,(h-floor)*.18)).setDepth(-2.5).setTint(0x8c9ba7);
  }
}
