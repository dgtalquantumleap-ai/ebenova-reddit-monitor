import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,prepare} from './helpers/suppression-fixture.js'
import {contentHash,createSuppressionWorkflow,journalModel} from '../lib/email-suppression/workflow.js'
import {replayJournal,journalHash} from '../lib/email-suppression/store.js'
import {generateKeyPairSync} from 'node:crypto'
import {join} from 'node:path'
import {encryptCheckpoint,restoreCheckpoint} from '../lib/email-suppression/recovery.js'
const actor={principal:'owner@synthetic.test'},receipt={source:'hostinger',id:'INBOX:55',payloadHash:contentHash('canonical-notice'),outboundId:null,kind:'ambiguous'}
async function setup(t,options){const f=await fixture(t,options);await prepare(f.w);await f.w.command(actor,{type:'outbound',id:'hostinger-owned',recipient:'buyer@synthetic.test',provider:'hostinger',providerId:'sent-55',messageId:'<owned-55@synthetic.test>',evidenceRef:'verified-sent-copy'});await f.w.ingest(receipt);const s=await f.w.state(actor);return {...f,input:{type:'review_stop',source:receipt.source,receiptId:receipt.id,payloadHash:receipt.payloadHash,outboundId:'hostinger-owned',recipient:'buyer@synthetic.test',evidenceRef:'reviewed-canonical-notice-and-owned-send',expectedRevision:s.revision}}}

test('reviewed ambiguous notice becomes one durable recipient stop; original receipt and other stops stay intact',async t=>{
 const {w,input}=await setup(t),before=await w.state(actor),initialHash=journalHash(w.model.initial)
 await w.command(actor,input);await w.command(actor,input)
 let s=await w.state(actor);assert.equal(s.revision,before.revision+1);assert.equal(s.reviews.length,0);assert.deepEqual(s.receipts,before.receipts);assert.equal(s.rules.length,1);assert.equal(s.rules[0].recipient,input.recipient);assert.equal(s.rules[0].reason,'ambiguous');assert.equal(s.sendingEnabled,false)
 const reopened=await createSuppressionWorkflow({directory:w.store.path,owner:actor.principal,sender:'info@synthetic.test',storeOptions:{syncDirectory:async()=>true}});assert.deepEqual(await reopened.state(actor),s);assert.equal(journalHash(reopened.model.initial),initialHash)
 const snapshot=await w.store.export(),data=snapshot.entries.at(-1).event.data
 assert.equal(snapshot.entries.at(-1).event.type,'stop');assert.deepEqual(Object.keys(data).sort(),['evidenceRef','id','reason','recipient','type']);assert.ok(data.id.startsWith('review-stop-v1:'))
 const model=journalModel({owner:actor.principal,sender:'info@synthetic.test'}),legacy={...model,reduce:(state,event,seq)=>{if(event.type==='stop'&&event.data.id.startsWith('review-stop-v1:')){state.revision=seq;state.rules.push({manualId:event.data.id,recipient:event.data.recipient,reason:event.data.reason,evidenceRef:event.data.evidenceRef,sequence:seq});return state}return model.reduce(state,event,seq)}}
 const old=replayJournal(snapshot,legacy);assert.equal(old.rules.length,1);assert.equal(old.reviews.length,1)
})
test('review command rejects stale, mismatched, unowned or unbound evidence without changing the head',async t=>{
 const {w,input}=await setup(t),before=await w.store.export()
 for(const patch of [{expectedRevision:input.expectedRevision-1},{payloadHash:'0'.repeat(64)},{source:'resend'},{receiptId:'INBOX:56'},{recipient:'other@synthetic.test'},{outboundId:'outbound-1'},{evidenceRef:''},{disposition:'release'}])await assert.rejects(w.command(actor,{...input,...patch}))
 await assert.rejects(w.command({principal:'intruder'},input),/Unauthorized/);assert.deepEqual(await w.store.export(),before)
 await w.command(actor,input);await assert.rejects(w.command(actor,{...input,evidenceRef:'different-evidence'}),/conflict/i)
})
test('a review stop preserves other reviews and earlier opt-outs and never permits an arbitrary reserved-ID stop',async t=>{
 const {w,input}=await setup(t);await w.command(actor,{type:'stop',id:'existing-optout',recipient:input.recipient,reason:'opt_out',evidenceRef:'existing-owner-stop'});await w.ingest({...receipt,id:'INBOX:56',payloadHash:contentHash('other')});input.expectedRevision=(await w.state(actor)).revision
 await assert.rejects(w.command(actor,{type:'stop',id:'review-stop-v1:'+receipt.payloadHash+':hostinger-owned',recipient:input.recipient,reason:'ambiguous',evidenceRef:'bypass'}))
 await w.command(actor,input);const s=await w.state(actor);assert.equal(s.rules.length,2);assert.equal(s.rules[0].reason,'opt_out');assert.deepEqual(s.reviews,[{source:'hostinger',id:'INBOX:56',reason:'unmatched'}])
})
test('backup, recovery and durability holds prevent review mutation',async t=>{
 const {w,input}=await setup(t),before=await w.store.export()
 const closed=await createSuppressionWorkflow({directory:w.store.path,owner:actor.principal,sender:'info@synthetic.test',storeOptions:{syncDirectory:async()=>true},backupReadiness:async()=>false});await assert.rejects(closed.command(actor,input));assert.deepEqual(await w.store.export(),before)
 await w.store.markRecoveryRequired({reason:'synthetic'});await assert.rejects(w.command(actor,input));assert.deepEqual(await w.store.export(),before)
 const other=await setup(t,{syncDirectory:async()=>false});await assert.rejects(other.w.command(actor,other.input))
})
test('concurrent retries commit once and encrypted separate recovery retains the receipt, stop and resolved review',async t=>{
 const {w,input,path}=await setup(t),before=(await w.state(actor)).revision
 await Promise.all([w.command(actor,input),w.command(actor,input)])
 assert.equal((await w.state(actor)).revision,before+1)
 const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:3072}),bytes=encryptCheckpoint(await w.store.export(),{publicKey,scope:'review-rehearsal'})
 const restored=await restoreCheckpoint(bytes,{directory:join(path,'separate-restore'),privateKey,scope:'review-rehearsal',owner:actor.principal,sender:'info@synthetic.test'})
 const state=await restored.state(actor);assert.equal(state.reviews.length,0);assert.equal(state.receipts.length,1);assert.equal(state.rules.length,1);assert.equal(state.rules[0].reason,'ambiguous');assert.equal(await restored.store.recoveryRequired(),true);assert.equal(state.sendingEnabled,false)
})
