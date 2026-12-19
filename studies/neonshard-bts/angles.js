// Physical bearing of the registered blink artwork. Concert marks are independent.
export const streetHero=[7,1,1,0,0,7,7,0,7]
// Sheet 01 crown heights in metres, plus the visible footwear and hair
// above/below those anchors. Gemma and Myuse have folded, seated poses.
export const crown=[1.62,1.68,1.75,1.58,1.65,1.70,1.72,1.64,1.62]
const allowance=[0,.08,.13,.075,0,.085,.22,.17,.14]
export const dressed=crown.map((h,i)=>i===0?1.25:i===4?1.11:h+allowance[i])
// Measured occupied height of each blink cel after removing its eyelid strip.
const occupancy=[.992,.991,.992,.986,.917,.992,.989,.992,.993]
export const viewScale=(i,j)=>j===streetHero[i]?1/occupancy[i]:1
export const slice=Math.PI/4
export function sector(bearing,last){
  if(last>=0 && Math.cos(bearing-last*slice)>Math.cos(slice/2+.055))return last
  return (Math.round(bearing/slice)%8+8)%8
}

export function nextViews(index,main){
  return [index,(index+1)%8,(index+7)%8].filter(k=>k!==main)
}
