// Periodic relief is painted once. Both renderers sample the same map as the horizon rolls.
export type Biome='ocean'|'ember'|'ice';
const clamp=(n:number)=>Math.min(1,Math.max(0,n));
const ease=(t:number)=>t*t*(3-2*t);
const mix=(a:number,b:number,k:number)=>a+(b-a)*k;
function field(period:number,seed:number){
  const data=new Float32Array(period*period);
  for(let i=0;i<data.length;i++){seed=seed*16807%2147483647;data[i]=seed/2147483647;}
  return (x:number,y:number)=>{
    const u=x*period,v=y*period,i=Math.floor(u),j=Math.floor(v);
    const left=i&(period-1),right=(i+1)&(period-1),top=(j&(period-1))*period,bottom=((j+1)&(period-1))*period;
    const a=ease(u-i);
    return mix(mix(data[top+left],data[top+right],a),mix(data[bottom+left],data[bottom+right],a),ease(v-j));
  };
}
const palettes:Record<Biome,number[][]>={
  ocean:[[.14,0x071b55],[.38,0x0754a4],[.47,0x088ec2],[.515,0x11c2ce],[.54,0x61eee1],
    [.552,0xc4fff1],[.56,0xffe5a2],[.573,0xd0c675],[.594,0x78c468],[.64,0x28885b],
    [.7,0x115850],[.754,0x698372],[.83,0xffedda]],
  ice:[[.12,0x233469],[.43,0x4878a5],[.475,0x60c4e0],[.48,0xe1ffff],[.5,0x83acce],[.6,0xc1e0fd],[.75,0x7296b6]],
  ember:[[0,0x221832],[.18,0x56304b],[.42,0x753948],[.475,0xbb4325],[.49,0xff802d],[.50,0xffdf75],[.51,0xf96326],[.53,0x8b2837],[.58,0x562336],[.78,0x271b36]]
};
export function paintBiome(ctx:CanvasRenderingContext2D,type:Biome){
  const stops=palettes[type],image=ctx.createImageData(1024,1024),pixels=image.data;
  const big=field(8,731),mid=field(16,537),detail=field(32,77),fine=field(128,293);
  const height=new Float32Array(1024*1024);
  for(let y=0,i=0;y<1024;y++)for(let x=0;x<1024;x++,i+=4){
    const u=x/1024,v=y/1024;
    const a=u+.055*mid(u,v),b=v+.04*detail(u,v);
    const n=type==='ocean'
      ? big(a,b)*.51+mid(a,b)*.24+detail(a,b)*.15+fine(a,b)*.075+fine(u*2,v*2)*.025
      : big(a,b)*.53+mid(a,b)*.25+detail(a,b)*.16+fine(a,b)*.06;
    height[i/4]=n;
    let j=1;
    while(j<stops.length-1&&n>stops[j][0])j++;
    const [lo,c]=stops[j-1],[hi,d]=stops[j];
    const t=clamp((n-lo)/(hi-lo));
    for(let k=0;k<3;k++){
      const shift=16-8*k;
      pixels[i+k]=mix((c>>shift)&255,(d>>shift)&255,t);
    }
    pixels[i+3]=255;
  }
  if(type==='ocean'){
    // Shade along the continuous height gradient, right down to the beach.
    const at=(x:number,y:number)=>height[(x&1023)+1024*(y&1023)];
    for(let y=0;y<1024;y++)for(let x=0;x<1024;x++){
      const h=at(x,y);
      if(h<=.56)continue;
      const slope=at(x+2,y+2)-at(x-2,y-2);
      const light=1+ease(clamp((h-.56)/.025))*Math.max(-.34,Math.min(.33,slope*3.6));
      for(let k=0;k<3;k++)pixels[4*(x+1024*y)+k]*=light;
    }
  }
  ctx.putImageData(image,0,0);
}
