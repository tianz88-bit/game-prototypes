// Staging test console (BRIEF 9, 13): a minimal page served by the Worker on dev/staging only, so a
// human can run every acceptance path solo. A test harness, not the game client.
export const CONSOLE_HTML = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Prospectors staging console</title>
<style>
*{box-sizing:border-box}body{margin:0;font:13px/1.4 system-ui,sans-serif;background:#16181d;color:#e4e6eb}
#stamp{position:fixed;top:2px;left:4px;font-size:9px;color:#555;z-index:9}
header{padding:16px 12px 8px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;border-bottom:1px solid #2a2d35}
h1{font-size:15px;margin:0 12px 0 0}h2{font-size:13px;margin:0 0 6px;color:#9aa4b8;text-transform:uppercase;letter-spacing:.05em}
main{display:grid;grid-template-columns:repeat(auto-fit,minmax(330px,1fr));gap:10px;padding:10px}
section{background:#1e2128;border:1px solid #2a2d35;border-radius:6px;padding:10px;min-width:0}
button,select,input,textarea{font:inherit;background:#2b2f38;color:#e4e6eb;border:1px solid #3a3f4b;border-radius:4px;padding:4px 8px}
button{cursor:pointer}button:hover{background:#363b46}textarea{width:100%;min-height:90px;font-family:ui-monospace,monospace;font-size:12px}
.row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:4px 0}.muted{color:#8a90a0}
.grid{display:grid;gap:2px;margin:6px 0}.cell{aspect-ratio:1;border-radius:3px;display:flex;align-items:center;justify-content:center;font-size:11px;cursor:pointer;user-select:none}
pre{white-space:pre-wrap;word-break:break-word;font-size:11px;max-height:320px;overflow:auto;background:#121418;padding:6px;border-radius:4px;margin:4px 0}
table{border-collapse:collapse;width:100%}td{padding:2px 4px;border-bottom:1px solid #2a2d35;vertical-align:top}
.ok{color:#7bd88f}.err{color:#ff7a7a}
</style></head><body>
<div id="stamp"></div>
<header><h1>Prospectors staging</h1>
<button onclick="api('POST','/staging/seed').then(r=>log(r))">Seed test data</button>
<select id="who"><option>test_l1</option><option>test_l5</option><option>test_l10</option><option>test_def_l5</option><option>test_admin</option></select>
<button onclick="loginTest()">Log in as test account</button><button onclick="newGuest()">New guest</button>
<span id="me" class="muted"></span></header>
<main>
<section><h2>Player</h2><div id="player" class="muted">Not signed in.</div>
<div class="row"><button onclick="loadState()">Load state (login tick)</button><button onclick="api('GET','/auth/export').then(log)">Export</button></div>
<div class="row"><input id="handle" placeholder="new handle" size="12"><button onclick="act('/player/handle',{handle:val('handle')})">Change handle</button></div>
<div class="row"><input id="upsub" placeholder="dev subject" size="12"><button onclick="upgradeDev()">Upgrade (dev provider)</button><input id="email" placeholder="email" size="14"><button onclick="upgradeEmail()">Upgrade (email link)</button></div></section>
<section><h2>Dig</h2><div class="row"><select id="board"></select><select id="tool"></select><button onclick="doRoll()">Roll</button></div>
<div id="boardgrid" class="grid"></div><div class="muted">Tap a revealed treasure (gold) to collect it.</div><pre id="lastroll"></pre></section>
<section><h2>Base</h2><div class="row"><select id="ttype"><option>excavate</option><option>workshop</option><option>vault</option><option>market</option><option>pedestal</option><option>guardhouse</option></select><span class="muted">Tap empty: unlock. Tap tile: upgrade.</span></div>
<div id="basegrid" class="grid"></div><div id="guards"></div></section>
<section><h2>Timers</h2><div id="timers" class="muted">-</div></section>
<section><h2>Mail</h2><div class="row"><button onclick="loadMail()">Refresh</button></div><div id="mail" class="muted">-</div></section>
<section><h2>Raids</h2><div class="row"><button onclick="loadTargets()">Targets</button><button onclick="staging('spawn-target').then(loadTargets)">Spawn target</button><button onclick="staging('raid-me').then(()=>{loadState();loadMail()})">Get raided now</button><button onclick="staging('clear-cooldowns')">Clear cooldowns</button><button onclick="api('GET','/raids/history').then(log)">History</button></div><div id="targets"></div></section>
<section><h2>Shop</h2><div class="row"><button onclick="loadShop()">Refresh</button></div><div id="shop"></div></section>
<section><h2>Test paths</h2>
<div class="row"><button onclick="staging('tokens',{refresh_tokens:0})">Tokens = 0</button><button onclick="staging('tokens',{pity_score:99})">Pity = max</button><input id="gitem" value="gold" size="10"><input id="gqty" value="1000" size="5"><button onclick="staging('grant',{item:val('gitem'),qty:+val('gqty')})">Grant</button></div>
<div class="row"><button onclick="staging('offline',{hours:12})">Away 12h</button><button onclick="staging('set-save-schema')">Make save schema v1</button><button onclick="race()">Race two saves</button><button onclick="replay()">Replay last roll id</button><button onclick="staging('reset')">Reset my account</button></div></section>
<section><h2>Admin (test_admin)</h2><div class="row"><button onclick="loadConfigRows()">Load config</button><select id="ckey" onchange="pickKey()"></select></div>
<textarea id="cval"></textarea><div class="row">rollout %<input id="cpct" value="0" size="3"><button onclick="saveConfig()">Save config</button><button onclick="api('GET','/admin/players').then(log)">Players</button><button onclick="api('GET','/admin/events').then(log)">Events</button><button onclick="api('GET','/status').then(log)">Status</button></div></section>
<section style="grid-column:1/-1"><h2>Log</h2><pre id="log"></pre></section>
</main>
<script>
let S={tok:localStorage.getItem('pros_tok'),state:null,cfg:{},rows:[],lastRoll:null};
const $=id=>document.getElementById(id), val=id=>$(id).value;
const rid=()=>'c_'+crypto.randomUUID().replace(/-/g,'');
function log(x){$('log').textContent=JSON.stringify(x,null,1).slice(0,6000)+'\\n---\\n'+$('log').textContent.slice(0,20000);return x}
async function api(m,p,b){const r=await fetch(p,{method:m,headers:{'Content-Type':'application/json','X-Client-Version':'0.1.0','X-Platform':'web',...(S.tok?{Authorization:'Bearer '+S.tok}:{})},body:b?JSON.stringify(b):undefined});const j=await r.json();if(!j.ok)log({status:r.status,...j.error,state:j.error.state?'(fresh state attached)':undefined});if(j.error&&j.error.state){S.state=j.error.state;render()}return j}
const ready=()=>{if(S.state)return true;log('Sign in and wait for the state to load first.');return false};
async function act(p,b){if(!ready())return{ok:false};const r=await api('POST',p,{...b,request_id:rid(),expected_version:S.state?S.state.state_version:0});if(r.ok){log(r.data);await loadState(true)}return r}
async function staging(a,b){if(!ready())return{ok:false};const r=await api('POST','/staging/'+a,b||{});if(r.ok){log(r.data);await loadState(true)}return r}
function setTok(t,h){S.tok=t;localStorage.setItem('pros_tok',t);$('me').textContent=h||'';}
async function loginTest(){S.state=null;const r=await api('POST','/staging/login',{handle:val('who')});if(r.ok){setTok(r.data.access_token,r.data.handle);await loadState()}}
async function newGuest(){S.state=null;const r=await api('POST','/auth/guest',{device_id:'console'});if(r.ok){setTok(r.data.access_token,'guest');loadState()}}
async function upgradeDev(){const r=await api('POST','/auth/upgrade',{provider:'dev',subject:val('upsub')});log(r);loadState(true)}
async function upgradeEmail(){const r=await api('POST','/auth/upgrade',{provider:'email',email:val('email')});log(r);if(r.ok&&r.data.dev_link_token){const c=await api('POST','/auth/email/confirm',{token:r.data.dev_link_token,device_id:'console'});log(c);if(c.ok)setTok(c.data.access_token,'registered');loadState(true)}}
async function loadState(quiet){const r=await api('GET','/player/state');if(!r.ok)return;S.state=r.data;if(!quiet||r.data.idle_summary)log({idle_summary:r.data.idle_summary,tokens_granted:r.data.tokens_granted,upkeep:r.data.upkeep,migrated_from:r.data.migrated_from});render()}
function render(){const s=S.state;if(!s)return;$('me').textContent=(s.account.handle||'')+(s.account.registered?' (registered)':' (guest)');
$('player').innerHTML='Level '+s.player.level+' / xp '+s.player.xp+' / v'+s.state_version+' / save schema '+s.player.schema_version+'<br>'+Object.entries(s.currencies).map(([k,v])=>k+': '+v+(s.caps[k]!==undefined?' / '+s.caps[k]:'')).join(' &middot; ')+'<br>Dig tokens '+(s.tokens?s.tokens.refresh_tokens+'/'+s.tokens.max+' &middot; pity '+s.tokens.pity+'/'+s.tokens.pity_threshold:'-')+'<br>Items: '+s.inventory.map(i=>i.item_id+' x'+i.qty).join(', ');
const bs=$('board'),cur=bs.value;bs.innerHTML=s.boards.map(b=>'<option value="'+b.board_id+'">World '+b.world_id+' board '+(b.board_index+1)+' ('+b.hp_remaining+' hp)</option>').join('');if(cur)bs.value=cur;if(!bs.value&&s.boards[0])bs.value=s.boards[0].board_id;
$('tool').innerHTML=s.tools.map(t=>'<option value="'+t.tool_id+'">'+t.name+' ('+t.dice_min+'-'+t.dice_max+' dice)</option>').join('');drawBoard();drawBase();drawTimers()}
function drawBoard(){if(!S.state)return;const b=S.state.boards.find(x=>x.board_id===val('board'));const g=$('boardgrid');if(!b){g.innerHTML='<span class=muted>No active board</span>';return}g.style.gridTemplateColumns='repeat('+b.width+',1fr)';
g.innerHTML=b.cells.map((c,i)=>{const t=b.treasures.find(t=>t.cell===i);const bg=c.hp>0?'hsl(30,25%,'+(45-c.hp*6)+'%)':(t?(t.collected?'#3a4a3a':'#d4a017'):'#24272e');return '<div class="cell" style="background:'+bg+'" '+(t&&!t.collected?'onclick="collectT(\\''+t.id+'\\')"':'')+'>'+(c.hp>0?c.hp:(t?(t.collected?'ok':'$'):''))+'</div>'}).join('')}
async function doRoll(){if(!ready())return;const id=rid();S.lastRoll={board_id:val('board'),tool:val('tool'),request_id:id,expected_version:S.state.state_version};const r=await api('POST','/dig/roll',S.lastRoll);if(r.ok){$('lastroll').textContent=r.data.faces.map(f=>f.face+(f.damage?'('+f.damage+')':'')).join(' ')+(r.data.treasures_revealed.length?'  revealed '+r.data.treasures_revealed.length:'')+(r.data.board_cleared?'  CLEARED':'');await loadState(true)}}
async function replay(){if(!S.lastRoll)return log('roll first');const r=await api('POST','/dig/roll',S.lastRoll);log({replayed:r.data&&r.data.replayed,same_seed:r.data&&r.data.seed,result:r.data})}
function collectT(t){act('/dig/collect',{board_id:val('board'),treasure_id:t})}
function drawBase(){const s=S.state,g=$('basegrid'),w=8,h=8;g.style.gridTemplateColumns='repeat('+w+',1fr)';const col={excavate:'#8a5a2b',workshop:'#3d6c8f',vault:'#8f7a2b',market:'#4f8f3d',pedestal:'#7a3d8f',guardhouse:'#8f3d3d'};let html='';
for(let y=0;y<h;y++)for(let x=0;x<w;x++){const t=s.tiles.find(t=>t.x===x&&t.y===y);html+=t?'<div class="cell" title="'+t.type+'" style="background:'+col[t.type]+'" onclick="act(\\'/base/tile/upgrade\\',{tile_id:\\''+t.tile_id+'\\'})">'+t.type[0].toUpperCase()+t.level+'</div>':'<div class="cell" style="background:#24272e" onclick="act(\\'/base/tile/unlock\\',{x:'+x+',y:'+y+',type:val(\\'ttype\\')})"></div>'}g.innerHTML=html;
const gh=s.tiles.filter(t=>t.type==='guardhouse');$('guards').innerHTML=s.guards.map(gd=>'<div class=row>Guard str '+gd.strength+' upkeep '+gd.upkeep_cost+' '+(gd.active?'active':'stood down')+(gd.tile_id?' (posted)':'')+(gh[0]?' <button onclick="act(\\'/base/tile/guard\\',{tile_id:\\''+gh[0].tile_id+'\\',guard_id:\\''+gd.guard_id+'\\'})">Post</button>':'')+'</div>').join('')}
function drawTimers(){const s=S.state,now=Date.now();$('timers').innerHTML='<table>'+s.timers.map(t=>{const left=Math.max(0,Math.round((t.ends_at-now)/1000));return '<tr><td>'+t.kind+(t.payload.chest?' '+t.payload.chest:'')+'</td><td>'+(left?left+'s':'ready')+'</td><td>'+(t.kind!=='upkeep'?'<button onclick="act(\\'/timers/claim\\',{timer_id:\\''+t.timer_id+'\\'})">Claim</button>':'')+'<button onclick="staging(\\'fast-forward\\',{timer_id:\\''+t.timer_id+'\\'})">FF</button>'+(t.kind==='raid_penalty'?'<button onclick="act(\\'/potions/use\\',{potion:\\'dispel\\',timer_id:\\''+t.timer_id+'\\'})">Dispel</button>':'<button onclick="act(\\'/potions/use\\',{potion:\\'haste\\',timer_id:\\''+t.timer_id+'\\'})">Haste</button><button onclick="act(\\'/potions/use\\',{potion:\\'instant\\',timer_id:\\''+t.timer_id+'\\'})">Instant</button>')+'</td></tr>'}).join('')+'</table>'}
setInterval(()=>{if(S.state)drawTimers()},1000);
async function loadMail(){const r=await api('GET','/mail');if(!r.ok)return;$('mail').innerHTML=(r.data.announcements.map(a=>'<div><b>'+a.title+'</b> '+a.body+'</div>').join(''))+r.data.mail.map(m=>'<div class=row>'+(m.read_at?'':'<b>new</b> ')+m.kind+' <span class=muted>'+JSON.stringify(m.payload)+'</span> <button onclick="api(\\'POST\\',\\'/mail/read\\',{mail_id:\\''+m.mail_id+'\\'}).then(loadMail)">Read</button></div>').join('')}
async function loadTargets(){const r=await api('GET','/raids/targets');if(!r.ok)return;$('targets').innerHTML=r.data.targets.map(t=>'<div class=row>'+t.handle+' L'+t.level+' <button onclick="raid(\\''+t.defender_id+'\\')">Raid</button></div>').join('')||'<span class=muted>No targets in band</span>'}
async function raid(d){const s=await act('/raids/start',{defender_id:d});if(!s.ok)return;const tiles=s.data.snapshot.tiles.slice(0,s.data.max_actions).map(t=>({tile_id:t.tile_id}));await act('/raids/resolve',{raid_id:s.data.raid_id,actions:tiles})}
async function loadShop(){const r=await api('GET','/shop');if(!r.ok)return;$('shop').innerHTML=r.data.offers.map(o=>'<div class=row>'+o.item_id+' <span class=muted>'+o.price.amount+' '+o.price.currency+'</span> <button onclick="act(\\'/shop/buy\\',{item_id:\\''+o.item_id+'\\'})">Buy</button></div>').join('')}
async function race(){if(!ready())return;const v=S.state.state_version;const b=k=>api('POST','/player/state',{settings:{race:k},request_id:rid(),expected_version:v});const [a,c]=await Promise.all([b('A'),b('B')]);log({first:a.ok?'saved':a.error.code,second:c.ok?'saved':c.error.code});loadState(true)}
async function loadConfigRows(){const r=await api('GET','/admin/config');if(!r.ok)return;S.rows=r.data.config;$('ckey').innerHTML=S.rows.map(x=>'<option>'+x.key+'</option>').join('');pickKey()}
function pickKey(){const row=S.rows.find(x=>x.key===val('ckey'));if(row){$('cval').value=JSON.stringify(JSON.parse(row.value),null,1);$('cpct').value=row.rollout_pct}}
async function saveConfig(){let v;try{v=JSON.parse(val('cval'))}catch(e){return log('invalid JSON')}const pct=+val('cpct');const r=await api('POST','/admin/config',pct>0?{key:val('ckey'),value:S.rows.find(x=>x.key===val('ckey')).value?JSON.parse(S.rows.find(x=>x.key===val('ckey')).value):v,rollout_value:v,rollout_pct:pct}:{key:val('ckey'),value:v});log(r);loadConfigRows()}
fetch('/health').then(r=>r.json()).then(j=>{$('stamp').textContent=j.data.deploy_version+' '+j.data.environment});
if(S.tok)loadState();
</script></body></html>`;
