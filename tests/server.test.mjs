import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {WebSocket,WebSocketServer} from 'ws';
import {makeServer} from '../server/node.mjs';
import {signSession,verifySession} from '../worker/api.mjs';
const env={VIDU_API_KEY:'test-only-secret',HEARTLINK_OWNER_ID:'owner'};
async function start(options={}){const s=makeServer({env,user:()=> 'owner',...options});s.listen(0,'127.0.0.1');await once(s,'listening');return {s,base:'http://127.0.0.1:'+s.address().port};}
function waitForMessage(ws,type){return new Promise(resolve=>{const onMessage=b=>{const m=JSON.parse(b);if(m.type===type){ws.off('message',onMessage);resolve(m)}};ws.on('message',onMessage);});}
async function close(s){s.closeLiveSockets();await new Promise(resolve=>s.close(resolve));}
test('private server rejects anonymous users and cross-origin requests',async()=>{
 const a=await start({user:()=>undefined});try{assert.equal((await fetch(a.base+'/api/me')).status,401);}finally{await close(a.s);}
 const b=await start();try{assert.equal((await fetch(b.base+'/api/live',{method:'POST',headers:{Origin:'https://evil.test'},body:'{}'})).status,403);assert.equal((await fetch(b.base+'/api/stop',{method:'POST',body:'{"session":"invalid"}'})).status,403);}finally{await close(b.s);}
});
test('avatar creation sends headers before the provider finishes and preserves JSON errors',async()=>{
 let finish;const completed=new Promise(resolve=>finish=resolve);const a=await start({create:async()=>{await completed;return Response.json({error:'Provider unavailable'},{status:502});}});
 try{const r=await fetch(a.base+'/api/live',{method:'POST',body:'{}'});assert.equal(r.status,200);finish();assert.equal((await r.json()).error,'Provider unavailable');}finally{finish();await close(a.s);}
});
test('WebSocket enforces signed sessions, corrects live ID, filters messages, and hangs up',async()=>{
 const upstream=new WebSocketServer({port:0,host:'127.0.0.1'});await once(upstream,'listening');let messages=[];
 upstream.on('connection',s=>s.on('message',b=>{messages.push(JSON.parse(b.toString()));s.send(b.toString());}));
 let expectedConn;const a=await start({urlFor:(_id,conn)=>{expectedConn=conn;return 'ws://127.0.0.1:'+upstream.address().port;}});
 try{
  const invalid=new WebSocket(a.base.replace('http:','ws:')+'/ws/live?session=invalid');await assert.rejects(once(invalid,'open'),/403/);
  const token=await signSession({id:'12345',user:'owner',exp:Date.now()+30000},env);
  const ws=new WebSocket(a.base.replace('http:','ws:')+'/ws/live?session='+token);await once(ws,'open');
  ws.send(JSON.stringify({type:666,live_id:'999'}));ws.send(JSON.stringify({type:99,live_id:'999',payload:{text_msg:{content:'hello'}}}));
  const [reply]=await once(ws,'message');assert.equal(JSON.parse(reply).live_id,'12345');assert.equal(messages.length,1);assert.equal(messages[0].type,99);assert.equal(messages[0].conn_id,expectedConn);assert.equal(messages[0].seq_id,1);
  ws.close();await once(ws,'close');await new Promise(resolve=>setTimeout(resolve,80));assert.equal(messages.at(-1).type,5);
 }finally{await close(a.s);await new Promise(resolve=>upstream.close(resolve));}
});
test('server closes a live control session when its signed duration expires',async()=>{
 const upstream=new WebSocketServer({port:0,host:'127.0.0.1'});await once(upstream,'listening');let ended=false;
 upstream.on('connection',ws=>ws.on('message',b=>{const m=JSON.parse(b.toString());if(m.type===1)ws.send(JSON.stringify({type:2,payload:{conn_init_ack:{success:true}}}));if(m.type===5)ended=true;}));
 const a=await start({urlFor:()=>`ws://127.0.0.1:${upstream.address().port}`});
 try{const session=await signSession({id:'12345',user:'owner',seconds:.1,exp:Date.now()+30000},env);const ws=new WebSocket(a.base.replace('http:','ws:')+'/ws/live?session='+session);await once(ws,'open');ws.send(JSON.stringify({type:1,payload:{conn_init:{version:1}}}));await once(ws,'message');
  await new Promise(r=>setTimeout(r,220));assert.equal(ws.readyState,WebSocket.OPEN);assert.equal(ended,false);
  ws.send(JSON.stringify({type:'media_ready'}));const [started]=await once(ws,'message');assert.equal(JSON.parse(started).type,'session_started');await once(ws,'close');assert.equal(ended,true);}finally{await close(a.s);await new Promise(r=>upstream.close(r));}
});

test('long-call tokens remain valid for hangup beyond the old 140-second expiry',async t=>{
 const quota={reserve:async()=>({id:'reservation',seconds:1200}),activate:async()=>{},status:async()=>({unlimited:true,sessionSeconds:1200})};
 const a=await start({quota,unlimitedAccess:async()=>true,create:async()=>Response.json({live:{id:'12345'},rtc:{}})});
 try{const data=await(await fetch(a.base+'/api/live',{method:'POST',body:'{}'})).json();const now=Date.now();t.mock.method(Date,'now',()=>now+1100000);assert.ok(await verifySession(data.session,env,'owner'));assert.equal(data.durationSeconds,1200);assert.equal(await verifySession(data.session,env,'other'),null);}finally{t.mock.restoreAll();await close(a.s);}
});
test('media readiness is local, requires provider readiness, and cannot reset the timer',{timeout:5000},async()=>{
 const upstream=new WebSocketServer({port:0,host:'127.0.0.1'});await once(upstream,'listening');const received=[];let ready,starts=0;
 upstream.on('connection',s=>{ready=()=>s.send(JSON.stringify({type:2,payload:{conn_init_ack:{success:true}}}));s.on('message',b=>received.push(JSON.parse(b)));});
 const quota={claim:async()=>1,start:async()=>{starts++;return Date.now()+10000},finish:async()=>{}};
 const a=await start({quota,urlFor:()=>`ws://127.0.0.1:${upstream.address().port}`});
 try{const token=await signSession({id:'12345',rid:'r',user:'owner',seconds:10,exp:Date.now()+30000},env);const ws=new WebSocket(a.base.replace('http:','ws:')+'/ws/live?session='+token);await once(ws,'open');ws.send(JSON.stringify({type:'media_ready'}));await new Promise(r=>setTimeout(r,80));assert.equal(starts,0);assert.equal(received.length,0);const started=waitForMessage(ws,'session_started');ready();await started;
  assert.equal(starts,1);ws.send(JSON.stringify({type:'media_ready'}));ready();await new Promise(r=>setTimeout(r,80));assert.equal(starts,1);ws.close();await once(ws,'close');
 }finally{await close(a.s);await new Promise(r=>upstream.close(r));}
});
