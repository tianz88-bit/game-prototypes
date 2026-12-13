import type Phaser from 'phaser';
type G=Phaser.GameObjects.Graphics;
type Point={x:number;y:number};
const tau=2*Math.PI;

// The leading pulse advances across the confirmed chain; branches never mark additional targets.
export function discharge(g:G,p:Point,q:Point,age:number,index:number,count:number,scale:number){
  const t=(age-index*.32/count)/.68;
  if(t<0||t>=1)return;
  const dx=q.x-p.x,dy=q.y-p.y,len=Math.hypot(dx,dy)||1,nx=-dy/len,ny=dx/len;
  const k=Math.min(1.4,Math.max(.7,scale)),alpha=Math.min(1,(1-t)*1.7);
  const steps=Math.min(16,Math.max(5,Math.ceil(len/15))),pts=[p];
  for(let j=1;j<steps;j++){
    const a=j/steps,off=Math.sin(17.37*j+index*3.1+Math.floor(t*5)*4.3)*Math.min(10*k,len*.105)*Math.sin(a*Math.PI);
    pts.push({x:p.x+dx*a+nx*off,y:p.y+dy*a+ny*off});
  }
  pts.push(q);
  g.lineStyle(10*k,0x7629ec,.26*alpha).strokePoints(pts,false);
  g.lineStyle(4.5*k,0xb373ff,.86*alpha).strokePoints(pts,false);
  g.lineStyle(1.7*k,0xfffaff,alpha).strokePoints(pts,false);
  for(let j=2;j<steps;j+=4){
    const a=pts[j],s=(j%8===2?1:-1)*k;
    g.lineStyle(1.4*k,0xe1bfff,alpha*.82).strokePoints([a,{x:a.x+nx*7*s,y:a.y+ny*7*s},{x:a.x+nx*9*s-ny*6,y:a.y+ny*9*s+nx*6},{x:a.x+nx*16*s-ny*8,y:a.y+ny*16*s+nx*8}],false);
  }
  const r=(7+15*t)*k;
  g.fillStyle(0xa74cff,alpha*.31).fillCircle(q.x,q.y,r);
  g.fillStyle(0xffffff,alpha).fillCircle(q.x,q.y,5*k*(1-t));
  for(let i=0;i<6;i++){
    const a=i*tau/6+index,ex=Math.cos(a)*r,ey=Math.sin(a)*r;
    g.lineStyle(1.8*k,i%2?0xe3baff:0xffffff,alpha).lineBetween(q.x+ex*.56,q.y+ey*.56,q.x+ex*1.3,q.y+ey*1.3);
  }
}

export function gravity(g:G,x:number,y:number,reach:number,now:number,remaining:number){
  const a=Math.min(1,remaining/340),r=Math.max(1,reach);
  for(let j=0;j<12;j++){
    const phase=(now/1280+j*.382)%1,theta=j*2.4+now*.0013;
    const pts=[];
    for(let i=0;i<=8;i++){
      const f=phase*(.77+i*.028),d=r*(1-.92*f),b=theta+f*1.68;
      pts.push({x:x+d*Math.cos(b),y:y+d*Math.sin(b)});
    }
    const h=pts[8],v=a*Math.sin(phase*Math.PI);
    g.lineStyle(5,0x19db90,.24*v).strokePoints(pts,false);
    g.lineStyle(1.8,0x6bffc3,.84*v).strokePoints(pts,false);
    g.fillStyle(0xccfff2,v).fillRect(h.x-1.5,h.y-1.5,3,3);
    const b=theta+phase*1.68,dx=Math.cos(b),dy=Math.sin(b);
    g.fillStyle(0x53ffb3,v*.82).fillTriangle(h.x-4*dx,h.y-4*dy,h.x+2*dx-3*dy,h.y+2*dy+3*dx,h.x+2*dx+3*dy,h.y+2*dy-3*dx);
    const angle=j*tau/12+now*.00025;
    g.lineStyle(1.5,0x58e897,.33*a).beginPath().arc(x,y,r,angle,angle+.29).strokePath();
  }
}

export function repair(g:G,x:number,y:number,target:Point,k:number,time:number,working:boolean){
  const r=Math.max(3.4,5*k),u=(time%740)/740;
  if(working){
    const px=x+(target.x-x)*u,py=y+(target.y-y)*u;
    g.lineStyle(3,0x308dff,.34).lineBetween(x,y,target.x,target.y);
    g.lineStyle(1,0xb4faff,.75).lineBetween(x,y,target.x,target.y);
    g.fillStyle(0x96faff,.9).fillRect(px-2,py-2,4,4);
  }
  g.fillStyle(0x0b2848).fillCircle(x,y,r+1);
  g.lineStyle(1.4,0x50baff).strokeCircle(x,y,r);
  g.fillStyle(0xe0ffff).fillRect(x-r*.68,y-1,r*1.36,2).fillRect(x-1,y-r*.68,2,r*1.36);
}

export function spreadBolt(g:G,head:Point,tail:Point,own:boolean,k:number){
  const dx=head.x-tail.x,dy=head.y-tail.y,d=Math.hypot(dx,dy)||1;
  const scale=Math.max(.7,Math.min(1.45,k)),ux=dx/d*scale,uy=dy/d*scale;
  const x=head.x,y=head.y;
  for(const [w,l,c,alpha] of [[4,18,own?0xff8c20:0xf52952,.38],[2.6,13,own?0xffaf47:0xff5252,1],[1.3,8,0xfffbea,1]]){
    g.fillStyle(c,alpha).fillTriangle(x-uy*w,y+ux*w,x+uy*w,y-ux*w,x-ux*l,y-uy*l).fillCircle(x,y,w*scale);
  }
}
