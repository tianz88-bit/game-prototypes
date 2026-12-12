// Replace these procedural portraits with the final crew and spirit assets.
export function portrait(c:CanvasRenderingContext2D,x:number,y:number,size:number,id:number,bad=false){
  c.save()
  c.translate(x,y); c.scale(size/100,size/100)
  const ink='#091629',light='#fff3c7'
  const tone=(bad?['#ff7164','#c58afb','#ffad52']:['#48e6cf','#79b8ff','#ffc55a'])[id%3]
  function poly(color:string,...points:number[]){
    c.beginPath()
    for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1])
    c.closePath();c.fillStyle=color;c.fill()
  }
  function disc(x:number,y:number,r:number,color:string){
    c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()
  }
  poly(ink,-46,36,-34,13,0,4,34,13,46,36,0,48)
  for(const sign of [-1,1]){
    c.save();c.scale(sign,1)
    poly(tone,3,37,22,14,36,20,42,33)
    if(bad){
      poly(tone,19,-18,46,-43,42,-12,25,5)
      poly(light,32,-29,46,-43,43,-26)
    }else if(id===1)poly(tone,10,-24,49,-26,29,-4)
    else poly(tone,4,-23,22,-47,25,-17)
    c.restore()
  }
  poly(tone,-35,-17,-19,-32,0,-37,19,-32,35,-17,31,14,0,36,-31,14)
  poly('#00000038',0,-37,19,-32,35,-17,31,14,0,36)
  poly(ink,-29,-8,0,-3,29,-8,23,12,0,24,-23,12)
  for(const s of [-1,1]){
    if(bad)poly(light,6*s,5,22*s,-2,17*s,8,8*s,9)
    else disc(13*s,5,5,light)
  }
  poly(light,0,-45,9,-25,0,-14,-9,-25)
  poly(tone,0,-36,4,-25,0,-21,-4,-25)
  if(id===2)poly(light,-14,15,0,20,14,15,0,32)
  c.restore()
}
