import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {characters,newRun,evaluateTurn,getStory,persona} from '../frontend/game.mjs';

async function harness(){
 const nodes=new Map(),timers=[];const node=id=>{if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',innerHTML:'',style:{},classList:{add(){},remove(){}},setAttribute(){},scrollHeight:0});return nodes.get(id)};
 const context=vm.createContext({characters,newRun,evaluateTurn,getStory,persona,console,LiveSession:class{},preloadLiveSdk:async()=>{},document:{querySelector:node,querySelectorAll:()=>[]},localStorage:{setItem(){},getItem(){return null}},window:{addEventListener(){},scrollTo(){}},setTimeout:fn=>{timers.push(fn);return timers.length},clearTimeout(){},Intl});
 let source=(await fs.readFile('frontend/app.mjs','utf8')).replace(/^import .*;\n/gm,'').replace('render();restoreAccount();','');
 source+=`\nglobalThis.harness={setup(session,state){account={user:{id:'qa'}};profile={name:'测试',gender:'女',trait:'温柔共情',age:24};run={...newRun(characters[0],0,profile),goal:6,completed:true};screen='chat';live=session;liveState=state;busy=false;},setLive(session,state){live=session;liveState=state;},updateChat,finishSoon,sendMessage,action,state:()=>({screen,liveState,run})};`;
 vm.runInContext(source,context);return {api:context.harness,node,timers};
}
test('live completion keeps the call open and accepts further messages; title is explicit',async()=>{
 const {api,node,timers}=await harness();const texts=[];let stops=0;api.setup({text:text=>texts.push(text),stop:()=>stops++},'online');
 api.updateChat();assert.equal(node('#sendBtn').disabled,false);assert.match(node('#suggestions').innerHTML,/查看通关称号/);api.finishSoon();assert.equal(timers.length,0);assert.equal(stops,0);
 node('#messageInput').value='接下来聊聊你今天最开心的事吧';await api.sendMessage();assert.deepEqual(texts,['接下来聊聊你今天最开心的事吧']);assert.equal(api.state().screen,'chat');assert.equal(stops,0);assert.equal(api.state().run.goal,6);
});
test('offline completion keeps its result transition, but a newly connected call is preserved',async()=>{
 const {api,timers}=await harness();api.setup(null,'offline');api.finishSoon();assert.equal(timers.length,1);let stops=0;api.setLive({stop:()=>stops++},'online');timers[0]();assert.equal(api.state().screen,'chat');assert.equal(stops,0);
});
