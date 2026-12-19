import { readFileSync, readdirSync,createReadStream,statSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:http';
import { build } from 'esbuild';
import { OAuth2Client } from 'google-auth-library';

const root=path.resolve(import.meta.dirname,'../..');
const game=path.join(root,'prototypes/steroids-alpha'),server=path.join(game,'server');
const {outputFiles}=await build({stdin:{contents:"export * from './server/src/bank';export * from './sim/unlocks';export {TUNE} from './sim/tune';",resolveDir:game},bundle:true,platform:'node',format:'esm',write:false});
const B=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
/** A D1-shaped wrapper over node:sqlite, with every migration applied in order. */
function d1() {
  const db = new DatabaseSync(path.join(root,'../fleet-preview.sqlite'));
  const dir = path.join(server, 'migrations');
  if (!db.prepare('PRAGMA user_version').get().user_version) {
  db.exec('BEGIN');
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) db.exec(readFileSync(path.join(dir, f), 'utf8'));
  db.exec('PRAGMA user_version=1; COMMIT');
  }
  const stmt = (sql, args = []) => ({
    bind: (...v) => stmt(sql, v),
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => db.prepare(sql).run(...args),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
  });
  // D1 runs a batch as one transaction.
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    batch: async (list) => {
      db.exec('BEGIN');
      try {
        const out = [];
        for (const st of list) out.push(await st.run());
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

const db=d1(), dir=path.resolve(root,'../combat-fleet');
db.raw.exec('CREATE TABLE IF NOT EXISTS google_link (subject TEXT PRIMARY KEY, account TEXT UNIQUE NOT NULL REFERENCES accounts(id))');
const google=new OAuth2Client(), challenges=new Map();
const host='localhost:18940',origin='http://'+host;
createServer(async(req,res)=>{
  const json=(data,status=200)=>res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(data));
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Frame-Options','DENY');
  try{
    if(req.headers.host!==host || (req.headers.origin && req.headers.origin!==origin))return json({},403);
    const name=new URL(req.url,origin).pathname;
    const post=req.method==='POST';
    if(post && req.headers.origin!==origin)return json({},403);
    if(!post && req.method!=='GET')return json({},405);
    if(name==='/planets')return json({planets:{}});
    if(!name.startsWith('/account')){
      const file=name==='/'?path.join(import.meta.dirname,'index.html'):path.resolve(dir,'.'+name.replace(/^\/game-prototypes\//,'/'));
      if(name!=='/'&&(!file.startsWith(dir+path.sep)||!/^\/game-prototypes\/(assets\/|prototypes\/steroids-alpha\/)/.test(name)||!statSync(file,{throwIfNoEntry:false})?.isFile()))return json({},404);
      res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.mp3':'audio/mpeg','.wav':'audio/wav','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'})[path.extname(file)]||'application/octet-stream');
      return createReadStream(file).pipe(res);
    }
    let data='';
    for await(const chunk of req){data+=chunk;if(data.length>16384)return json({},413);}
    const body=JSON.parse(data||'{}');
    async function fresh(){
      const a=await B.createAccount(db);
      a.balance=await B.creditExtraction(db,a.secret,20000,crypto.randomUUID());
      return a;
    }
    if(name==='/account'&&post)return json(await fresh());
    if(name==='/account/recover'&&post){
      const a=await B.recoverAccount(db,body.code);
      return a?json(a):json({},404);
    }
    if(name==='/account/google'&&post){
      const client=process.env.GOOGLE_CLIENT_ID;
      if(!client)return json({},503);
      if(!body.credential){
        const nonce=crypto.randomUUID();
        challenges.set(nonce,Date.now()+180000);
        setTimeout(()=>challenges.delete(nonce),180000).unref();
        return json({client,nonce});
      }
      const expiry=challenges.get(body.nonce);
      challenges.delete(body.nonce);
      if(!expiry||Date.now()>expiry)return json({},401);
      const ticket=await google.verifyIdToken({idToken:body.credential,audience:client}).catch(()=>null);
      const user=ticket?.getPayload();
      if(!user?.sub||user.nonce!==body.nonce)return json({},401);
      const subject=await B.sha256(user.sub);
      const row=db.raw.prepare('SELECT account FROM google_link WHERE subject=?').get(subject);
      if(!row){
        const a=await fresh();
        db.raw.prepare('INSERT INTO google_link VALUES (?,?)').run(subject,await B.accountFor(db,a.secret));
        return json(a);
      }
      const secret=B.newSecret(),recovery=B.newRecoveryCode();
      db.raw.prepare('UPDATE accounts SET secret_hash=?, recovery_hash=? WHERE id=?').run(await B.sha256(secret),await B.sha256(recovery),row.account);
      return json({secret,recovery});
    }
    const secret=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1],id=await B.accountFor(db,secret);
    if(!id)return json({},401);
    if(name==='/account/buy'&&post){
      const item=B.unlockById(body.unlock);
      if(!item)return json({},400);
      const result=await B.buyUnlock(db,secret,item.id,owned=>{
        if(owned.includes(item.id))return 'owned';
        const price=B.unlockPrice(item,B.TUNE,owned);
        return price==null?null:{price};
      },body.expectedPrice,body.currency);
      return json(result);
    }
    if(name==='/account')return json({balance:await B.balanceOf(db,id),crystals:await B.crystalsOf(db,id),unlocks:await B.ownedUnlocks(db,id)});
    return json({},404);
  }catch{return json({error:'Invalid lab request'},400);}
}).listen(18940,'127.0.0.1',()=>console.log(origin));
