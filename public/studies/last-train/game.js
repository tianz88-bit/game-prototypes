const $ = s => document.querySelector(s);
const ctx = $('canvas').getContext('2d');
const assets = {};
const choices = $('#controls').innerHTML;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const routes = {
  tee: {name:'G.P. Tee', art:'tee', action:'Silent interval', line:'“Kill the scanner. Keep the lights on.”', cue:'Tee cuts the projector free. The gate rises.', next:'The driver sees six passengers and a green signal.', button:'Signal the driver', ending:'The train rolls past the patrol in silence.'},
  gemma: {name:'Gemma', art:'prism', action:'Prism breach', line:'“They can’t count us through this.”', cue:'Prism smoke blinds the scanner. The alarm trips.', next:'Red lights sweep the carriage. A patrol is closing on the rear door.', button:'Release the rear carriage', ending:'The empty rear carriage stays behind with the patrol.'}
};
let phase='opening', route=null, preview=null, start=performance.now(), now=start, boarded=0;
const elapsed=()=> (now-start)/1000;
const clamp=n=>Math.max(0,Math.min(1,n));
const ease=v=>{v=clamp(v);return v*v*(3-2*v)};
function setPhase(next){phase=next;start=performance.now()}
function rect(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(x,y,w,h)}
function ellipse(x,y,w,h,color){ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,w,h,0,0,2*Math.PI);ctx.fill()}
function stroke(points,color,width){ctx.beginPath();ctx.moveTo(...points[0]);for(const p of points.slice(1))ctx.lineTo(...p);ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke()}
function label(s,x,y,color,size=15){ctx.font='bold '+size+'px monospace';ctx.fillStyle=color;ctx.fillText(s,x,y)}
function image(key,...args){if(assets[key]?.naturalWidth)ctx.drawImage(assets[key],...args)}
function sprite(key,frame,x,y,w,h){let sw=key==='gemma'?192:320,sh=key==='gemma'?256:320;image(key,frame*sw,0,sw,sh,x,y,w,h)}
function passenger(x,y,index,walking){
  const stride=walking?Math.sin(now/125+index)*8:2;
  ctx.save();ctx.translate(x,y);ctx.scale(.8+index%3*.065,.8+index%3*.065);
  const coat=['#887a66','#54656f','#806659','#72776b','#53656f','#826f65'][index];
  ellipse(0,0,15,3,'#111b20aa');stroke([[-3,-25],[-4-stride,-12],[-5-stride,0]],'#16252c',5);stroke([[4,-25],[4+stride,-12],[5+stride,0]],'#202e34',5);
  rect(-7,-47,15,25,coat);stroke([[4,-43],[10,-31],[12+stride/2,-29]],coat,5);ellipse(0,-54,6,8,'#b19b89');ellipse(-1,-58,6,4,'#293337');ctx.restore()
}
function train(x,inside,alert){
  ctx.save();ctx.translate(x,inside?75:148);const w=inside?1100:400,h=inside?275:185;
  rect(0,0,w,h,'#384c52');rect(0,4,w,7,'#a5b9ac');rect(0,19,w,27,'#27393e');rect(0,h*.67,w,9,'#c58d4d');
  for(let i=0;i<(inside?12:5);i++){const wx=24+i*(inside?84:70);rect(wx,53,53,52,'#0d191e');rect(wx+3,55,47,46,alert?'#bf675f':'#aabdad');rect(wx+25,55,3,46,'#546666')}
  rect(16,47,61,h-50,'#0e1c22');rect(20,52,53,h-59,'#526669');rect(24,57,45,73,'#263b43');rect(73,47,4,h-49,'#ffcb77');label('07  /  LAST SERVICE',99,38,'#efcb8c',15);rect(0,h-5,w,5,'#829c97');ctx.restore()
}
function target(x,y,txt){ctx.save();ctx.strokeStyle='#ffdb88';ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y,24,0,Math.PI*2);ctx.stroke();label(txt,x-38,y-32,'#ffe4a1',15);ctx.restore()}
function yard(){
  const age=elapsed(), release=phase==='escape'?clamp((age-.5)/1.05):0;
  image('station',0,0,1120,480);train(806,false,false);rect(0,346,1120,8,'#536365');rect(0,355,1120,3,'#b39560');
  const lift=route==='tee'?ease(release):0;
  const gateBottom=phase==='opening'?105+ease(age/1.15)*122:227-lift*163;
  rect(581,47,17,300,'#384549');rect(697,47,14,300,'#39464a');rect(571,44,153,15,'#66777a');
  rect(600,59,95,Math.max(0,gateBottom-59),'#28343bee');for(let y=67;y<gateBottom-4;y+=13)rect(600,y,95,3,'#607075');
  rect(598,gateBottom-7,99,8,'#d8a354');label('C–07',608,86,'#d8d2ba');
  const drop=route==='tee'&&phase==='escape'?ease(age/.8)*215:0;
  ctx.save();ctx.translate(656,92+drop);ctx.rotate(drop*.002);rect(-17,-9,34,17,'#111b23');rect(-11,2,22,4,lift?'#47575d':'#f38375');ctx.restore();
  const moving=phase==='escape';let count=0;
  for(let i=0;i<6;i++){const p=moving?ease((age-1.3-i*.22)/2.7):0;if(p>=.995){count++;continue}passenger(93+i*40+(834-93-i*40)*p,344-i%2*4,i,moving&&p>0)}
  if(count!==boarded){boarded=count;$('#count').textContent=count+' / 6 aboard'}
  image('myuse',507,180+Math.sin(now/550)*2,107,154);
  if(lift<.95){ctx.save();ctx.globalAlpha=(1-lift)*.65;ctx.beginPath();ctx.ellipse(643,gateBottom+4,70,18,-.08,0,Math.PI*2);ctx.fillStyle='#a789ee55';ctx.fill();ctx.lineWidth=3;ctx.strokeStyle='#ceb5ff';ctx.stroke();stroke([[578,223],[601,gateBottom+7]],'#d7b5ff',2);ctx.restore()}
  const teeStrike=route==='tee'&&moving;
  sprite('tee-right',teeStrike?Math.min(5,Math.floor(age*7)):0,teeStrike?388+ease(age/.55)*168:383,teeStrike?177-Math.sin(clamp(age/.9)*Math.PI)*79:191,154,154);
  sprite('gemma',route==='gemma'&&moving?Math.min(13,Math.floor(age*14)):0,303,194,111,150);
  if(teeStrike&&age<.7)stroke([[551,160],[678,78]],'#e8faff',4);
  if(route==='gemma'&&moving){let p=clamp(age/.85);if(p<1)ellipse(371+275*p,240-115*Math.sin(p*Math.PI),7,7,'#f2ceff');else{ctx.save();ctx.globalAlpha=.68;for(let i=0;i<12;i++){let a=i*2.4,s=ease((age-.74)/.65);ellipse(646+Math.sin(a)*70*s,255+Math.cos(a)*41*s,48*s,32*s,i%2?'#b981e2':'#6ed1da')}ctx.restore()}}
  if(preview&&phase==='choice')target(preview==='tee'?656:646,preview==='tee'?92:260,preview==='tee'?'PROJECTOR':'SCANNER');
}
function carriage(){
  const alert=route==='gemma', departing=phase==='depart'||phase==='end', p=phase==='end'?1:departing?ease(elapsed()/2):0;
  image('station',0,0,1120,480);const shift=p*580;
  train(20+shift,true,alert);for(let i=0;i<6;i++)passenger(175+i*73+shift,330,i,false);
  if(alert){const tail=departing?0:shift;rect(-100+tail,318,218,16,'#5d6e74');for(let i=0;i<2;i++){passenger(62+i*35+tail,315,1,false);rect(56+i*35+tail,262,13,3,'#ff605f')}}
  label(alert?'REAR / SECURITY ALERT':'CAB / CLEAR SIGNAL',58,390,alert?'#ffa598':'#b9e3ba',22);
}
function stateText(k,h,p){$('#turn').textContent=k;$('#objective').textContent=h;$('#context').textContent=p}
function subtitle(t){$('.sub').textContent=t}
function button(text,fn){const b=document.createElement('button');b.textContent=text;b.onclick=fn;$('#controls').replaceChildren(b);b.focus({preventScroll:true})}
function startChoice(){
  setPhase('choice');subtitle('Myuse: “I can hold it here. Get them through.”');
  stateText('YOUR MOVE','Get everyone aboard.','Choose who opens a path for the six passengers.');
}
function commit(key){
  if(phase!=='choice')return;route=key;preview=null;setPhase('cut');const r=routes[key];$('#controls').replaceChildren();
  const cut=$('.cut');cut.querySelector('img').src='art/'+r.art+'.webp';cut.querySelector('img').alt=r.name;cut.querySelector('small').textContent=r.name;cut.querySelector('strong').textContent=r.action;cut.hidden=false;
  subtitle(r.line);stateText('AGENT ACTION',r.action,r.name+' takes the lead.');
}
function nextCar(){
  setPhase('car');$('#location').textContent='Last service / Carriage 02';const r=routes[route];
  stateText('CARRIAGE 02',route==='tee'?'A clear signal.':'The patrol caught up.',r.next);subtitle(route==='tee'?'Driver: “All six? Give me the signal.”':'Gemma: “Everyone’s up front. Uncouple the empty car!”');
  button(r.button,()=>{setPhase('depart');$('#controls').replaceChildren();subtitle(r.ending)});
}
function reset(){route=null;preview=null;boarded=0;$('#count').textContent='0 / 6 aboard';$('#alarm').textContent='Security unaware';$('#location').textContent='Platform 07 / East checkpoint';$('#controls').innerHTML=choices;stateText('CHECKPOINT','Get everyone aboard.','Myuse is holding the gate. Six passengers need a way past the scanner.');subtitle('Myuse catches the falling gate.');setPhase('opening');bind()}
function bind(){for(const b of document.querySelectorAll('[data-route]')){const key=b.dataset.route;b.onclick=()=>{if(phase==='opening')startChoice();commit(key)};b.onfocus=b.onmouseenter=()=>{preview=key;if(phase==='choice')subtitle(routes[key].line)};b.onblur=b.onmouseleave=()=>{preview=null;if(phase==='choice')subtitle('Myuse: “I can hold it here. Get them through.”')}}}
function tick(timestamp){
  now=timestamp;ctx.clearRect(0,0,1120,480);
  if(['car','depart','end'].includes(phase))carriage();else yard();
  if(phase==='opening'&&elapsed()>1.2)startChoice();
  if(phase==='cut'&&elapsed()>(reduced?.7:1.35)){setPhase('escape');$('.cut').hidden=true;subtitle(routes[route].cue);if(route==='gemma')$('#alarm').textContent='Security alerted'}
  if(phase==='escape'&&elapsed()>5.35)nextCar();
  if(phase==='depart'&&elapsed()>2){setPhase('end');stateText('END OF THE LINE','Six passengers safe.',routes[route].ending);button('Try the other route ↺',reset)}
  requestAnimationFrame(tick)
}
for(const key of ['station','myuse','tee-right','gemma','tee','prism']){assets[key]=new Image();assets[key].src='art/'+key+'.webp'}
Promise.all(Object.values(assets).map(im=>im.decode())).then(()=>{reset();requestAnimationFrame(tick)}).catch(()=>{subtitle('The platform art could not load. Reload to retry.');$('#controls').replaceChildren()});
