// Draw once in world space. Repeat only features crossing a wrap boundary.
// Relief is painted as value steps, leaving directional light to the globe.
export function paintContinents(c: CanvasRenderingContext2D): void {
  const size = c.canvas.width;
  let seed = 73129;
  const rand = () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0) / 4294967296;
  const tau = Math.PI*2;
  c.fillStyle='#886578';
  c.fillRect(0,0,size,size);

  function shelf(x:number,y:number,r:number,aspect:number,angle:number,kind:'basin'|'mesa'|'pit'|'chip'){
    const pit=kind==='pit', basin=kind==='basin';
    const n=kind==='chip'?6:pit?13:18;
    const contour=new Path2D();
    for(let i=0;i<n;i++){
      const a=tau*i/n, k=1-(pit ? .13 : .37)*rand();
      const u=Math.cos(a)*k,v=Math.sin(a)*k;
      if(i)contour.lineTo(u,v);else contour.moveTo(u,v);
    }
    contour.closePath();
    const extent=r*1.2;
    const offsets=(v:number)=>v<extent?[0,size]:v>size-extent?[0,-size]:[0];
    for(const dx of offsets(x))for(const dy of offsets(y)){
      c.save();
      c.translate(x+dx,y+dy);
      c.rotate(angle);
      c.scale(r,r*aspect);
      const band=(colour:string,scale:number,u=0,v=0)=>{
        c.save();
        c.translate(u,v);
        c.scale(scale,scale);
        c.fillStyle=colour;
        c.fill(contour);
        c.restore();
      };
      if(basin){
        band('#785769',1);
        band('#a37073',.95);
        band('#b78275',.79,.045);
        band('#c5927b',.59,.13);
      }else if(pit){
        band('#ab7d84',1);
        band('#614758',.88);
        band('#77546a',.69,.02,.06);
        band('#866074',.46,.04,.11);
      }else{
        band('#684b60',1);
        band('#bd8b8a',.91,0,-.045);
        band('#976b7c',.84,.015,-.025);
      }
      c.restore();
    }
  }
  const wrap=(v:number)=>(v+size)%size;
  // Broken, tapering sandstone shelves with parallel slivers of exposed rock.
  for(let i=0;i<26;i++){
    const x=rand()*size,y=rand()*size,a=rand()*tau,r=54+rand()*116;
    shelf(x,y,r,.24+rand()*.37,a,'basin');
    for(let j=0;j<6;j++){
      const u=(rand()-.5)*r*2,v=(rand()-.5)*r*1.35;
      shelf(wrap(x+u*Math.cos(a)-v*Math.sin(a)),wrap(y+u*Math.sin(a)+v*Math.cos(a)),
        r*(.09+rand()*.32),.18+rand()*.43,a+rand()*.4,'mesa');
    }
  }
  // Wind streaks and scattered scree give the flat stretches a finer scale.
  for(let i=0;i<225;i++){
    const x=rand()*size,y=rand()*size,a=.36*Math.sin(tau*x/size)-.42;
    for(let j=0;j<5;j++){
      const u=(rand()-.5)*58,v=(rand()-.5)*21;
      c.globalAlpha=.17+rand()*.32;
      shelf(wrap(x+u),wrap(y+v+u*a),2+rand()**3*15,.14+rand()*.34,a,'chip');
    }
  }
  c.globalAlpha=1;
  for(let i=0;i<52;i++){
    const x=rand()*size,y=rand()*size,r=6+rand()**2*32,a=rand()*tau;
    shelf(x,y,r,.72+rand()*.28,a,'pit');
    for(let j=0;j<8;j++){
      const t=a+rand()*2,d=r*(1.1+rand());
      shelf(wrap(x+Math.cos(t)*d),wrap(y+Math.sin(t)*d),1+rand()*r*.19,.65,t,j===0?'pit':'chip');
    }
  }
}
