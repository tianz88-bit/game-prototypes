import { drawImpactSpark, drawDeathCore, drawOrdnanceCue } from './combatEffects';
import { PALETTES } from './palette';
import type Phaser from 'phaser';
import type { OrdnanceView } from '../../sim/protocol';

export function tint(c: number, light: number): number {
  const ch = (v: number) => Math.min(255, Math.max(0, Math.round(v * light)));
  return (ch(c >> 16) << 16) | (ch((c >> 8) & 255) << 8) | ch(c & 255);
}

/** Shared, low-cost pickup silhouettes: amber facets for value, a medical cross for healing. */
export function drawPickup(g: Phaser.GameObjects.Graphics, at: {x: number; y: number; scale: number},
  radius: number, mineral: boolean, id: number, now: number): void {
  const r = radius, x = at.x, y = at.y + Math.sin(now / 460 + id) * 2 * at.scale;
  const pulse = .65 + .35 * Math.sin(now / 310 + id);
  const colour = mineral ? 0xffbe4b : 0x75ffa8;
  g.fillStyle(colour, .08 + .04 * pulse);
  g.fillCircle(x, y, r * 1.6);
  g.fillStyle(0x172537, .75);
  if (mineral) {
    const kind=id%3;
    if(kind===1){
      // A three-pronged cluster; its extent still follows the pickup's value.
      for(let i=0;i<3;i++){const dx=(i-1)*r*.4,dy=i===1?-r*.25:r*.15,h=i===1?r:r*.7;
        const shard=[{x:x+dx,y:y+dy-h},{x:x+dx+r*.28,y:y+dy},{x:x+dx,y:y+dy+h*.65},{x:x+dx-r*.22,y:y+dy}];
        g.fillStyle(i===1?0xffd76c:0xeaa23d,1);g.fillPoints(shard,true);
        g.fillStyle(0xffefba,1);g.fillTriangle(x+dx,y+dy-h,x+dx+r*.28,y+dy,x+dx,y+dy+h*.65);
        g.lineStyle(Math.max(.7,at.scale),0x744527,1);g.strokePoints(shard,true);}
    }else if(kind===2){
      const pts=Array.from({length:6},(_,i)=>({x:x+Math.cos(i*Math.PI/3)*r*.9,y:y+Math.sin(i*Math.PI/3)*r*.75}));
      g.fillStyle(0xd78b35,1);g.fillPoints(pts,true);g.lineStyle(Math.max(1,at.scale*1.5),0xffe297,1);g.strokePoints(pts,true);
      for(let i=0;i<3;i++){const a=i*Math.PI*2/3;g.fillStyle(i===0?0xffedb0:0xffbf52,1);g.fillTriangle(x,y,x+Math.cos(a)*r*.85,y+Math.sin(a)*r*.7,x+Math.cos(a+Math.PI/3)*r*.85,y+Math.sin(a+Math.PI/3)*r*.7);}
    }else{
    const pts = [{x, y:y-r}, {x:x+r*.65,y:y-r*.18}, {x:x+r*.44,y:y+r*.65}, {x:x-r*.42,y:y+r}, {x:x-r*.67,y:y-r*.12}];
    g.fillPoints(pts, true);
    g.fillStyle(0xf08b31, 1); g.fillPoints(pts, true);
    g.fillStyle(0xffd66c, 1);g.fillTriangle(x,y-r,x-r*.67,y-r*.12,x-r*.08,y+r*.5);
    g.fillStyle(0xfff0b3, 1);g.fillTriangle(x,y-r,x+r*.65,y-r*.18,x+r*.05,y+r*.25);
    g.lineStyle(Math.max(1,at.scale*1.5),0x5c351f,1);g.strokePoints(pts,true);
    g.lineStyle(Math.max(.8,at.scale),0xffefb3,.9);g.lineBetween(x-r*.08,y+r*.5,x-r*.42,y+r);
    }
  } else {
    g.fillRoundedRect(x-r*1.15,y-r*1.15,r*2.3,r*2.3,r*.35);
    g.lineStyle(Math.max(1,at.scale*1.8),colour,.85);g.strokeRoundedRect(x-r*1.15,y-r*1.15,r*2.3,r*2.3,r*.35);
    g.fillStyle(0x29b779,1);g.fillRect(x-r*.3,y-r*.7,r*.6,r*1.6);g.fillRect(x-r*.8,y-r*.2,r*1.6,r*.6);
    g.fillStyle(0xc0ffd1,1);g.fillRect(x-r*.25,y-r*.8,r*.5,r*1.4);g.fillRect(x-r*.7,y-r*.3,r*1.4,r*.5);
  }
  const a = now / 1000 + id, sx=x+Math.cos(a)*r*1.35, sy=y+Math.sin(a)*r;
  g.lineStyle(Math.max(.8,at.scale),0xfff6d8,.5+.4*pulse);
  g.lineBetween(sx-r*.18,sy,sx+r*.18,sy);g.lineBetween(sx,sy-r*.25,sx,sy+r*.25);
}

/** Projected streaks. CIWS is narrow, ship bolts have a tapered core, and towers fire broad lances. */
export function drawBullet(g:Phaser.GameObjects.Graphics,head:{x:number;y:number;scale:number},tail:{x:number;y:number},own:boolean,small:boolean,look:number,tower=false,tint?:number):void {
  const dx=head.x-tail.x,dy=head.y-tail.y,n=Math.max(.001,Math.hypot(dx,dy)),sx=-dy/n,sy=dx/n;
  const colour=tint??(own?0x79e2ff:0xffad79),k=head.scale,w=Math.max(1,(small?1.6:3)*k);
  g.lineStyle(w+2*k,colour,.16);g.lineBetween(head.x,head.y,tail.x,tail.y);
  if(tower){
    const rearX=head.x-dx*1.65,rearY=head.y-dy*1.65,frontX=head.x+dx*.27,frontY=head.y+dy*.27;
    g.fillStyle(0xff832e,.86).fillTriangle(rearX,rearY,head.x-sx*7*k,head.y-sy*7*k,frontX,frontY);
    g.fillTriangle(rearX,rearY,head.x+sx*7*k,head.y+sy*7*k,frontX,frontY);
    g.lineStyle(Math.max(1.5,4.6*k),0xffe6aa,1).lineBetween(rearX+dx*.33,rearY+dy*.33,frontX,frontY);
  }
  else if(small){
    // Turret tracers (owner, 19 December 2026: turrets need to read as a threat): a hot coloured body,
    // a white core and a bright head.
    g.lineStyle(Math.max(1.4,2.4*k),colour,.9).lineBetween(head.x,head.y,tail.x,tail.y);
    g.lineStyle(Math.max(1,1.3*k),0xf5fdff,1).lineBetween(head.x,head.y,head.x-dx*.5,head.y-dy*.5);
    g.fillStyle(0xffffff,1).fillCircle(head.x,head.y,Math.max(1.2,1.7*k));
  }
  else if(look===1){
    g.lineStyle(Math.max(1,k),colour,1);
    for(const side of [-1,1])g.lineBetween(head.x+sx*side*2*k,head.y+sy*side*2*k,tail.x+sx*side*2*k,tail.y+sy*side*2*k);
    g.lineStyle(w,0xfff1cf,1);g.lineBetween(head.x,head.y,head.x-dx*.25,head.y-dy*.25);
  }else{
    g.fillStyle(colour,1);g.fillTriangle(head.x+dx/n*3*k,head.y+dy/n*3*k,tail.x+sx*2.4*k,tail.y+sy*2.4*k,tail.x-sx*2.4*k,tail.y-sy*2.4*k);
    g.lineStyle(Math.max(1,k),0xeafff8,1);g.lineBetween(head.x,head.y,tail.x+dx*.45,tail.y+dy*.45);
  }
}

/** A palette-matched weapon drone floats without a ground light or shadow; its gun axis and muzzle stay at the original mount. */
/**
 * A fighter's turret drone. sinceFire: ms since its last shot (owner, 19 December 2026: the drones
 * were not visually stimulating): each shot kicks the barrel back, flares a muzzle burst with a glow
 * and brightens the drone's eye, all fading within about 160 ms.
 */
export function drawDrone(g:Phaser.GameObjects.Graphics,x:number,y:number,k:number,a:number,now:number,seed:number,light:number,firing:boolean,palette=0,sinceFire=firing?0:Infinity):void {
  const colours=PALETTES[palette]??PALETTES[0],primary=parseInt(colours.primary.slice(1),16),accent=parseInt(colours.accent.slice(1),16),glow=parseInt(colours.glow.slice(1),16);
  const heat=Math.max(0,1-sinceFire/160),kick=Math.max(0,1-sinceFire/120)*2.5*k;
  const r=5.5*k,c=Math.cos(a),s=Math.sin(a),bob=Math.sin(now/210+seed)*k;
  const p=(u:number,v:number)=>({x:x+(c*u-s*v)*k,y:y+(s*u+c*v)*k});
  const aft=p(-8,0);g.fillStyle(glow,.65);g.fillEllipse(aft.x,aft.y+2*k,5*k,9*k+bob);
  const hull=[p(6,0),p(2,-5),p(-5,-4),p(-8,0),p(-5,4),p(2,5)];
  g.fillStyle(tint(primary,light),1);g.fillPoints(hull,true);g.lineStyle(Math.max(1,k*1.5),0x253c50,1);g.strokePoints(hull,true);
  for(const side of [-1,1]){const q=p(-2,side*(7+bob/Math.max(.01,k)));g.fillStyle(tint(accent,light),1);g.fillEllipse(q.x,q.y,8*k,4*k);g.fillStyle(glow,.9);g.fillCircle(q.x,q.y,1.3*k);}
  const bx=x-c*kick,by=y-s*kick,tipX=bx+c*r*2,tipY=by+s*r*2;
  g.lineStyle(Math.max(3,5*k),0x1a2638,1);g.lineBetween(bx,by,tipX,tipY);
  g.lineStyle(Math.max(1,2*k),tint(0xdce8e1,light),1);g.lineBetween(bx,by,tipX,tipY);
  if(heat>0){g.lineStyle(Math.max(1,2*k),0xffc36b,heat);g.lineBetween(tipX-c*r*.8,tipY-s*r*.8,tipX,tipY);}
  g.fillStyle(0x235c75,1);g.fillCircle(x,y,3*k);
  if(heat>0){g.fillStyle(glow,.35*heat);g.fillCircle(x+c*k,y+s*k,(2.6+3*heat)*k);}
  g.fillStyle(heat>.5?0xf8ffd9:glow,.95);g.fillCircle(x+c*k,y+s*k,(1.6+.8*heat)*k);
  if(heat>0){
    // Muzzle burst: a soft glow, a four-point star turned a little each shot, and a hot core.
    const mx=tipX+c*2*k,my=tipY+s*2*k,size=(7+7*heat)*k,spin=a+seed*.7;
    g.fillStyle(0xffb45a,.4*heat);g.fillCircle(mx,my,size*.9);
    g.fillStyle(0xfff4c8,heat);
    for(const arm of [0,1,2,3]){
      const t=spin+arm*Math.PI/2,len=size*(arm%2?0.75:1.35),w=size*.22;
      const ox=Math.cos(t),oy=Math.sin(t);
      g.fillTriangle(mx+ox*len,my+oy*len,mx-oy*w,my+ox*w,mx+oy*w,my-ox*w);
    }
    g.fillStyle(0xffffff,heat);g.fillCircle(mx,my,size*.28);
  }
}

export function drawHitSpark(g:Phaser.GameObjects.Graphics,at:{x:number;y:number;scale:number},t:number,angle:number,seed:number):void { drawImpactSpark(g,at,t,angle,seed); }

function drawOrdnanceFallback(g: Phaser.GameObjects.Graphics, o: OrdnanceView,
  at: {x: number; y: number; scale: number}, own: boolean, now: number, triggerRadius: number): void {
  const {x,y}=at,k=at.scale,signal=own?0x75e7ff:0xff8664;
  const c=Math.cos(o.heading),s=Math.sin(o.heading);
  const p=(u:number,v:number)=>({x:x+(c*u-s*v)*k,y:y+(s*u+c*v)*k});
  if(o.kind!==1){
    const shape=[p(14,0),p(5,-4),p(-8,-4),p(-13,-9),p(-11,0),p(-13,9),p(-8,4),p(5,4)];
    g.fillStyle(0x1a293b,1);g.fillPoints(shape,true);g.lineStyle(Math.max(1,k*2),signal,1);g.strokePoints(shape,true);
    const a=p(-7,-2),b=p(7,0),d=p(-7,2);g.fillStyle(0xf3f7e9,1);g.fillTriangle(a.x,a.y,b.x,b.y,d.x,d.y);
    const f=p(-12,0),tip=p(-24-4*Math.sin(now/30),0),l=p(-12,-3.5),r=p(-12,3.5);
    g.fillStyle(0xff9d4b,.8);g.fillTriangle(l.x,l.y,tip.x,tip.y,r.x,r.y);
    g.fillStyle(0xc6f7ff,1);g.fillCircle(f.x,f.y,2.5*k);
  }else{
    // Broken trigger perimeter stays faint enough to leave bullets and the mine body readable.
    g.lineStyle(Math.max(1,k),signal,o.armed?.25:.12);
    for(let i=0;i<8;i++){g.beginPath();g.arc(x,y,triggerRadius*k,i*Math.PI/4,i*Math.PI/4+.24);g.strokePath();}
    for(let i=0;i<6;i++){const a=i*Math.PI/3,ca=Math.cos(a),sa=Math.sin(a);
      g.fillStyle(0x8e9eac,1);g.fillTriangle(x+ca*16*k,y+sa*16*k,x+(ca*7-sa*3)*k,y+(sa*7+ca*3)*k,x+(ca*7+sa*3)*k,y+(sa*7-ca*3)*k);}
    g.fillStyle(0x172536,1);g.fillCircle(x,y,10*k);g.lineStyle(Math.max(1,2*k),0xabbac5,1);g.strokeCircle(x,y,10*k);
    g.fillStyle(o.armed?signal:0xffd272,1);g.fillCircle(x,y,5*k);
    g.fillStyle(0xfff4d2,o.armed?.55+.4*Math.sin(now/85):.35);g.fillCircle(x-k,y-k,2.2*k);
  }
  if(o.hp<1){g.fillStyle(0x0d1524,.9);g.fillRect(x-12*k,y-23*k,24*k,4*k);
    g.fillStyle(signal,1);g.fillRect(x-12*k,y-23*k,24*k*Math.max(0,o.hp),4*k);}
}

export function drawExplosionCore(g:Phaser.GameObjects.Graphics,at:{x:number;y:number;scale:number},t:number):void { drawDeathCore(g,at,t); }

export function drawOrdnance(g:Phaser.GameObjects.Graphics,o:OrdnanceView,at:{x:number;y:number;scale:number},own:boolean,now:number,triggerRadius:number,painted=false,seeking=false):void {
  if(painted)drawOrdnanceCue(g,o,at,own,now,triggerRadius,seeking);
  else drawOrdnanceFallback(g,o,at,own,now,triggerRadius);
}
