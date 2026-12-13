let ctx,bus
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
 case 'pick':tone(690,990,.095,.16);break
 case 'lift':tone(150,840,.36,.21);break
 case 'land':tone(170,38,.28,.65);tone(830,110,.08,.26);break
 case 'skill':case 'win':
   ;[1,1.5,2,2.5].forEach((v,i)=>tone(440*v,442*v,.49,.19,i*(type==='win'?.115:.055)));break
 case 'flip':tone(pitch*.7,pitch*1.23,.13,.22);break
 case 'link':tone(pitch,pitch,.45,.38);tone(pitch*2,pitch*2,.27,.12);break
 case 'lose':tone(277,130,.49,.23);break
 case 'deal':for(let i=0;i<9;i++)tone(680+i*36,225,.08,.15,.19+i*.055)
 }
}
