import type Phaser from 'phaser';
import type {OrdnanceView} from '../../sim/protocol';

type Sample={x:number;y:number;time:number};
type Screen={x:number;y:number;visible:boolean;scale:number};
const life=510;

// Sample the motor, not the missile centre. Reproject the whole wake as the planet turns.
export class MissileWake {
  private points:Sample[]=[];
  private started=0;
  private last?:Sample;
  constructor(private own:boolean, private heavy:boolean){}
  sample(o:OrdnanceView,ahead:number,now:number){
    const offset=ahead-(this.heavy?19:12);
    const point={x:o.x+Math.cos(o.heading)*offset,y:o.y+Math.sin(o.heading)*offset,time:now};
    if(!this.last||now-this.last.time>150){this.points.length=0;this.started=now;}
    if(!this.points.length||now-this.points[this.points.length-1].time>=28)this.points.push(point);
    this.last=point;
  }
  draw(g:Phaser.GameObjects.Graphics,now:number,screen:(x:number,y:number)=>Screen){
    const last=this.last;
    if(!last||now-last.time>=life)return false;
    const tint=this.own?0x36ceff:0xff502b,hot=this.own?0xbaffff:0xffcb6b;
    const size=this.heavy?1.43:1;
    while(this.points.length&&now-this.points[0].time>=life)this.points.shift();
    let prev:Screen|undefined;
    for(let i=0;i<=this.points.length;i++){
      const p=this.points[i]??last;
      if(i===this.points.length&&p===this.points[i-1])break;
      const q=screen(p.x,p.y);
      if(!q.visible){prev=undefined;continue;}
      const a=(now-p.time)/life,f=1-a,k=Math.max(.45,q.scale)*size;
      const seed=p.time*.101,side=Math.sin(seed)*a*11*k;
      if(a>.13){
        const r=(4+11*a)*k,x=q.x+side,y=q.y+Math.cos(seed)*a*9*k;
        g.fillStyle(0x142546,.41*f).fillCircle(x,y+r*.25,r);
        g.fillStyle(0x99aed2,.48*f).fillCircle(x,y,r*.82);
        g.fillStyle(0xeef6ff,.32*f).fillCircle(x-r*.2,y-r*.28,r*.5);
        const spark=Math.max(1,3*f*k);
        g.fillStyle(i%2?hot:0xffac46,.95*f).fillRect(x+side*1.65,y-side*2,spark,spark);
      }
      if(prev&&Math.hypot(q.x-prev.x,q.y-prev.y)<100*k){
        const w=(1+f*5)*k;
        g.lineStyle(w*2.6,tint,.24*f*f).lineBetween(prev.x,prev.y,q.x,q.y);
        g.lineStyle(w,tint,.94*f*f).lineBetween(prev.x,prev.y,q.x,q.y);
        if(a<.45)g.lineStyle(w*.44,0xfff9de,1-a/.45).lineBetween(prev.x,prev.y,q.x,q.y);
      }
      prev=q;
      const t=(now-this.started)/170;
      if(i===0&&t<1){
        g.lineStyle(3*k,hot,1-t).strokeCircle(q.x,q.y,(4+20*t)*k);
        for(let j=0;j<8;j++){
          const b=j*Math.PI/4,d=(6+t*(22+j%3*6))*k;
          g.fillStyle(j%2?0xffbb55:hot,1-t).fillRect(q.x+d*Math.cos(b),q.y+d*Math.sin(b),3*k,3*k);
        }
      }
    }
    return true;
  }
}
