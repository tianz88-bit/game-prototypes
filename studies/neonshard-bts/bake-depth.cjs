// Run with Node and sharp from this directory. The base art stays untouched.
// Guide points use 352-high reference contact sheets. x measured within each
// 204-wide street slot, 528-wide concert pair, or 352-wide duet sheet.
// Eye line, hairline radius, followed by [plane, radius, ...polyline] strokes.
// 1 rear hair, 2 draped fabric, 3 body, 4 fringe, 5 arms, 6 held objects.
const sharp=require('sharp'),fs=require('node:fs')
const names=['gemma','tee','claudia','seeker','myuse','Roxxy','Kimi','Cid','ginni']
const faces=[
 [[120,56,31],[86,40,24],[111,46,24],[103,41,25],[103,97,28],[112,41,28],[108,46,21],[114,47,27],[112,48,25]],
 [[110,59,31],[77,41,23],[99,46,32],[99,41,37],[105,79,24],[107,40,32],[107,47,23],[113,50,30],[108,47,32]],
 [[104,59,33],[78,46,26],[85,38,34],[99,41,36],[100,79,24],[98,35,32],[99,43,23],[71,47,26],[100,48,31]],
 [[86,56,32],[90,43,21],[137,48,33],[104,48,39],[104,79,24],[133,47,34],[92,51,23],[66,60,25],[95,52,34]]
]
const street=[
 [[5,9,107,102,100,137],[6,16,120,115,128,115]],
 [[5,9,77,99,142,111,88,123],[6,10,130,79]],
 [[5,6,66,111,82,57,100,48],[5,9,109,132,159,123,151,96],[6,14,124,117,134,101]],
 [[5,9,123,41,147,92,135,95],[6,9,121,36],[6,9,35,57,64,54]],
 [[5,8,75,187,83,238,104,253,130,238,132,193]],
 [[5,8,138,59,156,109],[5,7,97,122,86,185],[6,6,97,53]],
 [[5,7,95,93,102,121,129,96],[5,7,137,62,146,84,136,116],[6,13,130,79]],
 [[5,8,87,84,51,108,83,133,108,130],[5,8,152,110,177,190]],
 [[5,7,102,84,77,132,111,86],[6,13,118,87,134,86]]
]
const actions=[
 [[6,17,111,122,124,121],[5,10,53,58,25,67,37,112],[6,13,40,87],[5,11,49,90,57,35],[5,8,141,168,161,126,165,97],[6,7,154,61],[6,15,128,82],[5,10,46,121,56,182],[6,15,117,55,137,55]],
 [[6,20,101,126,121,126],[5,10,64,92,43,173],[6,15,64,96],[5,14,29,73,72,86],[5,8,11,180,47,167,72,130],[6,8,174,55],[6,15,117,92],[5,10,14,63,24,105,43,81],[6,14,114,92,138,95]],
 [[5,10,104,15,168,76],[6,17,30,111],[6,4,38,132,197,21],[5,9,50,85,108,52],[5,12,47,99,72,65],[5,13,71,109,89,71],[5,12,76,88,111,73],[6,15,108,96],[5,10,54,88,109,54],[6,17,110,91]]
]
const stage=[
 [[171,91,51,[5,15,218,101,231,184],[5,18,109,177,47,253,30,305]],[386,86,50,[5,14,456,86,492,19],[5,17,345,166,291,302]]],
 [[109,57,45,[5,18,63,234,201,238],[6,19,123,225,152,230]],[417,57,42,[5,17,384,213,425,139]]],
 [[116,57,34,[5,13,174,157,197,295],[6,12,64,217,43,326]],[389,55,38,[5,16,329,213,367,149],[5,19,434,165,465,208,492,205]]],
 [[122,67,49,[5,16,78,90,34,145],[5,17,174,69,222,154],[6,16,168,65]],[400,86,48,[5,22,335,180,348,303],[5,18,498,196,481,118],[6,16,436,76]]],
 [[116,101,46,[5,15,101,239,154,175]],[405,84,52,[5,22,380,169,338,210,357,217]]],
 [[122,70,48,[5,14,196,134,203,210],[6,10,192,100]],[405,75,46,[5,14,460,116,503,201]]],
 [[165,97,40,[5,13,130,189,159,270,213,134],[6,13,153,49]],[409,105,45,[5,15,339,229,341,283,396,214],[5,15,482,237,474,284,432,222],[6,22,409,203]]],
 [[112,112,52,[5,20,90,193,55,270,37,177]],[401,112,51,[5,29,378,169,323,157]]],
 [[118,77,41,[5,16,62,177,146,219,129,178,74,209]],[405,79,43,[5,18,355,158,272,138],[5,16,466,156,492,246]]]
]
const duet=[[98,47,31,[5,8,125,106,155,80,166,79]],[265,50,27,[5,9,295,93,316,127,291,133]]]
const edges=[0,694,768,768,768,719,770,768,669]
function sectorGuide(i,j){
 const [x,y,r]=faces[0][i]
 const h=i===4?89:i===0?57:i===6?48:i===8?48:43
 const shift=Math.sin(j*Math.PI/4)
 return [102-shift*(i===0?45:i===4?35:i===7?24:17),h,r,...(j===0?street[i]:[])]
}
function stroke(x,y,[id,r,...points]){
 let a=points[0],b=points[1]
 if((x-a)**2+(y-b)**2<r*r)return id
 for(let k=2;k<points.length;k+=2){
   const dx=points[k]-a,dy=points[k+1]-b
   const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy)))
   if((x-a-t*dx)**2+(y-b-t*dy)**2<r*r)return id
   a+=dx;b+=dy
 }
 return 0
}
function classify(i,x,y,width,guide,back,R,G,B,offset){
 const [cx,cy,r]=guide, dx=(x-cx)/r,dy=(y-cy)/r
 const edge=Math.abs((x-offset)/width-.5)*2
 const skin=R>99&&R>G*1.07&&R>B*.94&&G>B*.77
 const head=dx*dx+dy*dy*.82
 if(!back&&head<.60&&dy>-.30&&skin)return 3
 for(let k=guide.length-1;k>=3;k--){
   const id=stroke(x,y,guide[k])
   if(id)return id
 }
 if(dy<1.29&&head<2.7){
   if(back)return 1
   if(head<.79&&dy>-.40)return 3
   if(dy<-.26||head<1.53)return 4
   return 1
 }
 if(dy<.4)return 1
 if(i===4&&B>G*1.28&&B>R*1.08&&Math.abs(dx)>.50)return 1
 if(i===6&&R>G*1.46&&B>G*1.12&&R>B*.9)return 1
 if((i===1||i===7)&&dy<1.75&&Math.abs(dx)>1.14&&!skin)return 1
 if(edge>.47&&y<305&&[0,2,4,5,6,8].includes(i)&&!skin)return 2
 if(edge>.40&&y>cy+r&&y<191&&!back&&skin)return 5
 return 3
}

// Each packed map contains surface IDs and quantized normals on the left,
// and a narrow reconstructed strip of the obscured plane on the right.
async function bake(file,key,i,guide,refWidth,offset=0,crop=null,back=false){
 let src=sharp(file)
 if(crop)src.extract(crop)
 const H=key.startsWith('s')?512:384,W=Math.round(H*(refWidth===204?.62:refWidth/352))
 const data=await src.resize(W,H,{fit:'fill'}).ensureAlpha().raw().toBuffer()
 const len=W*H,ids=new Uint8Array(len),height=new Float32Array(len),out=Buffer.alloc(6*len)
 for(let n=0;n<len;n++){
   const x=n%W,y=n/W|0,k=4*n
   if(data[k+3]<22)continue
   const u=x/W*refWidth,v=y/H*352
   ids[n]=classify(i,u+offset,v,refWidth,guide,back,data[k],data[k+1],data[k+2],offset)
   const dx=(u+offset-guide[0])/guide[2],dy=(v-guide[1])/guide[2]
   const skull=Math.max(0,1-(dx*dx+dy*dy)*.55)
   height[n]=skull*18+6*(data[k]+2*data[k+1]+data[k+2])/1020+ids[n]*.65
 }
 // Keep flecks of gold trim from moving independently of the cloth.
 const count=new Uint8Array(7)
 for(let pass=0;pass<2;pass++){
   const prev=ids.slice()
   for(let n=W*2;n<len-2*W;n++){
     if(!prev[n]||n%W<2||n%W>=W-2)continue
     count.fill(0)
     for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)count[prev[n+y*W+x]]++
     let winner=prev[n]
     for(let j=1;j<=6;j++)if(count[j]>count[winner])winner=j
     if(count[winner]>count[prev[n]]*1.25)ids[n]=winner
   }
 }
 // Grow lower surfaces behind higher ones. Skip exterior boundaries so
 // open sky remains transparent. Nearest seeds propagate at most 10 px.
 let under=new Int32Array(len).fill(-1),q=[]
 for(let n=W;n<len-W;n++){
   if(!ids[n])continue
   for(const d of [-W,W,-1,1]){
     if(ids[n+d]&&ids[n+d]<ids[n]){under[n]=n+d;q.push(n);break}
   }
 }
 for(let pass=0;pass<10;pass++){
   const next=[]
   for(const n of q)for(const d of [-W,W,-1,1]){
     if(under[n+d]===-1&&ids[n+d]===ids[n]){under[n+d]=under[n];next.push(n+d)}
   }
   q=next
 }
 for(let j=0;j<6;j++){
   let prev=height.slice()
   for(let n=W;n<len-W;n++)height[n]=(prev[n]*2+prev[n-1]+prev[n+1]+prev[n-W]+prev[n+W])/6
 }
 const quantize=x=>Math.min(248,Math.max(8,Math.round(16+x*5)*8))
 for(let n=0;n<len;n++){
   const p=3*(n+(n/W|0)*W),s=under[n]
   if(ids[n]){
     out[p]=ids[n]*36
     out[p+1]=quantize((height[n-1]||0)-(height[n+1]||0))
     out[p+2]=quantize((height[n+W]||0)-(height[n-W]||0))
   }
   if(s>=0)for(let c=0;c<3;c++){
     let sum=0,num=0
     for(const d of [0,1,-1,W,-W]){
       if(ids[s+d]===ids[s]){sum+=data[(s+d)*4+c];num++}
     }
     out[p+W*3+c]=Math.max(4,Math.round(sum/num/8)*8-1)
   }
 }
 await sharp(out,{raw:{width:W*2,height:H,channels:3}}).webp({lossless:true,effort:3}).toFile('art/depth/'+key+'.webp')
}
async function run(){
 fs.mkdirSync('art/depth',{recursive:true})
 const heroes=[7,1,1,0,0,7,7,0,7]
 for(let i=0;i<9;i++){
   const file='art/'+i+'.webp',{width,height}=await sharp(file).metadata()
   await bake(file,'b'+i,i,[...faces[0][i],...street[i]],204,0,{left:0,top:88,width,height:height-88})
   for(let j=0;j<8;j++)if(j!==heroes[i])
     await bake('art/hd/'+i+'-'+j+'.webp','d'+i+j,i,sectorGuide(i,j),204,0,null,j>=3&&j<=5)
   for(let j=0;j<3;j++){
     const strokes=actions[j]
     const start=j===2&&i>0?i+1:i
     await bake('art/acting/'+i+'-'+j+'.webp','a'+i+j,i,[...faces[j+1][i],...strokes.slice(start,start+(j===2&&i===0?2:1))],204)
   }
   for(let j=0;j<2;j++){
     const left=j?edges[i]||768:0,width=j?1536-left:edges[i]||768
     await bake('art/'+names[i]+'-stage.webp','s'+i+(j+1),i,stage[i][j],width*352/1024,left*352/1024,{left,top:0,width,height:1024})
   }
   if(i===0||i===8)await bake('duet.webp','s'+i+'0',i,duet[i===0?0:1],176,i?176:0,{left:i?627:0,top:0,width:627,height:1254})
 }
}
run().catch(e=>{console.error(e);process.exitCode=1})
