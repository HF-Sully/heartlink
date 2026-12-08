import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {NetlifyDB} from '@netlify/database-dev';
import pg from 'pg';
import {createAuth} from '../server/auth.mjs';
import {createQuota} from '../server/quota.mjs';
import {createRealtimeAccess,createUnlimitedAccess} from '../server/access.mjs';
import {makeServer} from '../server/node.mjs';
test('phone/email password accounts match allowlist and nonmembers cannot spend live quota',async()=>{
 const db=new NetlifyDB({logger:()=>{}}),connectionString=await db.start(),pool=new pg.Pool({connectionString,max:3});let server;
 try{await db.applyMigrations('./netlify/database/migrations');await pool.query("INSERT INTO heartlink_realtime_allowlist(kind,identifier,unlimited) VALUES ('phone',$1,true),('email',$2,true)",['+8613900000001','allowlisted@example.com']);const base='http://127.0.0.1:4191';const accounts=createAuth({pool,secret:'contact-test-only-secret-000000000000000000',baseURL:base,secure:false});const quota=createQuota(pool);let creates=0;
 server=makeServer({env:{VIDU_API_KEY:'test-only'},user:accounts.user,authRoute:accounts.route,quota,realtimeAccess:createRealtimeAccess(pool),unlimitedAccess:createUnlimitedAccess(pool),originFor:()=>base,create:async()=>{creates++;return Response.json({error:'mock-provider-unavailable'},{status:502});}});server.listen(4191,'127.0.0.1');await once(server,'listening');
 const password='Contact-test-password-2026!';
 const request=(path,body,cookie)=>fetch(base+path,{method:body?'POST':'GET',headers:{Origin:base,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const signup=async body=>{const r=await request('/api/auth/sign-up/email',{name:'test',password,...body});assert.equal(r.status,200,JSON.stringify(await r.clone().json()));return {user:(await r.json()).user,cookie:r.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ')};};
 // These rows are confined to the isolated test database, never hosted user accounts.
 const phone=await signup({username:'p_8613900000001',phoneNumber:'+8613900000001',email:'p_8613900000001@accounts.heartlink.invalid',phoneNumberVerified:true});
 assert.equal(phone.user.phoneNumberVerified,false);let me=await(await request('/api/me',null,phone.cookie)).json();assert.equal(me.realtimeAllowed,true);assert.equal(me.quota.remainingSessions,null);assert.equal(me.quota.unlimited,true);
 assert.equal((await request('/api/auth/sign-in/phone-number',{phoneNumber:'+8613900000001',password})).status,200);
 const email=await signup({email:'allowlisted@example.com'});assert.equal(email.user.emailVerified,false);me=await(await request('/api/me',null,email.cookie)).json();assert.equal(me.realtimeAllowed,true);
 assert.equal((await request('/api/auth/sign-in/email',{email:'allowlisted@example.com',password})).status,200);assert.ok((await request('/api/auth/sign-in/email',{email:'allowlisted@example.com',password:'wrong-password'})).status>=400);
 const other=await signup({email:'nonmember@example.com'});me=await(await request('/api/me',null,other.cookie)).json();assert.equal(me.realtimeAllowed,false);assert.equal((await request('/api/live',{},other.cookie)).status,403);assert.equal(creates,0);assert.equal((await quota.status(other.user.id)).remainingSessions,2);
 const response=await request('/api/live',{},phone.cookie);assert.equal((await response.json()).error,'mock-provider-unavailable');assert.equal(creates,1);assert.equal((await quota.status(phone.user.id)).remainingSessions,2);
 const {rows}=await pool.query('SELECT password FROM heartlink_account WHERE "userId"=$1',[phone.user.id]);assert.notEqual(rows[0].password,password);assert.match(rows[0].password,/^[0-9a-f]+:[0-9a-f]+$/);
 for(let i=0;i<6;i++){const r=await quota.reserve(phone.user.id,true);await quota.activate(r.id,phone.user.id,'test-'+i);await quota.finish(r.id,phone.user.id);}
 const unlimited=await quota.status(phone.user.id,true);assert.equal(unlimited.remainingSessions,null);assert.equal(unlimited.siteAvailable,true);assert.equal(unlimited.sessionSeconds,1200);
 const a=await quota.reserve(phone.user.id,true),b=await quota.reserve(email.user.id,true);assert.equal(a.seconds,1200);assert.equal(b.seconds,1200);await assert.rejects(quota.reserve(phone.user.id,true),/已有一段/);await assert.rejects(quota.reserve(other.user.id,true),/席位已满/);await quota.release(a.id,phone.user.id);await quota.release(b.id,email.user.id);
 const site=await pool.query("SELECT seconds FROM heartlink_daily_usage WHERE scope='site'");assert.equal(site.rows[0].seconds,0);
 assert.equal((await request('/api/auth/phone-number/verify',{phoneNumber:'+8613900000001',code:'000000'})).status,404);
 }finally{if(server){await server.closeLiveSockets();await new Promise(r=>server.close(r));}await pool.end();await db.stop();}
});
