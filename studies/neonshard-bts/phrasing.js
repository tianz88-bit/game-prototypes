import {lyrics as express} from './express.js'

// Take A. Each block starts at a word or breath (seconds into the line).
// Doubled vowels sustain, _ is a rest, m closes the lips before a plosive.
const hook='0 mi_mi_mi_ .86 oaee'
const chorus=[
  hook,'0 aiiuuumiuu 2.03 auuiiuuoo','0 iiauii 1.72 moouiaai',
  '0 aoiiooaa 1.88 aieumaei',
  hook,'0 eooaaao 1.65 eeeoe 2.88 aamu'
]
const score={
  1:'0 mamoau 1.54 eoomai',2:'0 aiiuuumiuuau 2.42 auuiaa',
  3:'0 e_ .27 au',7:'0 aiauueaa 1.88 emiooe',
  8:'0 a_moaeo 1.72 aauue',9:'0 aiuaaio 1.77 oioia',
  10:'0 maoomuooo 1.78 aaiaa',11:'0 ee .82 ooomo 1.83 a_moao',
  12:'0 i_mua .76 auo',13:'0 iiaia 1.23 au',14:'0 aeeo',15:'0 oo_ .77 uuaa',
  22:'0 uiaumi 1.54 uiaumi',23:'0 oaaaiaa 1.78 aaiea_u',
  28:'0 aaiaaiii 1.88 umiooo',29:'0 uiaauaua 1.84 uaeomue',
  30:'0 auemooaa 1.78 auaeeuo',31:'0 miioaau 1.72 ai_ooo',
  32:'0 ooia_ao',33:'0 aieoei',35:'0 oiaiiaa 1.72 ioooui',
  36:'0 amioooo 1.68 aeaooe',37:'0 o_oma_e 1.59 oooaeueee',
  38:'0 ooi .78 o_iao',45:'0 uuiiuo 1.67 aiooaa',46:'0 amiiieaa 1.95 maaaaooo',
  49:'0 uueeu',50:'0 oauemooa',51:'.42 iaioaau'
}
for(const start of [16,39])chorus.forEach((v,i)=>score[start+i]=v)
const ends={1:2.67,2:4.29,3:.72,10:3.28,11:2.82,14:1.55,15:1.33,31:2.85,32:.99,37:4.3,46:4.14,49:1.18,50:1.39,51:1.76}
const answers={12:.76,13:1.23,22:1.54}
const shapes={a:[1,0],e:[.72,0],i:[.36,0],o:[.83,.8],u:[.53,1],m:[0,.3],_:[0,0]}
const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x)
export function makeScore(levels,lyrics=express){
  const original=lyrics===express
  // Nudge each syllable onto nearby vocal-band attacks, within 40 ms.
  const energy=t=>(levels?.[Math.round(50*t)*2+1]??120)/255
  const lines=lyrics.map(([at,,jp],n)=>{
    if(!jp)return []
    const words=(original?score[n]:lyrics[n][4]).split(' ')
    const end=original?ends[n]??lyrics[n+1][0]-at-.09:lyrics[n][5]-at
    const notes=[]
    for(let i=0;i<words.length;i+=2){
      const start=+words[i],text=words[i+1],dt=((+words[i+2]||end)-start)/text.length
      for(let j=0;j<text.length;j++){
        const base=at+start+j*dt
        let t=base,best=energy(t+.045)
        if(j&&text[j]!==text[j-1])for(const d of [-.04,-.02,.02,.04]){
          const value=energy(base+d+.045)-Math.abs(d)*3
          if(value>best){best=value;t=base+d}
        }
        notes.push({t,v:text[j]})
      }
    }
    notes.push({t:at+end,v:'_'})
    return notes
  })
  return (n,t,k)=>{
    const [at,shot]=lyrics[n],line=lines[n]
    if(!shot.includes(k)||!line.length||(original&&answers[n]&&shot[+(t-at>=answers[n])]!==k))return [0,0]
    const i=line.findLastIndex(p=>p.t<=t)
    if(i<0||i===line.length-1)return [0,0]
    // Crossfade vowels through the boundary, keeping a sustained sound
    // open. Only a rest or labial consonant fully closes the lips.
    const j=i>0&&t<(line[i].t+line[i+1].t)*.5?i:i+1
    const a=line[j-1], b=line[j]
    const [from,roundA]=shapes[a.v], [to,roundB]=shapes[b.v]
    const dt=Math.min(.083,(b.t-a.t)*.48,((line[j+1]?.t??Infinity)-b.t)*.48)
    const weight=smooth((t-b.t+dt)/(2*dt))
    const open=from+(to-from)*weight
    const round=roundA+(roundB-roundA)*weight
    const env=(energy(t-.06)+2*energy(t)+energy(t+.06))/4
    const gain=.59+.41*smooth(env*1.6)
    const start=smooth((t-at+.018)/.09)
    const finish=smooth((line.at(-1).t-t)/.115)
    const whisper=!original&&((at>=166&&at<178)||at>=219)
    const weights=[0,0,0,0,0]
    const add=(v,w)=>{const index='aiueo'.indexOf(v);if(index>=0)weights[index]+=w*start*finish}
    add(a.v,1-weight)
    add(b.v,weight)
    return [open*gain*start*finish*(whisper?.52:1),round,weights]
  }
}
