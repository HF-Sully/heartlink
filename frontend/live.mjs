let sdkPromise;
export function preloadLiveSdk(){
 if(window.AliRtcEngine?.getInstance)return Promise.resolve();
 if(!sdkPromise)sdkPromise=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/assets/aliyun-rtc-sdk.js';script.onload=()=>window.AliRtcEngine?.getInstance?resolve():reject(new Error('实时音视频组件加载失败'));script.onerror=()=>{script.remove();reject(new Error('实时音视频组件加载失败，请检查网络'))};document.head.append(script)}).catch(e=>{sdkPromise=null;throw e;});
 return sdkPromise;
}
export class LiveSession{
 constructor(options){Object.assign(this,options);this.seq=0;this.conn=crypto.randomUUID();this.closed=false;this.pending=new Map();this.textEchoes=[];this.transcriptSeq=0;this.timings={};this.startedAt=performance.now();}
 mark(stage){const ms=Math.round(performance.now()-this.startedAt);this.timings[stage]=ms;console.info('Heartlink live timing:',stage,ms);}
 async start(config){
  this.startedAt=performance.now();this.requestAbort=new AbortController();this.onStatus('正在准备数字人的画面和声音…');
  const deadline=new Promise((_,reject)=>{this.rejectPrepare=reject;this.startTimer=setTimeout(()=>reject(new Error('数字人准备超时，请重新连接。')),90000)});
  try{await Promise.race([this.prepare(config),deadline]);}catch(e){this.stop();throw e;}finally{clearTimeout(this.startTimer);this.rejectPrepare=null;}
 }
 async prepare(config){
  await Promise.all([this.createSession(config),this.loadSdk()]);if(this.closed)throw new Error('连接已取消');
  await Promise.all([this.connectControl(),this.joinRtc()]);if(this.closed)throw new Error('连接已结束');
  const remaining=await this.confirmMediaReady();if(this.closed)throw new Error('连接已结束');this.mark('connected');this.armDuration(remaining);
 }
 async createSession(config){
  const response=await fetch('/api/live',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(config),signal:this.requestAbort.signal});const data=await response.json();if(!response.ok||data.error)throw new Error(data.error||'数字人会话创建失败');this.data=data;this.mark('session_created');
  if(this.closed){this.endRemote();throw new Error('连接已取消');}
 }
 async loadSdk(){await preloadLiveSdk();this.mark('sdk_loaded');}
 confirmMediaReady(){return new Promise((resolve,reject)=>{this.resolveStarted=resolve;this.rejectStarted=reject;this.startedTimer=setTimeout(()=>reject(new Error('通话启动确认超时，请重新连接。')),10000);this.socket.send(JSON.stringify({type:'media_ready'}));});}
 armDuration(seconds){this.expiresAt=performance.now()+seconds*1000;this.hardTimer=setTimeout(()=>this.end('本次通话已达到时长上限，可以重新连接继续聊天。'),seconds*1000);const tick=()=>this.onCountdown?.(Math.max(0,Math.ceil((this.expiresAt-performance.now())/1000)));tick();this.clockTimer=setInterval(tick,1000);}
 connectControl(){this.onStatus('TA 正在准备与你见面…');return new Promise((resolve,reject)=>{
  this.rejectReady=reject;this.socket=new WebSocket((location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/ws/live?session='+encodeURIComponent(this.data.session));
  this.controlTimer=setTimeout(()=>{reject(new Error('数字人准备超时，请重试'));this.stop()},65000);
  this.socket.onopen=()=>this.signal(1,{conn_init:{version:1}});
  this.socket.onmessage=event=>{if(this.closed)return;let m;try{m=JSON.parse(event.data)}catch{return}const ack=m.payload?.conn_init_ack;
   if(m.type===2&&ack){if(ack.success){clearTimeout(this.controlTimer);clearTimeout(this.retryTimer);this.ready=true;this.mark('control_ready');resolve()}else if(ack.error_code==='NOT_READY'){this.onStatus('数字人的画面正在准备中…');clearTimeout(this.retryTimer);this.retryTimer=setTimeout(()=>this.signal(1,{conn_init:{version:1}}),1500)}else reject(new Error(ack.error_msg||'实时连接初始化失败'));}
   if(m.type==='session_started'){clearTimeout(this.startedTimer);this.resolveStarted?.(m.payload.remaining_seconds);}
   if(m.type==='session_ended')this.end(m.payload.reason==='duration_limit'?'本次通话已达到时长上限，可以重新连接继续聊天。':'数字人准备超时，请重新连接。');
   if(m.type===6){const reason=m.payload?.hangup?.hangup_reason;const reasons={credit_insufficient:'Vidu 积分不足，实时会话已结束。',audit_violation:'Vidu 内容审核未通过，本次实时会话已结束。你可以继续剧情或选择另一位角色。',timeout:'实时连接超时，请重新连接。',ai_output_closed:'数字人的输出暂时中断，请稍后重新连接。'};this.end(reasons[reason]||'实时会话已结束。');}
   if(m.type===9||m.type===10)this.transcript(m);
   if(m.type===103)this.onStatus('当前回应遇到问题，可以继续说话或重新连接。');
  };
  this.socket.onerror=()=>{if(!this.ready)reject(new Error('实时连接失败，请检查网络'));else this.end('实时连接中断，请重新连接。')};
  this.socket.onclose=event=>{if(this.closed)return;if(!this.ready)reject(new Error('实时连接已关闭'));else this.end(event.code===1012?'服务正在更新，请重新连接。':'实时连接已中断，请重新连接。')};
 });}
 async joinRtc(){const E=window.AliRtcEngine;const support=await E.isSupported();if(!support.support)throw new Error('当前浏览器不支持实时音视频，请使用 Chrome 或 Edge');this.engine=E.getInstance();const e=this.engine;await e.setChannelProfile('communication');await e.setAudioOnlyMode(false);await e.setDefaultSubscribeAllRemoteAudioStreams(true);await e.setDefaultSubscribeAllRemoteVideoStreams(true);
  e.on('videoSubscribeStateChanged',(uid,old,state)=>{if(this.closed||state!==3)return;if(/^live-(bot|video-push)-/.test(uid)){e.setRemoteViewConfig(this.video,uid,1);this.video.style.display='block';this.video.controls=true;this.video.play().catch(()=>this.onStatus('点击人物画面上的播放按钮，即可听见 TA 的声音。'));}});
  e.on('remoteUserOffLineNotify',uid=>{if(/^live-(bot|video-push)-/.test(uid))this.onStatus('TA 的画面暂时中断，正在等待恢复…')});
  e.on('bye',()=>this.end('实时音视频连接已结束。'));e.on('authInfoExpired',()=>this.end('本次连接已到期，请重新开启。'));
  // Disable capture before joining so the SDK does not wait for device permission on entry.
  await e.publishLocalAudioStream(false);await e.publishLocalVideoStream(false);
  this.onStatus('正在加入实时音视频房间…');await e.joinChannel(this.data.rtc.token,this.data.rtc.user_id);if(this.closed){await e.leaveChannel();throw new Error('连接已取消')}this.mark('rtc_joined');
 }
 signal(type,payload={}){if(this.socket?.readyState!==WebSocket.OPEN)return;this.socket.send(JSON.stringify({type,live_id:this.data.live.id,conn_id:this.conn,seq_id:++this.seq,payload}));}
 text(content){if(!this.ready||this.closed)throw new Error('连接尚未就绪');this.lastTextAt=performance.now();this.textEchoes.push(content.trim());this.textEchoes=this.textEchoes.slice(-10);this.signal(99,{text_msg:{msg_id:crypto.randomUUID(),content,timestamp:Date.now()}});}
 updatePersona(persona){if(persona===this.lastPersona)return;this.lastPersona=persona;this.signal(97,{session_update:{avatar:{persona}}});}
 async camera(on){if(!this.engine||this.closed)return;const e=this.engine;if(on){await e.setLocalViewConfig(this.localVideo,1);await e.startPreview(1);if(this.closed){await e.stopPreview();return;}await e.publishLocalVideoStream(true);if(this.closed){await e.stopPreview();return;}this.localVideo.style.display='block';}else{await e.publishLocalVideoStream(false);await e.stopPreview();this.localVideo.style.display='none';this.localVideo.srcObject?.getTracks().forEach(t=>t.stop());this.localVideo.srcObject=null;}}
 async microphone(on){if(!this.engine||this.closed)return;await this.engine.publishLocalAudioStream(on);if(!on){if(this.engine.muteLocalMic)await this.engine.muteLocalMic(true);this.engine.stopAudioCapture?.();}if(on&&this.engine.muteLocalMic)await this.engine.muteLocalMic(false);}
 transcript(m){const role=m.type===9?'user':'npc';const p=m.payload?.[m.type===9?'input_transcription':'output_transcription']||m.payload?.text_msg||m.payload?.transcription||m.payload?.audio_transcription||m.payload;
  if(!p)return;let content=p.content??p.text??p.transcript;if(typeof content!=='string'||!content.trim())return;if(role==='user'){const echo=this.textEchoes.indexOf(content.trim());if(echo>=0){this.textEchoes.splice(echo,1);return;}}const id=p.msg_id||p.message_id||p.turn_id||p.id||(m.payload?.text_msg?role+':'+(++this.transcriptSeq):role+':stream:'+this.transcriptSeq);const final=!!m.payload?.text_msg||p.is_final===true||p.final===true||p.finished===true||p.status==='final';
  if(role==='npc'&&this.lastTextAt){const ms=Math.round(performance.now()-this.lastTextAt);this.lastTextAt=null;console.info('Heartlink live reply:',ms);this.onReply?.(ms);}
  const old=this.pending.get(id);const text=p.delta===true?(old?.text||'')+content:content;
  if(old?.timer)clearTimeout(old.timer);this.onText(role,text,final,this.conn+':'+id);
  if(final){this.pending.delete(id);if(!m.payload?.text_msg)this.transcriptSeq++;}else{const timer=setTimeout(()=>{if(!this.closed){this.onText(role,text,true,this.conn+':'+id);this.pending.delete(id)}},1700);this.pending.set(id,{text,timer});}
 }
 end(message){if(this.closed)return;this.stop();this.onEnd(message);}
 endRemote(){if(!this.data||this.remoteStopped)return;this.remoteStopped=true;fetch('/api/stop',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({session:this.data.session}),keepalive:true}).catch(()=>{});}
 stop(){if(this.closed)return;this.signal(5,{hangup:{hangup_reason:'user_end'}});this.closed=true;this.requestAbort?.abort();clearTimeout(this.startTimer);clearTimeout(this.startedTimer);clearInterval(this.clockTimer);clearTimeout(this.controlTimer);clearTimeout(this.retryTimer);clearTimeout(this.hardTimer);clearTimeout(this.replyTimer);this.pending.forEach(p=>clearTimeout(p.timer));this.pending.clear();this.rejectPrepare?.(new Error('连接已结束'));this.rejectReady?.(new Error('连接已结束'));this.rejectStarted?.(new Error('连接已结束'));if(this.socket?.readyState===WebSocket.OPEN)this.socket.close(1000,'user ended');else if(this.socket?.readyState===WebSocket.CONNECTING)this.socket.onopen=()=>this.socket.close();this.endRemote();if(this.localVideo){this.localVideo.srcObject?.getTracks().forEach(t=>t.stop());this.localVideo.srcObject=null;this.localVideo.style.display='none';}if(this.engine){this.engine.stopPreview?.().catch(()=>{});this.engine.publishLocalVideoStream(false).catch(()=>{});this.engine.publishLocalAudioStream(false).catch(()=>{});this.engine.leaveChannel().catch(()=>{});if(this.engine.destroy)this.engine.destroy();}if(this.video){this.video.srcObject=null;this.video.style.display='none';}}
}
