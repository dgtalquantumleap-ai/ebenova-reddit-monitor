import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './helpers/suppression-fixture.js'
import {createHostingerReader} from '../lib/email-suppression/hostinger-reader.js'
import {createMailboxAdapter} from '../lib/email-suppression/adapters.js'
test('canonical Hostinger read uses GET-only official paths, ignores webhook content and deduplicates opt-outs',async t=>{
 const {w,actor}=await fixture(t)
 await w.command(actor,{type:'outbound',id:'historical-1',recipient:'buyer@synthetic.test',provider:'hostinger',providerId:'sent-42',messageId:'<out-42@synthetic.test>',evidenceRef:'reviewed-original'})
 const calls=[],token='read-only-test-token-'.repeat(3),secret='s'.repeat(64)
 const reader=createHostingerReader({resourceId:'ACsynthetic123',mailbox:'info@synthetic.test',token,workflow:w,fetcher:async(url,options)=>{
  calls.push({url,options});return Response.json({data:url.endsWith('/text')?{text:'Please remove me from your list.',html:'not-retained'}:{uid:42,path:'INBOX',from:{address:'buyer@synthetic.test'},inReplyTo:'<out-42@synthetic.test>',messageId:'<reply-42@synthetic.test>'}})
 }})
 const adapter=createMailboxAdapter({workflow:w,mailbox:'info@synthetic.test',secret,reader})
 const event={mailbox:'info@synthetic.test',folder:'INBOX',uid:'42',text:'not authoritative',trustedDSN:true}
 await assert.rejects(adapter.receive(event,'wrong'));assert.equal(calls.length,0)
 await adapter.receive(event,secret);await adapter.receive(event,secret)
 const state=await w.state(actor);assert.equal(state.rules.length,1);assert.equal(state.rules[0].reason,'opt_out');assert.equal(state.receipts.length,1)
 assert.equal(calls.length,4);assert.ok(calls.every(c=>c.url.startsWith('https://api.mail.hostinger.com/api/v1/mailboxes/ACsynthetic123/folders/INBOX/messages/42')&&c.options.method==='GET'&&c.options.redirect==='error'))
 assert.ok(!JSON.stringify(state).includes('not-retained'));assert.ok(!JSON.stringify(state).includes(token))
})
test('unrelated senders are metadata-only; redirects, truncation, identity mismatch and oversized bodies fail closed',async t=>{
 const {w}=await fixture(t);let count=0
 const options={resourceId:'ACsynthetic123',mailbox:'info@synthetic.test',token:'t'.repeat(64),workflow:w}
 const read=createHostingerReader({...options,fetcher:async()=>{count++;return Response.json({data:{uid:42,path:'INBOX',from:{address:'unrelated@synthetic.test'}}})}})
 assert.equal((await read({mailbox:options.mailbox,uid:'42',folder:'INBOX'})).text,'');assert.equal(count,1)
 await assert.rejects(read({mailbox:options.mailbox,uid:'../42',folder:'INBOX'}));assert.equal(count,1)
 for(const response of [()=>new Response('secret',{status:302,headers:{location:'https://evil.test'}}),()=>Response.json({data:{uid:43,path:'INBOX'}}),()=>new Response('x'.repeat(65537))]){
  const bad=createHostingerReader({...options,fetcher:async()=>response()});await assert.rejects(bad({mailbox:options.mailbox,uid:'42',folder:'INBOX'}))
 }
})
test('canonical delivery failure evidence is quarantined for review, never trusted from message text alone',async t=>{
 const {w,actor}=await fixture(t)
 await w.command(actor,{type:'outbound',id:'historic-dsn',recipient:'buyer@synthetic.test',provider:'hostinger',providerId:'sent-dsn',messageId:'<out-dsn@synthetic.test>',evidenceRef:'owned-outbound'})
 const reader=createHostingerReader({resourceId:'ACsynthetic123',mailbox:'info@synthetic.test',token:'a'.repeat(64),workflow:w,fetcher:async(url)=>Response.json({data:url.endsWith('/text')?{text:'Final-Recipient: rfc822; buyer@synthetic.test\r\nStatus: 5.1.1\r\nOriginal-Message-ID: <out-dsn@synthetic.test>'}:{uid:50,path:'INBOX',from:{address:'mailer-daemon@synthetic.test'},inReplyTo:null}})})
 const adapter=createMailboxAdapter({workflow:w,mailbox:'info@synthetic.test',secret:'s'.repeat(64),reader})
 await adapter.receive({mailbox:'info@synthetic.test',uid:'50',folder:'INBOX'},'s'.repeat(64))
 const state=await w.state(actor);assert.equal(state.reviews.length,1);assert.equal(state.rules.length,0);assert.equal(state.receipts[0].kind,'ambiguous')
})
