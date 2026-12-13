import roxxy from './Roxxy.mp3?url'
import kimi from './Kimi.mp3?url'
import cid from './Cid.mp3?url'
import orbit from './Roxxy.bin?url'
import moon from './Kimi.bin?url'
import rush from './Cid.bin?url'

// Audio seconds, end of sung phrase, text and relative vowel onsets.
// Empty rows cut to an instrumental. T is the overhead rail camera.
function score(key,rows){
 return rows.map(([t,end=t,jp='',en='',v='',shot=key])=>[t,shot,jp,en,v,end])
}
const circle=[
 [63.7,68.32,'くるり　くるり　遠回り','Round and round, taking the long way.','0 uui 1.3 uui 2.6 ooomaai'],
 [68.42,73.97,'きみのまわりを　もう一周','One more orbit around you.','0 imioamaio 2.7 _ 3.4 moouiuu']
]
const gravity=score('R',[
 [0],[11.87,15.78,'ビルの屋上　午前二時','Two in the morning, up on the roof.','0 iuoiouoo 2.45 oeii'],
 [17.08,20.97,'落としたコインが宙で止まる','The coin I dropped stops in midair.','0 ooiaoiia 2.05 uuueomau'],
 [22.17,26.28,'表なら帰る　裏なら残る','Heads, I go home. Tails, I stay.','0 oomoeaaaeu 2.5 uaaaoou'],
 [26.62,31.2,'ねえ　いつまで待たせる気？','Hey, how long will you keep me waiting?','0 ee .8 _ 1.65 iumaeemaaaeuii'],
 [33.18,37.92,'指を鳴らせば　街ごと浮かぶ','One snap and the whole city floats.','0 uioaaema 2.55 maioouamu'],
 [38.02,42.24,'なのに　一歩も動けない','And here I am, stuck in place.','0 aoi 1.55 iomoo 2.93 uoeaii'],
 [43.68,46.76,'重力のせいにして','Blame it on gravity.','0 uuuouoeiiie'],
 [47.9,53.94,'もう少し　こっちへおいで','Come a little closer.','0 moouoi 2.55 oieoieeee'],
 [54.02,56.96,'あたしのせいにしていいよ','You can blame it on me.','0 aaioeiiieiio'],
 [57.61,62.97,'帰れなくなったらね','If you can’t make it home.','0 aeeauaaa 3.6 aaeee'],
 ...circle,[74.1],[83.69,88.7,'冷めたコーヒー　ふたつの影','Cold coffee. Two shadows.','0 ameaooii 2.65 uauoae'],
 [88.97,94.41,'足もとだけが先に触れた','Our feet touched first.','0 aimooaea 2.25 aiiueaaa'],
 [94.43,98.92,'何でもないよと笑ったら','I laughed it off, said it was nothing.','0 aemooaioo 2.65 aaaa'],
 [99.04,103.45,'星がひとつ　落っこちた','And a star fell out of the sky.','0 oiaioou 2.35 ooiaa'],
 [104.75,108.7,'ほんの一秒　力を抜いた','For one second, I let go.','0 ooiooo 1.7 iaaouia'],
 [109.26,112.47,'コインが鳴った','The coin rang out.','0 oiaaaaa'],
 [112.79,115.59,'見ないでよ','Don’t look!','0 miaieooo'],
 [115.64,119.4,'重力のせいにして','Blame it on gravity.','0 uuuouoeiiie'],
 [119.58,125.6,'今夜だけ　そばにいて','Just tonight, stay beside me.','0 oaae 2.52 omaiieeee'],
 [125.95,129.4,'あたしのせいにしていいよ','You can blame it on me.','0 aaioeiiieiio'],
 [129.44,134.63,'朝が来なかったらね','If morning never comes.','0 aaaiaaa 3.55 aaeee'],
 ...circle.map(([a,b,...line])=>[a+71.69,b+71.69,...line]),[146.8],
 [152.1,155.85,'裏だよ　たぶんね','Tails. Probably.','0 uaao 1.53 _ 2.36 amuue'],[156]
])
const water=score('K',[
 [0,0,'','','','T'],[5.4],
 [12.24,16.78,'終電の窓に　わたしがふたり','Two of me in the last train’s window.','0 uueomaoi 2.55 aaiauai'],
 [17.51,22.1,'トンネルごとに　ひとりずつ増える','Another one appears with every tunnel.','0 oeuoooi 2.4 ioiuuueu'],
 [22.99,27.59,'みんな同じに　髪を直して','We all fix our hair the same way.','0 miaoaii 2.41 amioaoie'],
 [27.69,32.78,'ひとりだけまだ　手を振っている','Only one of us is still waving.','0 ioiaemaa 2.56 eoueiu'],
 [33.5,40.31,'あの子はどこで降りたかったの','Where did she want to get off?','0 aooaooe 2.5 oiaaaaaooo'],[40.45],
 [42.96,48.09,'月はひとつ　川には千の月','One moon above, a thousand in the river.','0 uiaiou 2.14 aaiaeoouii'],
 [48.21,53.41,'揺れるたびに　違う顔をする','Each ripple wears a different face.','0 ueuaii 2.38 iauaoouuu'],
 [53.53,58.68,'どれかひとつ　選べと言うなら','If I have to choose just one,','0 oeaiou 2.32 eaeoiuaaa'],
 [58.86,65.84,'手を振るあの子を　迎えに行こう','I’ll go back for the one who waved.','0 eouuaooo 2.77 muaeiiooo'],
 [67.05],[73,73,'','','','T'],[78.5],
 [85.95,90.98,'切符の裏に　小さな文字で','Tiny letters on the back of a ticket.','0 iuouai 2.72 iiaamoie'],
 [91.19,96.1,'行ってみたいと書いた　海の駅','I wrote of a seaside stop I wanted to see.','0 iemiaioaia 3.17 umioei'],
 [96.36,101.39,'誰かの願い　叶えるたびに','Every time I granted someone’s wish,','0 aeaoeai 2.45 aaeuaii'],
 [101.59,108.93,'自分の文字を忘れていたの','I forgot a little more of my own handwriting.','0 iumomoio 2.05 aueeiaooo'],
 [109.08,113.88,'次で降ります','“I’m getting off at the next stop.”','0 uieooimau'],
 [114.03,126.42,'わたしの声がした','It was my own voice.','0 aaio 1.85 oea 3.95 iaaaaaaaa'],[126.55],
 [127.77,132.94,'月はひとつ　川には千の月','One moon above, a thousand in the river.','0 uiaiou 2.14 aaiaeoouii'],
 [133.01,138.21,'揺れるたびに　違う夢を見る','Each ripple dreams a different dream.','0 ueuaii 2.38 iauumeomiu'],
 [138.31,143.6,'どれもわたし　そう言えた夜に','The night I could say “They’re all me,”','0 oemoaai 2.31 oooieaoui'],
 [143.73,150.35,'千の手のひらが　さよならをした','A thousand hands waved goodbye.','0 eoeoiaa 2.55 aoaaoiaaaaa'],
 [154.21,162.86,'窓の向こうに　海が見える','Through the window, I can see the sea.','0 maaomuooi 3.83 umia 5.66 mieeuuuu'],[163],[169,169,'','','','T'],[174.5]
])
const dash=[
 [39.02,41.78,'一拍早い　この心臓','My heart’s a beat ahead.','0 imauaaai 1.53 ooiooo'],
 [41.85,44.64,'合図を待てずに飛び出した','I took off before the signal.','0 aiuomaeui 1.54 oimiaia'],
 [44.73,47.81,'転んだ跡もスタートライン','Even my skid marks are starting lines.','0 ooaaomo 1.48 uaaaoai'],
 [47.9,50.54,'ほら　ほら　追いついてみな','Come on, come on, try to catch me!','0 oa .68 oa 1.41 oiuiemia'],
 [50.63,53.39,'一拍早い　そのぶんだけ','One beat ahead, and in that beat,','0 imauaaai 1.45 oomuae']
]
const early=score('D',[
 [0],[.2,1.43,'いち、に、さん…','One, two, three…','0 ii .49 i .85 aa'],[3.77,4.73,'もう行くよ！','I’m going!','0 moouiuo'],[4.8],[9,9,'','','','T'],[13.3],
 [16.35,19.05,'高架下　白いライン','A white line under the tracks.','0 ooaia 1.24 ioiai'],
 [19.13,22.04,'昨日のあたしが引いた線','Yesterday’s me drew it.','0 ioouoaaia 1.61 iiae'],
 [22.16,24.82,'ほどけた靴ひも結ぶ間に','While I tie my laces,','0 ooeauuimo 1.53 muumuaiai'],
 [24.83,27.8,'青が点滅　あと三秒','Green starts flashing. Three seconds left.','0 aoaemeu 1.5 aoamooo'],
 [28.05,33.97,'勝てっこないって　誰の声？','“No way you’ll win.” Whose voice was that?','0 aeoaie 2.85 aeooeee'],
 [34,37.77,'ああ　あたしか','Oh. Mine.','0 aa .98 aaiaa'],...dash,
 [53.46,59.38,'君の明日を見てくるよ','I’ll run ahead and see your tomorrow.','0 imioaiao 1.65 mieuuoooo'],[59.55],
 [65.55,68.33,'自販機の下　百円玉','A coin beneath the vending machine.','0 iaioia 1.53 iaueama'],
 [68.4,71.12,'しゃがんだ途端に泣けてきた','I crouched down and the tears came.','0 aaaoai 1.44 aeeia'],
 [71.24,74.08,'負けた夜だけやけに優しい','It’s so kind on nights I lose.','0 maeaouae 1.43 aeiaaii'],
 [74.16,77.37,'缶のココアが熱すぎる','This can of cocoa burns my hands.','0 aoooaa 1.48 auuiu'],
 [78.12,83.15,'ほんとはね　足が震えてる','Truth is, my legs are shaking.','0 ooae 2.38 aiauueeu'],
 [83.22,89.6,'だから先に地面を蹴る','That’s why I push off first.','0 aaaaii 2.36 imeoeuuu'],[89.8],
 ...dash.map(([a,b,...line])=>[a+52.1,b+52.1,...line]),
 [105.61,111.58,'君の隣で待ってるよ','I’ll wait right there beside you.','0 imiooaie 1.75 maeuoooo'],[111.8],
 [115.04,117.84,'いち、に…せーの！','One, two… together!','0 ii .84 i 1.65 eeeo'],[117.93],[123,123,'','','','T'],[126.3]
])
export const shows={
 R:{id:5,number:'04',title:'重力のせい · Blame Gravity',color:'#ff7c9e',audio:roxxy,env:orbit,lyrics:gravity,beat:60/93.45,stops:[0,11.87,33.18,43.68,63.7,74,83.69,104.75,115.64,135.39,152.1],hot:t=>t>=43&&t<74||t>=115.92&&t<146},
 K:{id:6,number:'05',title:'月の数え方 · How to Count Moons',color:'#92bcff',audio:kimi,env:moon,lyrics:water,beat:60/90.55,stops:[0,12.24,33.5,42.96,67,85.95,109.08,127.77,154.21,163],hot:t=>t>=44&&t<67||t>=118&&t<150},
 D:{id:7,number:'06',title:'一拍早い · One Beat Early',color:'#52f6ff',audio:cid,env:rush,lyrics:early,beat:60/165.45,stops:[0,3.77,16.35,28.05,39.02,59.55,65.55,78.12,91.12,115.04],hot:t=>t>=38.5&&t<59.5||t>=90.7&&t<112}
}
