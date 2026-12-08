import test from 'node:test';import assert from 'node:assert/strict';import {LiveSession} from '../frontend/live.mjs';
test('actual Vidu text_msg transcripts create separate replies and skip text echoes',()=>{const messages=[];const live=new LiveSession({onText:(...args)=>messages.push(args)});live.textEchoes.push('我们一起看图纸。');live.transcript({type:9,payload:{text_msg:{content:'我们一起看图纸。'}}});assert.equal(messages.length,0);live.transcript({type:10,payload:{text_msg:{content:'谢谢你陪我。'}}});live.transcript({type:10,payload:{text_msg:{content:'下次给你留一个位置。'}}});assert.equal(messages.length,2);assert.equal(messages[0][2],true);assert.notEqual(messages[0][3],messages[1][3]);live.transcript({type:9,payload:{text_msg:{content:'下次带温水。'}}});assert.equal(messages[2][0],'user');});
test('partial transcripts preserve a turn and finalize without overwriting later turns',()=>{const messages=[];const live=new LiveSession({onText:(...args)=>messages.push(args)});live.transcript({type:10,payload:{output_transcription:{content:'你',is_final:false}}});live.transcript({type:10,payload:{output_transcription:{content:'你好',is_final:true}}});live.transcript({type:10,payload:{output_transcription:{content:'再见',is_final:true}}});assert.equal(messages[0][3],messages[1][3]);assert.notEqual(messages[1][3],messages[2][3]);});
test('camera starts preview before publishing and stops tracks when disabled',async()=>{const calls=[];let stopped=false;const video={style:{},srcObject:{getTracks:()=>[{stop(){stopped=true}}]}};const live=new LiveSession({localVideo:video});live.engine={async setLocalViewConfig(){calls.push('view')},async startPreview(){calls.push('preview')},async publishLocalVideoStream(on){calls.push(on?'publish':'unpublish')},async stopPreview(){calls.push('stop')}};await live.camera(true);assert.deepEqual(calls.slice(0,3),['view','preview','publish']);assert.equal(video.style.display,'block');await live.camera(false);assert.equal(video.style.display,'none');assert.equal(video.srcObject,null);assert.equal(stopped,true);assert.deepEqual(calls.slice(3),['unpublish','stop']);});

test('RTC join disables camera and microphone before requesting room entry',async()=>{
 const calls=[];
 const engine={on(){},setChannelProfile:async()=>{},setAudioOnlyMode:async()=>{},setDefaultSubscribeAllRemoteAudioStreams:async()=>{},setDefaultSubscribeAllRemoteVideoStreams:async()=>{},publishLocalAudioStream:async on=>calls.push(['audio',on]),publishLocalVideoStream:async on=>calls.push(['video',on]),joinChannel:async()=>calls.push(['join'])};
 globalThis.window={AliRtcEngine:{isSupported:async()=>({support:true}),getInstance:()=>engine}};
 const s=new LiveSession({video:{},onStatus(){}});s.data={rtc:{token:'test',user_id:'test'}};await s.joinRtc();assert.deepEqual(calls,[['audio',false],['video',false],['join']]);
});

test('SDK/session creation and signaling/RTC setup run in parallel before timing begins',async()=>{
 const s=new LiveSession({onStatus(){}}),calls=[];let sdk,created,control,rtc;
 s.loadSdk=()=>{calls.push('sdk');return new Promise(r=>sdk=r)};
 s.createSession=()=>{calls.push('create');return new Promise(r=>created=r)};
 s.connectControl=()=>{calls.push('control');return new Promise(r=>control=r)};
 s.joinRtc=()=>{calls.push('rtc');return new Promise(r=>rtc=r)};
 s.confirmMediaReady=async()=>{calls.push('media');return 1200};s.armDuration=seconds=>calls.push(seconds);
 const start=s.start({});assert.deepEqual(calls,['create','sdk']);created();sdk();await new Promise(r=>setImmediate(r));assert.deepEqual(calls,['create','sdk','control','rtc']);control();await new Promise(r=>setImmediate(r));assert.equal(calls.includes('media'),false);rtc();await start;assert.deepEqual(calls.slice(-2),['media',1200]);
});
test('preparation failure and user cancellation clean up parallel work',async()=>{
 const s=new LiveSession({onStatus(){}});let stops=0;s.signal=()=>{};s.endRemote=()=>stops++;
 s.createSession=async()=>{s.data={};};s.loadSdk=async()=>{throw new Error('SDK failed')};await assert.rejects(s.start({}),/SDK failed/);assert.equal(s.closed,true);assert.equal(s.requestAbort.signal.aborted,true);assert.equal(stops,1);
 const cancelled=new LiveSession({onStatus(){}});cancelled.signal=()=>{};cancelled.loadSdk=()=>new Promise(()=>{});cancelled.createSession=async()=>{};const start=cancelled.start({});cancelled.stop();await assert.rejects(start,/连接已结束/);
});
test('long-call client stays connected beyond 60 seconds and stops at the new limit',t=>{
 t.mock.timers.enable({apis:['setTimeout','setInterval']});const endings=[],s=new LiveSession({onEnd:m=>endings.push(m)});s.armDuration(1200);t.mock.timers.tick(61000);assert.equal(s.closed,false);assert.equal(endings.length,0);t.mock.timers.tick(1139000);assert.equal(s.closed,true);assert.match(endings[0],/时长上限/);t.mock.timers.reset();
});
test('unchanged persona does not send redundant session updates each reply',()=>{
 const s=new LiveSession({}),messages=[];s.signal=(...args)=>messages.push(args);s.updatePersona('first');s.updatePersona('first');s.updatePersona('next goal');assert.equal(messages.length,2);
});
