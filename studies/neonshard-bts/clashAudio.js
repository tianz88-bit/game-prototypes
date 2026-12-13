import timbres from './clashTimbres.js'
let ctx,bus
const buffers = new Map()
// Overlap-add noise with the changing spectral envelope of each card gesture.
function rustle(key, level, speed=1, delay=0) {
 if(!buffers.has(key)){
   const levels=atob(timbres[key]), end=[2,5,9,14,21,30,42,57,76,98,121,143]
   const buf=ctx.createBuffer(1,(levels.length/12+1)*144,24000)
   const out=buf.getChannelData(0), wave=Float32Array.from({length:288},(_,i)=>Math.cos(i*Math.PI/144))
   for(let frame=0;frame<levels.length/12;frame++){
     for(let b=0;b<12;b++){
       const start=end[b-1]||0
       const amp=(levels.charCodeAt(frame*12+b)/255)**2/Math.sqrt(end[b]-start)
       if(!amp)continue
       for(let k=start+1;k<=end[b];k++){
         let phase=Math.floor(Math.random()*288)
         for(let i=0;i<288;i++){
           out[frame*144+i]+=amp*wave[phase]*(1-wave[i])
           phase=(phase+k)%288
         }
       }
     }
   }
   let peak=1e-6
   for(const x of out)peak=Math.max(peak,Math.abs(x))
   for(let i=0;i<out.length;i++)out[i]/=peak
   buffers.set(key,buf)
 }
 const src=ctx.createBufferSource(),gain=ctx.createGain()
 src.buffer=buffers.get(key);src.playbackRate.value=speed;gain.gain.value=level
 src.connect(gain).connect(bus);src.start(ctx.currentTime+delay)
}
let muted=false
try{muted=localStorage.getItem('clash-mute')==='1'}catch{}
export const soundLabel=()=>muted?'SFX off':'SFX on'
export function unlock(){
 if(!window.AudioContext)return
 if(!ctx){
   ctx=new AudioContext()
   bus=ctx.createGain();bus.gain.value=muted?0:.48;bus.connect(ctx.destination)
 }
 if(ctx.state==='suspended')ctx.resume().catch(()=>{})
}
export function toggleSound(){
 muted=!muted
 if(bus)bus.gain.value=muted?0:.48
 try{localStorage.setItem('clash-mute',muted?'1':'0')}catch{}
 cue('pick')
}
export function cue(type,n=0){
 if(!ctx||muted)return
 function tone(from,to,duration,gain,delay=0){
   const osc=ctx.createOscillator(),env=ctx.createGain(),at=ctx.currentTime+delay
   osc.type='sine';osc.frequency.setValueAtTime(from,at);osc.frequency.exponentialRampToValueAtTime(to,at+duration)
   env.gain.setValueAtTime(.0001,at);env.gain.linearRampToValueAtTime(gain,at+.008);env.gain.exponentialRampToValueAtTime(.0001,at+duration)
   osc.connect(env).connect(bus);osc.start(at);osc.stop(at+duration)
 }
 const pitch=330*2**([0,3,5,7,10,12,15,17][n%8]/12)
 switch(type){
 case 'pick':rustle('pick',.36,1.18);tone(690,990,.095,.085);break
 case 'lift':rustle('lift',.6);tone(150,840,.36,.095);break
 case 'land':rustle('land',.84,.84);tone(170,38,.28,.48);break
 case 'skill':case 'win':
   ;[1,1.5,2,2.5].forEach((v,i)=>tone(440*v,442*v,.49,.19,i*(type==='win'?.115:.055)));break
 case 'flip':rustle(n%2?'turn':'flip',.63,1+.045*n);tone(pitch*.7,pitch*1.23,.13,.14);break
 case 'link':tone(pitch,pitch,.45,.38);tone(pitch*2,pitch*2,.27,.12);break
 case 'lose':tone(277,130,.49,.23);break
 case 'deal':rustle('deal',.65,.93,.12);rustle('deal',.55,1.18,.4);rustle('land',.52,.91,.7)
 }
}
