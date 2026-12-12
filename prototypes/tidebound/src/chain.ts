// A crossing move still earns only one bonus strike.
export function completedLine(cells:readonly number[],last:number,width=3){
  const marked=new Set(cells)
  for(const [dx,dy] of [[1,0],[0,1],[1,1],[-1,1]]){
    for(let offset=0;offset<3;offset++){
      const line:number[]=[]
      for(let k=-offset;k<3-offset;k++){
        const x=last%width+dx*k,y=Math.floor(last/width)+dy*k
        if(x<0 || y<0 || x>=width || y>=width || !marked.has(y*width+x))break
        line.push(y*width+x)
      }
      if(line.length===3)return line
    }
  }
  return []
}
