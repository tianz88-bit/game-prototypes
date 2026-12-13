// One pitch, timing and inflection per character, in cast order.
const voices=[
 [616,.084,[0,4,7,2,5]], [274,.128,[0,-2,0,-5]], [340,.119,[0,2,1,-3]],
 [388,.125,[0,5,3,0]], [475,.15,[0,7,5,2]], [311,.108,[3,0,-2,3]],
 [407,.132,[0,2,5,0]], [432,.078,[0,3,0,5,3]], [530,.097,[2,0,5,0]]
]
export function streetSound(ctx){
 const rate=ctx.sampleRate
 const random=()=>Math.random()*2-1
 const rain=ctx.createGain()
 rain.gain.value=0
 rain.connect(ctx.destination)
 const bed=ctx.createBuffer(2,rate*7,rate)
 for(let c=0;c<2;c++){
   const data=bed.getChannelData(c)
   let low=0,mid=0
   for(let i=0;i<data.length;i++){
     const white=random()
     low+=.038*(white-low)
     mid+=.37*(white-mid)
     data[i]=.55*low+.15*mid+.021*white
   }
   // Tiny impacts at unequal intervals under the steady wash.
   for(let n=0;n<1250;n++){
     const start=Math.floor(Math.random()*data.length)
     const freq=(800+Math.random()*3600)*2*Math.PI/rate
     const vol=.24*Math.random()**3
     for(let i=0;i<.025*rate;i++)
       data[(start+i)%data.length]+=vol*Math.sin(i*freq)*Math.exp(-i*245/rate)
   }
 }
 const source=ctx.createBufferSource()
 source.buffer=bed;source.loop=true;source.connect(rain);source.start()
 const steps=Array.from({length:8},(_,n)=>{
   const buf=ctx.createBuffer(1,Math.floor(.32*rate),rate)
   const data=buf.getChannelData(0)
   let low=0,mid=0
   for(let i=0;i<data.length;i++){
     const t=i/rate,white=random()
     low+=.044*(white-low)
     mid+=.31*(white-mid)
     const heel=(.52*Math.sin(6.283*((145+n*3)*t-380*t*t))+low)*Math.exp(-33*t)
     const splash=(mid-low)*(.58*Math.exp(-18*t)+.26*Math.exp(-37*Math.abs(t-.083)))
     data[i]=Math.min(1,t*460)*(heel+splash)
   }
   for(let j=0;j<18;j++){
     const at=Math.floor((.025+Math.random()**2*.16)*rate)
     const f=650+Math.random()*1650
     for(let k=0;k<.048*rate;k++){
       const t=k/rate
       data[at+k]+=.09*Math.sin(6.283*f*t*(1+14*t))*Math.exp(-125*t)
     }
   }
   return buf
 })
 let foot=0,distance=.73,chat
 function stop(){
   chat?.gain.setTargetAtTime(0,ctx.currentTime,.006)
   chat=null
 }
 return {
   stop,
   weather(wet){rain.gain.setTargetAtTime(wet ? .072 : 0,ctx.currentTime,.19)},
   walk(delta,dt){
     if(dt<=0||delta<.0005){distance=.73;return}
     distance+=delta
     const run=Math.min(1,Math.max(0,delta/dt-3.1)/1.8)
     const interval=1.21+.22*run
     if(distance<interval)return
     distance-=interval
     foot^=1
     const step=ctx.createBufferSource(),pan=ctx.createStereoPanner(),volume=ctx.createGain()
     step.buffer=steps[foot+2*Math.floor(Math.random()*4)]
     step.playbackRate.value=1+.07*random()+.08*run
     pan.pan.value=foot?.18:-.18
     volume.gain.value=.21+.07*run
     step.connect(volume).connect(pan).connect(ctx.destination)
     step.start()
   },
   speak(i,text){
     stop()
     const [root,dt,pattern]=voices[i]
     chat=ctx.createGain();chat.connect(ctx.destination)
     let at=ctx.currentTime+.012,n=0
     for(const letter of text){
       if(/[。、…！？ ]/.test(letter)){at+=dt*.84;continue}
       const osc=ctx.createOscillator(),env=ctx.createGain()
       const hz=root*2**((pattern[n%pattern.length]+letter.charCodeAt(0)%3-1)/12)
       osc.type='triangle'
       osc.frequency.setValueAtTime(hz*1.09,at)
       osc.frequency.exponentialRampToValueAtTime(hz*.88,at+dt*.72)
       env.gain.setValueAtTime(0,at)
       env.gain.linearRampToValueAtTime(n%3?.055:.074,at+.008)
       env.gain.exponentialRampToValueAtTime(.0001,at+dt*.85)
       osc.connect(env).connect(chat)
       osc.start(at);osc.stop(at+dt)
       at+=dt*(n%3===2?1.3:.91)
       if(++n===13)break
     }
   }
 }
}
