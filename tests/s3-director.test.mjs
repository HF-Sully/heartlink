import test from 'node:test';import assert from 'node:assert/strict';
import {conversationCommand,sessionControl,DirectorTranscript} from '../integrations/s3-director.mjs';
test('S3 conversation command and initial story control match the reviewed public contract',()=>{
 assert.deepEqual(conversationCommand('  你好  '),{type:'text_input',mode:'conversation',text:'你好'});assert.throws(()=>conversationCommand(''));
 const control=sessionControl({characterId:'lu',profile:{name:'Demo',gender:'女',trait:'温柔共情',age:24},goal:6});assert.match(control.persona.omni_instructions,/不主动告别或结束通话/);assert.equal(control.motion.character_motion,true);assert.equal(control.motion.camera_motion,false);
});
test('S3 partial/final transcripts remain separate across responses and final duplicates are ignored',()=>{
 const reader=new DirectorTranscript();assert.equal(reader.accept({type:'text_delta',response_id:'r1',delta:'你'}).text,'你');assert.equal(reader.accept({type:'text_delta',response_id:'r1',delta:'好'}).text,'你好');assert.equal(reader.accept({type:'transcript_done',response_id:'r1',text:'你好。'}).final,true);assert.equal(reader.accept({type:'transcript_done',response_id:'r1',text:'你好。'}),null);assert.equal(reader.accept({type:'text_delta',response_id:'r2',delta:'我们继续聊。'}).text,'我们继续聊。');assert.deepEqual(reader.accept({type:'ttft_text',ms:250}),{kind:'metric',name:'ttft_text',ms:250});assert.equal(reader.accept({type:'turn_complete'}).kind,'turn_complete');
});
