// Shared shuffle curve for the 3D card table and the arcade deal.
const easeOut=t=>1-(1-t)**3
const progress=(time,start,length)=>Math.min(1,Math.max(0,(time-start)/length))
const blend=(from,to,t)=>from.map((v,j)=>v+(to[j]-v)*easeOut(t))
export function rifflePose(time,i,rank,split,cut,finalIndex,from,to,scale){
 let p
  const side=i<split?-1:1, local=i<split?i:i-split;
  const unit=.022, rise=.005;
  const stackPose=rank=>[0,to[1]+(rank-finalIndex)*rise,rank*unit,0,Math.PI,-.07,scale];
  const packet=stackPose(local);
  packet[0]=side*scale*1.15;packet[5]+=side*.09;
  const merged=stackPose(rank);
  if(time<.19){
    p=blend(from,packet,progress(time,0,.19));
  }else if(time<.78){
    // Each card leaves its packet in the same alternating order used by the deck.
    const step=progress(time,.20+rank*.056,.13);
    p=blend(packet,merged,step);
    p[2]+=.16*Math.sin(Math.PI*step);
  }else{
    const top=rank>=cut;
    const apart=progress(time,.78,.14);
    const swap=progress(time,.92,.09);
    const close=progress(time,1.01,.17);
    // Separate horizontally before swapping depth, then seat the two packets.
    const sideTravel=(top?1.7:-.65)*scale*easeOut(apart)*(1-easeOut(close));
    p=blend(merged,to,swap);
    p[0]+=sideTravel;
    p[1]+=(top?.18:-.05)*scale*easeOut(apart)*(1-easeOut(close));
    p[5]+=(top?.09:-.035)*easeOut(apart)*(1-easeOut(close));
  }
 return p
}
