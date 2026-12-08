import {createServer} from 'node:http';
import {WebSocket,WebSocketServer} from 'ws';
import {createLive,verifySession,signSession} from '../worker/api.mjs';
const reply=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(data));};
const upstreamUrl=(id,conn)=>'wss://api.vidu.cn/live/ws/live/connect?live_id='+encodeURIComponent(id)+'&conn_id='+conn;
const envelope=(ws,id,m)=>JSON.stringify({...m,live_id:id,conn_id:ws.controlId,seq_id:++ws.controlSeq});
const hangup=(ws,id)=>envelope(ws,id,{type:5,payload:{hangup:{hangup_reason:'user_end'}}});
function openUpstream(id,env,urlFor){const conn=crypto.randomUUID(),ws=new WebSocket(urlFor(id,conn),{headers:{Authorization:'Token '+env.VIDU_API_KEY},handshakeTimeout:15000,maxPayload:1048576});ws.controlId=conn;ws.controlSeq=0;return ws;}
async function stopLive(id,env,urlFor){
 const ws=openUpstream(id,env,urlFor);
 await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{ws.terminate();reject(new Error('Hangup timeout'));},17000);
  ws.once('error',e=>{clearTimeout(timer);reject(e);});ws.once('close',()=>{clearTimeout(timer);resolve();});
  ws.once('open',()=>ws.send(envelope(ws,id,{type:1,payload:{conn_init:{version:1}}})));
  ws.on('message',b=>{try{const m=JSON.parse(b.toString());if(m.type===2&&m.payload?.conn_init_ack?.success)ws.send(hangup(ws,id),()=>setTimeout(()=>ws.close(1000,'user ended'),150));}catch{}});
 });
}
export function makeServer({env,user,authRoute,quota,realtimeAccess=async()=>true,unlimitedAccess=async()=>false,create=createLive,urlFor=upstreamUrl,originFor=req=>'https://'+req.headers.host}){
 const sessions=new Map();
 const server=createServer(async(req,res)=>{
  let reservation,identity;
  try{
   const url=new URL(req.url,originFor(req));
   if(req.headers.origin&&req.headers.origin!==url.origin)return reply(res,403,{error:'Forbidden'});
   if(Number(req.headers['content-length'])>10000)return reply(res,413,{error:'Request too large'});
   if(url.pathname.startsWith('/api/auth/')){
    if(!authRoute)return reply(res,503,{error:'账户服务未配置。'});
    return await authRoute(req,res);
   }
   if(url.pathname==='/api/health'&&req.method==='GET')return reply(res,200,{realtime:!!env.VIDU_API_KEY,model:'vidu-s2',limits:quota?.limits});
   identity=await user(req);const id=typeof identity==='string'?identity:identity?.id;
   if(!id)return reply(res,401,{error:'请先登录你的游戏账号。'});
   if(url.pathname==='/api/me'&&req.method==='GET')return reply(res,200,{user:typeof identity==='string'?{id,username:id}:identity,quota:await quota.status(id,await unlimitedAccess(identity)),realtimeAllowed:await realtimeAccess(identity)});
   if(!['/api/live','/api/stop'].includes(url.pathname))return reply(res,404,{error:'Not found'});
   if(req.method!=='POST')return reply(res,405,{error:'Method not allowed'});
   let size=0,chunks=[];for await(const chunk of req){size+=chunk.length;if(size>10000)return reply(res,413,{error:'Request too large'});chunks.push(chunk);}
   let body;try{body=JSON.parse(Buffer.concat(chunks).toString());}catch{return reply(res,400,{error:'Invalid request'});}
   if(url.pathname==='/api/stop'){
    const d=await verifySession(body.session||'',env,id);if(!d)return reply(res,403,{error:'Session expired'});
    if(sessions.has(d.rid))await sessions.get(d.rid).end();else await stopLive(d.id,env,urlFor);
    if(quota&&d.rid)await quota.finish(d.rid,id);return reply(res,200,{stopped:true});
   }
   if(!await realtimeAccess(identity))return reply(res,403,{error:'实时体验目前仅向白名单账户开放，请使用已加白的手机号或邮箱登录。'});
   reservation=quota?await quota.reserve(id,await unlimitedAccess(identity)):{id:null,seconds:600};
   // Stream headers before avatar preparation exceeds Netlify's 20 s deadline.
   res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.flushHeaders();res.write('\n');
   const response=await create(body,env,id);const data=await response.json();
   if(data.error||!response.ok){if(quota)await quota.release(reservation.id,id);reservation=null;if(!res.destroyed)res.end(JSON.stringify(data));return;}
   if(quota){await quota.activate(reservation.id,id,data.live.id);data.quota=await quota.status(id,await unlimitedAccess(identity));}
   // The token must remain usable for authenticated hangup throughout the call,
   // including avatar/RTC preparation. Single-use claiming still prevents replay.
   data.session=await signSession({id:data.live.id,user:id,rid:reservation.id,seconds:reservation.seconds,exp:Date.now()+(reservation.seconds+240)*1000},env);
   data.durationSeconds=reservation.seconds;
   if(res.destroyed){await stopLive(data.live.id,env,urlFor).catch(()=>{});if(quota)await quota.finish(reservation.id,id);}else res.end(JSON.stringify(data));
  }catch(e){
   if(quota&&reservation){const id=typeof identity==='string'?identity:identity?.id;await quota.release(reservation.id,id).catch(()=>{});}
   const error={error:e.status?e.message:'服务连接暂时失败，请稍后重试。'};
   if(!res.headersSent)reply(res,e.status||502,error);else if(!res.destroyed)res.end(JSON.stringify(error));
  }
 });
 const wss=new WebSocketServer({noServer:true,maxPayload:16384});
 server.on('upgrade',async(req,socket,head)=>{
  try{
   const url=new URL(req.url,originFor(req));
   if(url.pathname!=='/ws/live'||(req.headers.origin&&req.headers.origin!==url.origin)){socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');return;}
   const identity=await user(req),id=typeof identity==='string'?identity:identity?.id;
   const d=id?await verifySession(url.searchParams.get('session')||'',env,id):null;
   if(!d||(quota&&(!d.rid||!await quota.claim(d.rid,id,d.id)))){socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');return;}
   wss.handleUpgrade(req,socket,head,client=>{
    const remote=openUpstream(d.id,env,urlFor);let queue=[],ended=false,started=false,providerReady=false,mediaReady=false,ending,expiry;
    const notice=payload=>{if(client.readyState===WebSocket.OPEN)client.send(JSON.stringify(payload));};
    const end=(code=1000,reason='connection_closed')=>{
     if(ending)return ending;ended=true;clearTimeout(expiry);clearTimeout(initDeadline);clearInterval(heartbeat);sessions.delete(d.rid);
     if(reason==='duration_limit'||reason==='prepare_timeout')notice({type:'session_ended',payload:{reason}});
     if(remote.readyState===WebSocket.OPEN)remote.send(hangup(remote,d.id),()=>remote.close(code,'session ended'));else remote.terminate();
     if(client.readyState===WebSocket.OPEN)client.close(code,'session ended');
     ending=quota?quota.finish(d.rid,id).catch(()=>{}):Promise.resolve();return ending;
    };
    const initDeadline=setTimeout(()=>end(1000,'prepare_timeout'),90000);
    const heartbeat=setInterval(()=>{if(remote.readyState===WebSocket.OPEN)remote.ping();},10000);
    const begin=async()=>{
     if(ended||started||!providerReady||!mediaReady)return;started=true;
     try{
      const expiresAt=quota?await quota.start(d.rid,id):Date.now()+(d.seconds||600)*1000;
      if(ended)return;clearTimeout(initDeadline);
      expiry=setTimeout(()=>end(1000,'duration_limit'),Math.max(0,expiresAt-Date.now()));
      notice({type:'session_started',payload:{duration_seconds:d.seconds||600,remaining_seconds:Math.max(0,(expiresAt-Date.now())/1000)}});
     }catch{end(1011,'quota_start_failed');}
    };
    let windowStart=Date.now(),windowCount=0;
    client.on('message',bytes=>{
     if(ended)return;if(Date.now()-windowStart>1000){windowStart=Date.now();windowCount=0;}if(++windowCount>12){end();return;}
     let m;try{m=JSON.parse(bytes.toString());}catch{return;}
     // Local readiness is consumed by this proxy and never sent to Vidu.
     if(m.type==='media_ready'){mediaReady=true;begin();return;}
     if(![1,5,7,97,99,102].includes(m.type))return;
     const data=envelope(remote,d.id,m);if(remote.readyState===WebSocket.OPEN)remote.send(data);else if(queue.length<32)queue.push(data);else end();
    });
    remote.on('open',()=>{if(ended){remote.close();return;}queue.forEach(m=>remote.send(m));queue=[];});
    remote.on('message',bytes=>{
     try{const m=JSON.parse(bytes.toString());if(m.type===2&&m.payload?.conn_init_ack?.success){providerReady=true;begin();}if(m.type===6)console.info('Vidu hangup:',m.payload?.hangup?.hangup_reason||'unknown');}catch{}
     if(client.readyState===WebSocket.OPEN)client.send(bytes.toString());
    });
    client.on('close',()=>end());client.on('error',()=>end());remote.on('close',()=>end());remote.on('error',()=>end(1011));client.endLive=end;sessions.set(d.rid,{end});
   });
  }catch{socket.end('HTTP/1.1 503 Service Unavailable\r\n\r\n');}
 });
 server.closeLiveSockets=()=>Promise.all([...wss.clients].map(c=>c.endLive?.(1012)));
 return server;
}
