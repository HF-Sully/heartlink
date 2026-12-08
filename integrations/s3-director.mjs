// Application-layer message mapping reviewed against Vidu-S3 Director on 2026-12-07.
// This module does not open sockets, launch models, or decode Engine video.
export const reviewedUpstreamRevision='df02c13508819fb9b27e9189d69c2d3f3018e5c9';
import {characters,getStory,persona} from '../frontend/game.mjs';
export function conversationCommand(text){
 if(typeof text!=='string'||!text.trim()||text.length>500)throw new Error('Message must contain 1–500 characters');
 return {type:'text_input',mode:'conversation',text:text.trim()};
}
export function sessionControl({characterId,script=0,profile,goal=0}){
 const character=characters.find(c=>c.id===characterId);
 if(!character||![0,1].includes(script)||!profile?.name||!Number.isInteger(goal)||goal<0||goal>6)throw new Error('Invalid story configuration');
 const story=getStory(character,script);
 return {persona:{omni_instructions:persona(story,{profile,script,goal})},prompts:{omni_default_actions:'During ordinary conversation, breathe naturally, blink, and make small attentive nods. Respond to the actual user message before asking one short follow-up question.'},motion:{character_motion:true,camera_motion:false}};
}
export class DirectorTranscript{
 constructor(){this.replies=new Map();this.finalized=new Set();this.sequence=0;}
 accept(message){
  if(message.type==='user_transcript')return {kind:'transcript',role:'user',text:message.text,final:true};
  if(message.type==='text_delta'||message.type==='transcript_done'){
   const id=message.response_id||'turn:'+this.sequence;
   if(this.finalized.has(id))return null;
   const final=message.type==='transcript_done';
   const text=final?message.text:(this.replies.get(id)||'')+(message.delta??message.text??'');
   if(final){this.replies.delete(id);this.finalized.add(id);this.sequence++;if(this.finalized.size>128)this.finalized.delete(this.finalized.values().next().value);}else this.replies.set(id,text);
   return {kind:'transcript',role:'npc',id,text,final};
  }
  if(['ttft_text','ttft_audio','stt_latency'].includes(message.type))return {kind:'metric',name:message.type,ms:message.ms};
  if(message.type==='turn_complete')return {kind:'turn_complete'};
  if(message.type==='media_ready')return {kind:'media_ready',url:message.url};
  if(message.type==='error')return {kind:'error',message:message.message,source:message.source,reason:message.reason};
  return null;
 }
}
