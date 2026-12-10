import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createMailboxRelayTransport} from '../lib/email-suppression/mailbox-relay.js'
const secret='synthetic-only-relay-secret-'.repeat(3)
test('synthetic relay cannot fall through to the real mailbox; deadline and exact fixture identity are required',async()=>{
 const {createSyntheticRelay,RELAY_SYNTHETIC_IDS:id}=await import('../workers/acquisition-mailbox-reader.synthetic.js')
 const env={RELAY_ENABLED:'true',MAILBOX_RELAY_SECRET:secret,SYNTHETIC_UNTIL:new Date(Date.now()+60000).toISOString(),HOSTINGER_MAIL_TOKEN:'must-never-be-used'}
 const relay=createSyntheticRelay(env),transport=createMailboxRelayTransport({origin:'https://ebenova-acquisition-mail-reader.utsutc.workers.dev',secret,fetcher:(url,options)=>relay(new Request(url,options))})
 const base='https://api.mail.hostinger.com/api/v1/mailboxes/AC5ed02b232e8efca3454a285c9e86/folders/INBOX/messages'
 assert.equal((await (await transport(base+'/'+id.uid,{method:'GET'})).json()).data.messageId,id.messageId)
 await assert.rejects(transport(base+'/4625',{method:'GET'}))
 assert.equal((await createSyntheticRelay({...env,SYNTHETIC_UNTIL:'1970-01-01T00:00:00Z'})(new Request('https://example.test/read'))).status,503)
 assert.equal((await createSyntheticRelay({...env,RELAY_ENABLED:'false'})(new Request('https://example.test/read'))).status,503)
})
test('full staged opt-out commits once across concurrent retries and reopening; send checks stay closed',async t=>{
 const {createSyntheticRelay}=await import('../workers/acquisition-mailbox-reader.synthetic.js')
 const {runRelayOptoutRehearsal}=await import('../scripts/rehearse-mailbox-relay.js')
 const dir=await mkdtemp(join(tmpdir(),'relay-staging-'));t.after(()=>rm(dir,{recursive:true,force:true}))
 const relay=createSyntheticRelay({RELAY_ENABLED:'true',MAILBOX_RELAY_SECRET:secret,SYNTHETIC_UNTIL:new Date(Date.now()+60000).toISOString()})
 const result=await runRelayOptoutRehearsal({directory:join(dir,'ledger'),secret,relayFetch:(url,options)=>relay(new Request(url,options)),storeOptions:{syncDirectory:async()=>true}})
 assert.equal(result.receipts,1);assert.equal(result.optOuts,1);assert.equal(result.restartPreserved,true);assert.equal(result.canSend,false)
 assert.equal(result.unauthorizedStatus,403);assert.equal(result.unmatchedStatus,503);assert.equal(result.emailsSent,0)
 assert.ok(result.relayRequests>0&&result.relayRequests<=32)
 assert.ok(!JSON.stringify(result).includes(secret))
 const retried=await runRelayOptoutRehearsal({directory:join(dir,'ledger'),secret,relayFetch:(url,options)=>relay(new Request(url,options)),storeOptions:{syncDirectory:async()=>true}})
 assert.equal(retried.receipts,1);assert.equal(retried.optOuts,1);assert.equal(retried.ledgerHeadHash,result.ledgerHeadHash)
})
