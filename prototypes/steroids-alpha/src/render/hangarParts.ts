import type Phaser from 'phaser';

const key='menu-hangar-parts';
type Part='wall'|'brace'|'crate'|'grate'|'freight'|'coolant';

/** Compact painted metal pieces used by the hangar composition on both renderers. */
function parts(scene:Phaser.Scene):boolean{
  if(scene.textures.exists(key))return true;
  const texture=scene.textures.createCanvas(key,768,96);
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
  for(const [id,index,rib,face] of [
    ['freight',4,'#cb8b44','#7c5f46'],['coolant',5,'#78b0bc','#35505d']
  ] as const){
    paint(id,index,()=>{
      c.fillStyle='#0c141d';c.fillRect(8,12,112,72);
      metal(10,14,108,66,face,'#26313b');
      metal(12,14,104,53,face,'#303b47');
      for(const x of [25,94]){
        c.fillStyle='#17222b';c.fillRect(x-2,15,12,62);
        metal(x,15,8,53,rib,face);
        c.fillStyle=rib;c.fillRect(x,14,8,4);
      }
      c.fillStyle='#151e27';c.fillRect(43,26,40,25);
      for(let i=0;i<3;i++){c.fillStyle=face;c.fillRect(47,29+i*7,32,4);}
      c.fillStyle='#dfd9bc';c.fillRect(64,55,19,6);
      c.fillStyle='#192632';c.fillRect(10,67,108,4);
      bolts([[16,21],[110,21],[16,61],[110,61]]);
    });
  }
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
    // Pallet bays are staggered so the stacks break up the long walls.
    // Alpha over the shadow works in Canvas too, where sprite tints are ignored.
    const wide=w>=1000&&h>=560;
    const crateW=wide?Math.min(112,h*.113):Math.min(60,gutter*1.35);
    const columns=wide?Math.max(2,Math.min(5,Math.floor((w*.19-gutter)/(.88*crateW)))):1;
    const shadow=scene.add.graphics().setDepth(-3.45);
    const bays=wide?[.23,.70,.89]:[.81];
    for(const [bay,py] of bays.entries()){
      for(let row=0;row<(wide?2:1);row++){
        const count=columns-((bay+row+(side<0?1:0))%2 && columns>1?1:0);
        for(let i=0;i<count;i++){
          const inset=gutter+crateW*(.45+i*.89+(row ? .11 : 0));
          const cx=edge+side*inset,cy=h*py+row*crateW*.60;
          if(Math.abs(cx-x)<padW*.6+crateW*1.5&&Math.abs(cy-y)<padH*.75+crateW)continue;
          const layers=1+(i+row*2+bay+(side<0?1:0))%3;
          const light=Math.min(1,.17+.83*(inset-gutter)/(columns*crateW*.8));
          shadow.fillStyle(0x080f16,.82).fillRoundedRect(cx-crateW*.45,cy-crateW*.28,crateW*.92,crateW*.64,4);
          for(let level=0;level<layers;level++){
            const px=cx+side*level*crateW*.022,oy=cy-level*crateW*.105;
            const style=(bay*2+i+row+level+(side<0?1:0))%5;
            const frame=style===0?'freight':style===2?'coolant':'crate';
            scene.add.image(px,oy,key,frame).setDisplaySize(crateW,crateW*.76)
              .setDepth(-3.4+bay*.09+row*.04+level*.01)
              .setAlpha(light*(level===layers-1?1:.54));
          }
        }
      }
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
