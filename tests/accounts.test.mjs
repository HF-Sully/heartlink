import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import fs from 'node:fs/promises';
import {NetlifyDB} from '@netlify/database-dev';
import pg from 'pg';
import {createAuth} from '../server/auth.mjs';
import {createQuota} from '../server/quota.mjs';
import {makeServer} from '../server/node.mjs';
import {WebSocket,WebSocketServer} from 'ws';

// Real authentication and cookies. CI uses pooled Postgres for database concurrency;
// the single-backend PGlite fallback must serialize pooled transactions.
test('accounts isolate sessions and enforce atomic, persistent live quotas',async()=>{
 const external=process.env.HEARTLINK_TEST_DATABASE_URL;
 const db=external?null:new NetlifyDB({logger:()=>{}});
 const schema=external?'heartlink_test_'+crypto.randomUUID().replaceAll('-',''):null;
 const connectionString=external||await db.start();
 const pool=new pg.Pool({connectionString,max:external?4:1,...(schema?{options:'-c search_path='+schema}:{})});let server,upstream;
 try{
  if(schema){
   await pool.query('CREATE SCHEMA '+schema);
   for(const file of (await fs.readdir('./netlify/database/migrations')).filter(n=>n.endsWith('.sql')).sort())await pool.query(await fs.readFile('./netlify/database/migrations/'+file,'utf8'));
  }else await db.applyMigrations('./netlify/database/migrations');
  const base='http://127.0.0.1:4189';const accounts=createAuth({pool,secret:'isolated-test-auth-secret-000000000000000',baseURL:base,secure:false});
  const quota=createQuota(pool,{dailySessions:2,sessionSeconds:10,siteDailySeconds:40,maxConcurrent:2});
  upstream=new WebSocketServer({port:0,host:'127.0.0.1'});await once(upstream,'listening');
  let providerMessages=[];upstream.on('connection',ws=>ws.on('message',b=>{const m=JSON.parse(b.toString());providerMessages.push(m);if(m.type===1)ws.send(JSON.stringify({type:2,payload:{conn_init_ack:{success:true}}}));}));
  server=makeServer({env:{VIDU_API_KEY:'test-only'},user:accounts.user,authRoute:accounts.route,quota,originFor:()=>base,urlFor:()=>`ws://127.0.0.1:${upstream.address().port}`,create:async()=>Response.json({live:{id:'12345'},rtc:{}})});server.listen(4189,'127.0.0.1');await once(server,'listening');
  async function request(path,body,cookie){return fetch(base+path,{method:body?'POST':'GET',headers:{Origin:base,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});}
  assert.equal((await request('/api/me')).status,401);
  const password='Isolated-test-password-93!';
  const a=await request('/api/auth/sign-up/email',{username:'alice',name:'alice',email:'alice@accounts.heartlink.invalid',password});assert.equal(a.status,200,JSON.stringify(await a.clone().json()));const ca=a.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');const ua=(await a.json()).user;
  const b=await request('/api/auth/sign-up/email',{username:'bob',name:'bob',email:'bob@accounts.heartlink.invalid',password});assert.equal(b.status,200,JSON.stringify(await b.clone().json()));const cb=b.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');const ub=(await b.json()).user;
  const duplicate=await request('/api/auth/sign-up/email',{username:'alice',name:'alice',email:'alice@accounts.heartlink.invalid',password});assert.ok(duplicate.status>=400);
  assert.ok((await request('/api/auth/sign-in/username',{username:'alice',password:'incorrect-password'})).status>=400);
  assert.equal((await request('/api/auth/sign-in/username',{username:'ALICE',password})).status,200);
  assert.equal((await(await request('/api/me',null,ca)).json()).user.id,ua.id);assert.equal((await(await request('/api/me',null,cb)).json()).user.id,ub.id);
  assert.equal((await request('/api/auth/request-password-reset',{email:'alice@accounts.heartlink.invalid'})).status,404);
  const concurrent=await Promise.allSettled([quota.reserve(ua.id),quota.reserve(ua.id)]);assert.equal(concurrent.filter(r=>r.status==='fulfilled').length,1);const r=concurrent.find(r=>r.status==='fulfilled').value;
  await quota.release(r.id,ua.id);await quota.release(r.id,ua.id);assert.equal((await quota.status(ua.id)).remainingSessions,2);
  const liveResponse=await request('/api/live',{},ca);const live=await liveResponse.json();assert.equal(live.durationSeconds,10);assert.equal(live.quota.remainingSessions,1);
  assert.equal((await request('/api/stop',{session:live.session},cb)).status,403);
  const invalid=new WebSocket(base.replace('http:','ws:')+'/ws/live?session='+live.session,{headers:{Cookie:cb,Origin:base}});await assert.rejects(once(invalid,'open'),/403/);
  const ws=new WebSocket(base.replace('http:','ws:')+'/ws/live?session='+live.session,{headers:{Cookie:ca,Origin:base}});await once(ws,'open');ws.send(JSON.stringify({type:1,payload:{conn_init:{version:1}}}));await once(ws,'message');
  const replay=new WebSocket(base.replace('http:','ws:')+'/ws/live?session='+live.session,{headers:{Cookie:ca,Origin:base}});await assert.rejects(once(replay,'open'),/403/);
  ws.close();await once(ws,'close');await new Promise(r=>setTimeout(r,80));assert.equal(providerMessages.at(-1).type,5);
  const second=await quota.reserve(ua.id);await quota.activate(second.id,ua.id,'second');await quota.finish(second.id,ua.id);await assert.rejects(quota.reserve(ua.id),/次数已用完/);
  const one=await quota.reserve(ub.id);const third=await pool.query('INSERT INTO heartlink_user(id,name,email,"emailVerified",username) VALUES ($1,$2,$3,false,$4) RETURNING id',['third','third','third@test.invalid','third']);
  const two=await quota.reserve('third');await assert.rejects(quota.reserve('fourth'),/总额度已用完|席位已满/);
  await quota.release(one.id,ub.id);await quota.release(two.id,'third');assert.equal((await quota.status(ub.id)).remainingSessions,2);
  await request('/api/auth/sign-out',{},ca);assert.equal((await request('/api/me',null,ca)).status,401);
 }finally{if(server){await server.closeLiveSockets();await new Promise(r=>server.close(r));}if(upstream)await new Promise(r=>upstream.close(r));if(schema)await pool.query('DROP SCHEMA '+schema+' CASCADE');await pool.end();if(db)await db.stop();}
});
