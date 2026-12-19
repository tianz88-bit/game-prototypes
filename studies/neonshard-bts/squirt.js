export const capacity=8
export function tank(){
 let rounds=capacity,until=0,next=0
 return {
   get rounds(){return rounds},
   get filling(){return !!until},
   fill(t){if(until||rounds===capacity)return false;until=t+1.2;return true},
   cancel(){until=0},
   progress(t){
     if(until&&t>=until){until=0;rounds=capacity}
     return until?1-(until-t)/1.2:rounds/capacity
   },
   fire(t){if(until||t<next||!rounds)return false;rounds--;next=t+.38;return true}
 }
}
export const responses=[
 [['ちょっと、麺がのびる！','Hey! You’re watering down my noodles!'],['お返しはスープでいい？','Want a splash of broth back?']],
 [['遅い。','Too slow.'],['水滴まで見えてる。','I can see every drop.']],
 [['眼鏡が……。','My glasses…'],['その水鉄砲、没収ね。','I’m confiscating that.']],
 [['ヘッドホンはやめて！','Spare the headphones!'],['今の音、録れた。','Got a sample of that one.']],
 [['ここで止まるよ。','It stops here.'],['雨に戻してあげる。','I’ll put it back in the rain.']],
 [['いい度胸ね。','Feeling brave, are we?'],['次は上から降るわよ。','Next one’s coming back down on you.']],
 [['月が濡れちゃう。','You’ll get the moon wet.'],['水面が揺れるわ。','You’re making ripples.']],
 [['冷たっ！','That’s cold!'],['次は走りながらね！','Now try that while skating!']],
 [['レンズにかかった！','You got the lens!'],['証拠写真、撮ったから。','I’ve got photographic evidence.']]
]
export const defense=i=>i===1?'PARRY':i===4?'NULL FIELD':'SPLASH'
