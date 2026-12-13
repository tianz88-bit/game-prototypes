// Myuse, Suno take B. Cue starts and ends in master seconds.
// Offsets within phrases follow the sung Japanese vowels, including chopped echoes.
export const period=60/146
export const stops=[0,10.08,13.82,26.02,39.22,56.1,69.62,82.54,96.74,114,120.48,127.92,145.16,157.47]
const rows=[]
function line(t,end,jp,en,cues){rows.push([t,'M',jp,en,cues,end])}
function rest(t){line(t,t,'','','')}
function hook(t,second=false){
  line(t,t+2.02,'君だけ　すり抜ける','Only you slip through.','0 iimiae .83 uiuueu')
  line(t+2.05,t+4.48,'すり抜ける　すり抜ける','Slip through, slip through.','0 uiueuu 1.23 uiueuu')
  if(second){
    line(101.47,104.1,'こんなに騒がしい夜も','Even on a night this loud,','0 oaiiaaaii 1.67 oumo')
    line(104.15,106.45,'君だけ　聴き分ける','I can pick your voice out of the crowd.','0 iiae 1.22 iiaeu')
  }else{
    line(43.73,46.64,'世界をミュートにしたのに','I put the whole world on mute.','0 eaio .97 muuouii 2.02 aoii')
    line(46.69,49.05,'君だけ　すり抜ける','Only you slip through.','0 iiae 1.23 uiueu')
  }
}
function heart(t){
  line(t,t+2.97,'胸の奥で　とん、とん、とん','Knock, knock, knock, deep in my chest.','0 mueooue 1.54 omomom')
  line(t+3.06,t+6.53,'わたしのほうが　うるさいな','Turns out I’m the louder one.','0 aaioouaa 1.83 uuaiaa')
}
rest(0)
line(1.19,3.56,'とん、とん、とん……誰？','Knock, knock, knock… Who is it?','0 a_ooomom 1.58 aeaee')
rest(3.6)
line(10.08,12.43,'とん、とん　誰？','Knock, knock. Who is it?','0 om__ .82 om__ 1.64 ae')
line(12.52,13.69,'……知ってるくせに','…As if I didn’t know.','0 i_euuei')
line(13.82,17.04,'雨が止まった　わたしのまわりだけ','The rain stopped, just around me.','0 ameaomaa 1.22 aaia 1.97 omaaiae')
line(17.08,20.13,'浮かんだしずくに　逆さまの街','The city hangs upside down in floating drops.','0 uaaiuui 1.46 aaamaomai')
line(20.18,22.91,'終電が高架を揺らしても','The last train shakes the tracks overhead.','0 uueaooao 1.8 uaiemo')
line(23,26.94,'ここまで音は届かない','No sound reaches me here.','0 oomaee 1.35 ooa 2.25 ooaaai')
line(26.98,28.67,'なのに　どうして','So how come…','0 aoi .6 oooie')
line(28.7,32.5,'舌足らずな　その「おかえり」','that stumbling little “welcome home”','0 iaaaua 1.02 oooaeeiii')
line(32.59,36.06,'耳をふさいだ　指のすきま','slips between the fingers over my ears','0 mimiouaia 1.89 uiouima')
line(36.15,39.09,'くすぐるの？','and tickles me?','0 uuuuuooo')
hook(39.22)
heart(49.08)
for(let i=0;i<2;i++){
  const t=56.13+i*6.57
  for(let j=0;j<3;j++){
    const at=t+j*1.644
    line(at,at+1.52,j?'とん、とん、とん　誰？':'とん、とん　誰？',j?'Knock, knock, knock. Who’s there?':'Knock, knock. Who’s there?',j?'0 omomom 1.01 ae':'0 omom .82 ae')
  }
  line(t+4.94,t+6.55,'もう一回　呼んでみて','Call my name one more time.','0 mouiai .73 oemie')
}
line(69.62,72.72,'自販機の下で　光る百円玉','A coin glinted under the vending machine.','0 iaioiae 1.47 iauaueama')
line(72.81,76.16,'拾おうとしたら　おでこがぶつかった','We both reached for it and bumped heads.','0 ioouoiaa 1.48 oeoamuaa')
line(76.35,79.43,'あの日のことを　思い出すたび','Every time I think of that day,','0 aioooo 1.4 omoiauai')
line(79.5,82.48,'ここだけ雨が　一粒落ちる','one drop falls inside my shelter.','0 ooaeamea 1.48 ioumuoiu')
line(82.54,85.77,'ほんの一秒　試しにちょっと','Just for a second, just to see,','0 ooimoo 1.47 ameiioo')
line(85.82,89.01,'透明な壁をほどいたら','I let the clear wall come undone.','0 oomeiaaeo 1.51 ooiaa')
line(89.08,93.21,'街じゅうの音があふれだして','The whole city came pouring in.','0 maiuuoooa 2.08 aueaiee')
line(93.26,95.69,'君を見失った','I lost you in the noise.','0 iio .53 miuiaaa')
rest(95.72)
hook(96.74,true)
heart(106.5)
rest(114)
line(120.48,121.86,'とん、とん','Knock, knock.','0 om_ .52 om_')
line(121.9,123.76,'今度は　わたし','It’s me this time.','0 ooaaaii')
line(123.81,126.86,'そっちに行っても　いい？','Can I come over to your side?','0 oiiiemo 2.45 ii')
rest(126.9)
line(127.92,130.32,'わたしが　すり抜ける','Now I’m the one slipping through.','0 aaia .82 uiueu')
line(130.38,132.59,'すり抜ける　すり抜ける','Slipping through, slipping through.','0 uiueu 1.22 uiueu')
line(132.62,135.38,'世界のミュートをほどいて','I let the world come off mute.','0 eaio .73 muuoo 1.48 ooie')
line(135.44,137.76,'君まで　あと一歩','One more step and I’m there.','0 iimae 1.18 aoi_o')
line(137.78,140.91,'雨の中で　とん、とん、とん','Knock, knock, knock in the rain.','0 ameoaaee 1.68 omomom')
line(140.99,144.91,'ふたりの音が　重なった','Our two rhythms fall into one.','0 uaioooaa 1.89 aaaaaa')
rest(145)
line(148.43,151.13,'「おかえり」','“Welcome home.”','0 oaeiiiiii')
rest(151.2)
line(157.47,158.76,'……ただいま','…I’m home.','0 aaima')
rest(158.82)
line(164.18,165.35,'ラララ……','La la la…','0 aaaaa')
rest(165.4)
export const slip=rows
const hooks=[[39.22,55.72],[96.74,114],[127.92,145]]
export const chorus=t=>hooks.some(([a,b])=>t>=a&&t<b)
export function soloDrive(t){
  for(const [start,end] of hooks){
    if(t<start||t>=end)continue
    const x=Math.min(1,(t-start)/period,(end-t)/period)
    return .32+.16*x*x*(3-2*x)
  }
  return .32
}
export const marks=[[0,0],[9.98,1],[17.08,0],[23,1],[32.59,0],[36.15,2],[39.22,1],[40.07,2],[46.69,0],[49.08,1],[56.1,0],[61.07,1],[62.7,2],[67.64,1],[72.81,0],[79.5,1],[85.82,2],[89.08,0],[93.26,1],[96.74,0],[97.57,2],[104.15,1],[109.56,2],[114,0],[121.9,1],[128.74,2],[132.62,1],[135.44,0],[137.78,2],[142.88,1],[145,0],[148.43,2],[152,0],[157.47,1],[159.05,0]]
