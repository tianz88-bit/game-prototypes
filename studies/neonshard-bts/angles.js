// Physical bearing of the registered blink artwork. Concert marks are independent.
export const streetHero=[7,1,1,0,0,7,7,0,7]
export const slice=Math.PI/4
export function sector(bearing,last){
  if(last>=0 && Math.cos(bearing-last*slice)>Math.cos(slice/2+.055))return last
  return (Math.round(bearing/slice)%8+8)%8
}

export function nextViews(index,main){
  return [index,(index+1)%8,(index+7)%8].filter(k=>k!==main)
}
