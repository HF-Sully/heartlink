import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import fs from 'node:fs/promises';
import {NetlifyDB} from '@netlify/database-dev';
import pg from 'pg';
import {createAuth} from '../server/auth.mjs';
import {createQuota} from '../server/quota.mjs';
import {createRealtimeAccess,createUnlimitedAccess} from '../server/access.mjs';
import {makeServer} from '../server/node.mjs';
test('numeric-username account keeps its password and ID after phone linkage',async()=>{
 const db=new NetlifyDB({logger:()=>{}}),connectionString=await db.start(),pool=new pg.Pool({connectionString,max:2});let server;
 try{await db.applyMigrations('./netlify/database/migrations');await pool.query("INSERT INTO heartlink_realtime_allowlist(kind,identifier,unlimited) VALUES ('phone',$1,true),('email',$2,true)",['+8613900000001','allowlisted@example.com']);const base='http://127.0.0.1:4192';const accounts=createAuth({pool,secret:'legacy-test-only-secret-000000000000000000',baseURL:base,secure:false});
 server=makeServer({env:{VIDU_API_KEY:'test-only'},user:accounts.user,authRoute:accounts.route,quota:createQuota(pool),realtimeAccess:createRealtimeAccess(pool),unlimitedAccess:createUnlimitedAccess(pool),originFor:()=>base});server.listen(4192,'127.0.0.1');await once(server,'listening');
 const request=(path,body,cookie)=>fetch(base+path,{method:body?'POST':'GET',headers:{Origin:base,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});const password='Legacy-isolated-password-2026!';
 const r=await request('/api/auth/sign-up/email',{username:'13900000001',email:'13900000001@accounts.heartlink.invalid',name:'old',password});assert.equal(r.status,200);const old=(await r.json()).user;
 // Recreate the pre-migration situation only in isolated Postgres, then exercise the exact DML.
 await pool.query(await fs.readFile('tests/fixtures/link-legacy-phone.sql','utf8'));
 const login=await request('/api/auth/sign-in/phone-number',{phoneNumber:'+8613900000001',password});assert.equal(login.status,200,JSON.stringify(await login.clone().json()));assert.equal((await login.json()).user.id,old.id);
 const cookie=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');const me=await(await request('/api/me',null,cookie)).json();assert.equal(me.user.id,old.id);assert.equal(me.realtimeAllowed,true);assert.equal(me.quota.unlimited,true);assert.equal(me.quota.sessionSeconds,1200);assert.equal(me.quota.remainingSessions,null);
 assert.equal((await request('/api/auth/sign-in/username',{username:'13900000001',password})).status,200);assert.equal(Number((await pool.query('SELECT count(*) FROM heartlink_user')).rows[0].count),1);
 }finally{if(server){await server.closeLiveSockets();await new Promise(r=>server.close(r));}await pool.end();await db.stop();}
});
