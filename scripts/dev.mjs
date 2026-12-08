import fs from 'node:fs/promises';
import {NetlifyDB} from '@netlify/database-dev';
import pg from 'pg';
import {createRealtimeAccess,createUnlimitedAccess} from '../server/access.mjs';
import {createAuth} from '../server/auth.mjs';
import {createQuota} from '../server/quota.mjs';
import {makeServer} from '../server/node.mjs';
const env={VIDU_API_KEY:process.env.VIDU_API_KEY||'',HEARTLINK_OWNER_ID:'local-test'};
if(process.argv.includes('--with-key')){
 process.stdout.write('Ready for API key on hidden stdin\n');process.stdin.setRawMode(true);process.stdin.resume();let key='';
 await new Promise(resolve=>process.stdin.on('data',chunk=>{for(const c of chunk.toString()){if(c==='\n'||c==='\r'){env.VIDU_API_KEY=key;resolve();return;}if(c==='\u0003')process.exit();key+=c;}}));process.stdin.setRawMode(false);process.stdin.pause();
}
const db=new NetlifyDB({directory:'.netlify/local-accounts',logger:()=>{}});const connectionString=await db.start();await db.applyMigrations('./netlify/database/migrations');const pool=new pg.Pool({connectionString,max:4});
const accounts=createAuth({pool,secret:'local-development-only-secret-000000000000000',baseURL:'http://127.0.0.1:4173',secure:false});
const server=makeServer({env,user:accounts.user,authRoute:accounts.route,quota:createQuota(pool),realtimeAccess:createRealtimeAccess(pool),unlimitedAccess:createUnlimitedAccess(pool),originFor:req=>'http://'+req.headers.host});
const api=server.listeners('request')[0];server.removeAllListeners('request');
server.on('request',async(req,res)=>{
 const path=new URL(req.url,'http://127.0.0.1:4173').pathname;
 if(path.startsWith('/api/'))return api(req,res);
 const allowed=['/','/index.html','/style.css','/app.mjs','/game.mjs','/live.mjs','/auth.mjs','/assets/aliyun-rtc-sdk.js'];
 if(!allowed.includes(path)&&!/^\/assets\/(male|female)[123](?:-v2)?\.jpg$/.test(path)){res.writeHead(404);res.end();return;}
 try{const name=path==='/'?'index.html':path.slice(1);const bytes=await fs.readFile(new URL('../dist/'+name,import.meta.url));res.writeHead(200,{'content-type':path.endsWith('.mjs')||path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.jpg')?'image/jpeg':'text/html','cache-control':'no-store'});res.end(bytes);}catch{res.writeHead(404);res.end();}
});
server.listen(4173,'127.0.0.1',()=>console.log('Local: http://127.0.0.1:4173'));
process.on('SIGINT',async()=>{await server.closeLiveSockets();server.close(async()=>{await pool.end();await db.stop();process.exit();});});
