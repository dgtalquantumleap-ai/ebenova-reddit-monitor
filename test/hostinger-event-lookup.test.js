import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import {join} from 'node:path'
import * as hostinger from '../lib/email-suppression/hostinger-reader.js'
import {createSuppressionWorkflow} from '../lib/email-suppression/workflow.js'
import {createMailboxAdapter} from '../lib/email-suppression/adapters.js'
import {createProviderIngress} from '../lib/email-suppression/ingress.js'
import {fixture} from './helpers/suppression-fixture.js'

const mailbox='info@synthetic.test',resourceId='ACsynthetic123',token='provider-test-'.repeat(5),secret='s'.repeat(64)
const messageId='<reply-42@synthetic.test>',outgoing='<out-42@synthetic.test>'
const event=(id=messageId)=>({id:'synthetic-delivery-1',event:'message.received',timestamp:'2026-12-09T18:55:00Z',data:{messageId:id,from:'forged@synthetic.test',text:'stop',uid:999,folder:'Trash',mailbox:'other@synthetic.test'}})
const meta=(changes={})=>({uid:42,path:'INBOX',messageId,from:{address:'buyer@synthetic.test'},inReplyTo:outgoing,...changes})
const page=(data=[meta()],pagination={page:1,perPage:2,total:1,totalPages:1})=>({data,pagination})
function provider({search=page(),metadata=meta(),text='Please remove me from your list.'}={}){
 const calls=[]
 return {calls,fetcher:async(url,options)=>{
  calls.push({url,options})
  assert.equal(options.redirect,'error');assert.equal(options.headers.authorization,'Bearer '+token)
  const base='https://api.mail.hostinger.com/api/v1/mailboxes/ACsynthetic123/folders/INBOX/messages'
  if(url===base+'/search?page=1&perPage=2&sort=-uid'){
   assert.equal(options.method,'POST');assert.deepEqual(JSON.parse(options.body),{header:'Message-ID:'+messageId})
   return search instanceof Response?search:Response.json(search)
  }
  assert.equal(options.method,'GET')
  if(url===base+'/42')return metadata instanceof Response?metadata:Response.json({data:metadata})
  if(url===base+'/42/text')return Response.json({data:{text,html:'private html never retained',truncated:false}})
  throw Error('Unexpected provider operation')
 }}
}
function lookup(p){assert.equal(typeof hostinger.createHostingerEventLookup,'function','native lookup must be implemented');return hostinger.createHostingerEventLookup({resourceId,mailbox,token,fetcher:p.fetcher})}

test('native Message-ID is only a hint; exact search and metadata produce a fixed canonical locator',async()=>{
 const p=provider(),resolve=lookup(p)
 assert.deepEqual(await resolve(event()),{mailbox,uid:'42',folder:'INBOX',expectedMessageId:messageId})
 assert.equal(p.calls.length,2)
 assert.ok(p.calls.every(x=>!x.url.includes('999')&&!x.url.includes('Trash')&&!x.url.includes('other')))
})

test('missing, malformed and header-injected event identities fail before provider access',async()=>{
 const p=provider(),resolve=lookup(p)
 for(const input of [{},{event:'email.sent',data:{messageId}},event(''),event('42'),event('<x@test>\r\nTo:bad@test'),event('<'+ 'a'.repeat(260)+'@test>'),event({uid:42})])await assert.rejects(resolve(input))
 assert.equal(p.calls.length,0)
})

test('substring, duplicate, incomplete and malformed search results never choose the first candidate',async()=>{
 for(const result of [page([],{page:1,perPage:2,total:0,totalPages:0}),page([meta({messageId:'<other@synthetic.test>'})]),page([meta(),meta({uid:43})],{page:1,perPage:2,total:2,totalPages:1}),page([meta()],{page:1,perPage:2,total:3,totalPages:2}),{data:[meta()]},page([meta({uid:0})]),page([meta({uid:42.5})]),page([meta({path:'Trash'})]),page([meta({messageId:'<REPLY-42@synthetic.test>'})])]){
  const p=provider({search:result});await assert.rejects(lookup(p)(event()));assert.equal(p.calls.length,1)
 }
})

test('GET readback must independently confirm the exact message identity and never retrieve a body',async()=>{
 for(const metadata of [meta({uid:43}),meta({path:'Trash'}),meta({messageId:'<different@synthetic.test>'}),{}]){
  const p=provider({metadata});await assert.rejects(lookup(p)(event()));assert.equal(p.calls.length,2);assert.ok(p.calls.every(x=>!x.url.endsWith('/text')))
 }
})

test('redirects, oversized or invalid JSON, failed responses and cancellation fail closed',async()=>{
 for(const response of [new Response('',{status:302,headers:{location:'https://evil.test'}}),new Response('x'.repeat(65537)),new Response('{bad'),Response.json({}, {status:503})]){
  const p=provider({search:response});await assert.rejects(lookup(p)(event()))
 }
 const controller=new AbortController();controller.abort()
 const p=provider();await assert.rejects(lookup(p)(event(),{signal:controller.signal}));assert.equal(p.calls.length,0)
})

test('unauthenticated native notification cannot search or read the mailbox',async t=>{
 const {w}=await fixture(t),p=provider(),resolve=lookup(p)
 const adapter=createMailboxAdapter({workflow:w,mailbox,secret,resolveLocator:resolve,reader:hostinger.createHostingerReader({resourceId,mailbox,token,workflow:w,fetcher:p.fetcher})})
 await assert.rejects(adapter.receive(event(),'wrong'),/Unauthorized/);assert.equal(p.calls.length,0)
})

test('message replacement between resolution and canonical read stops before fetching text or creating a rule',async t=>{
 const {w,actor}=await fixture(t)
 await w.command(actor,{type:'outbound',id:'historical-42',recipient:'buyer@synthetic.test',provider:'hostinger',providerId:'sent-42',messageId:outgoing,evidenceRef:'synthetic-reviewed'})
 let reads=0;const p=provider(),original=p.fetcher
 p.fetcher=async(url,options)=>{
  if(url.endsWith('/42')&&++reads===2){p.calls.push({url,options});return Response.json({data:meta({messageId:'<replacement@synthetic.test>'})})}
  return original(url,options)
 }
 const adapter=createMailboxAdapter({workflow:w,mailbox,secret,resolveLocator:lookup(p),reader:hostinger.createHostingerReader({resourceId,mailbox,token,workflow:w,fetcher:p.fetcher})})
 await assert.rejects(adapter.receive(event(),secret));assert.ok(p.calls.every(x=>!x.url.endsWith('/text')))
 const state=await w.state(actor);assert.equal(state.rules.length,0);assert.equal(state.receipts.length,0)
})

test('native authenticated HTTP replay commits one synthetic opt-out and never trusts webhook preview',async t=>{
 const {w,actor,path,owner}=await fixture(t)
 await w.command(actor,{type:'outbound',id:'historical-42',recipient:'buyer@synthetic.test',provider:'hostinger',providerId:'sent-42',messageId:outgoing,evidenceRef:'synthetic-reviewed'})
 const p=provider(),app=express()
 app.use(createProviderIngress({workflow:w,mailbox,mailboxSecret:secret,mailboxLookup:lookup(p),mailboxReader:hostinger.createHostingerReader({resourceId,mailbox,token,workflow:w,fetcher:p.fetcher})}))
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)))
 const request=(auth)=>fetch(`http://127.0.0.1:${server.address().port}/providers/hostinger`,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+auth},body:JSON.stringify(event())})
 assert.equal((await request('wrong')).status,403);assert.equal(p.calls.length,0)
 for(let i=0;i<2;i++){const r=await request(secret);assert.equal(r.status,202);const body=await r.json();assert.equal(body.canSend,false);assert.equal(body.sendingEnabled,false)}
 const state=await w.state(actor);assert.equal(state.receipts.length,1);assert.equal(state.rules.length,1);assert.equal(state.rules[0].reason,'opt_out')
 assert.ok(!JSON.stringify(state).includes('forged'));assert.ok(!JSON.stringify(state).includes(token));assert.ok(!JSON.stringify(state).includes('private html'))
 const reopened=await createSuppressionWorkflow({directory:join(path,'state'),owner,sender:mailbox,storeOptions:{syncDirectory:async()=>true}})
 const replay=createMailboxAdapter({workflow:reopened,mailbox,secret,resolveLocator:lookup(p),reader:hostinger.createHostingerReader({resourceId,mailbox,token,workflow:reopened,fetcher:p.fetcher})})
 await replay.receive(event(),secret);const restored=await reopened.state(actor)
 assert.equal(restored.receipts.length,1);assert.equal(restored.rules.length,1);assert.equal(restored.revision,state.revision)
})

test('webhook stop preview cannot override a canonical non-opt-out message',async t=>{
 const {w,actor}=await fixture(t);await w.command(actor,{type:'outbound',id:'historical-42',recipient:'buyer@synthetic.test',provider:'hostinger',providerId:'sent-42',messageId:outgoing,evidenceRef:'synthetic-reviewed'})
 const p=provider({text:'Thank you, I will have a look.'})
 const adapter=createMailboxAdapter({workflow:w,mailbox,secret,resolveLocator:lookup(p),reader:hostinger.createHostingerReader({resourceId,mailbox,token,workflow:w,fetcher:p.fetcher})})
 await adapter.receive(event(),secret);const state=await w.state(actor);assert.equal(state.rules.length,1);assert.equal(state.rules[0].reason,'ambiguous');assert.equal(state.receipts[0].kind,'ambiguous')
})

test('one shared deadline cancels native lookup without starting a canonical reader or ingesting evidence',async t=>{
 const {w,actor}=await fixture(t);let signal,reads=0
 const adapter=createMailboxAdapter({workflow:w,mailbox,secret,timeoutMs:20,resolveLocator:async(input,options)=>{signal=options.signal;await new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}))},reader:async()=>{reads++;return {}}})
 await assert.rejects(adapter.receive(event(),secret),/timeout|aborted/);assert.equal(signal.aborted,true);assert.equal(reads,0);assert.equal((await w.state(actor)).receipts.length,0)
})

test('replacement during text retrieval cannot pair another message body with the original identity',async t=>{
 const {w,actor}=await fixture(t);await w.command(actor,{type:'outbound',id:'historical-42',recipient:'buyer@synthetic.test',provider:'hostinger',providerId:'sent-42',messageId:outgoing,evidenceRef:'synthetic-reviewed'})
 const p=provider(),original=p.fetcher;let replaced=false
 p.fetcher=async(url,options)=>{
  if(url.endsWith('/text'))replaced=true
  if(replaced&&url.endsWith('/42')){p.calls.push({url,options});return Response.json({data:meta({messageId:'<replacement@synthetic.test>'})})}
  return original(url,options)
 }
 const adapter=createMailboxAdapter({workflow:w,mailbox,secret,resolveLocator:lookup(p),reader:hostinger.createHostingerReader({resourceId,mailbox,token,workflow:w,fetcher:p.fetcher})})
 await assert.rejects(adapter.receive(event(),secret),/identity mismatch/)
 const state=await w.state(actor);assert.equal(state.receipts.length,0);assert.equal(state.rules.length,0)
})

test('legacy and native contracts preserve one identical evidence receipt across restart in either direction',async t=>{
 for(const nativeFirst of [false,true]){
  const {w,actor,path,owner}=await fixture(t)
  await w.command(actor,{type:'outbound',id:'historical-42',recipient:'buyer@synthetic.test',provider:'hostinger',providerId:'sent-42',messageId:outgoing,evidenceRef:'synthetic-reviewed'})
  const p=provider(),make=(workflow,native)=>createMailboxAdapter({workflow,mailbox,secret,resolveLocator:native?lookup(p):undefined,reader:hostinger.createHostingerReader({resourceId,mailbox,token,workflow,fetcher:p.fetcher})})
  const canonical={mailbox,uid:'42',folder:'INBOX'}
  await make(w,nativeFirst).receive(nativeFirst?event():canonical,secret)
  const before=await w.state(actor)
  const reopened=await createSuppressionWorkflow({directory:join(path,'state'),owner,sender:mailbox,storeOptions:{syncDirectory:async()=>true}})
  await make(reopened,!nativeFirst).receive(nativeFirst?canonical:event(),secret)
  const after=await reopened.state(actor);assert.equal(after.receipts.length,1);assert.equal(after.rules.length,1);assert.equal(after.revision,before.revision);assert.equal(after.receipts[0].payloadHash,before.receipts[0].payloadHash)
 }
})

test('ambiguous native HTTP lookup returns retryable closed response without changing the ledger',async t=>{
 const {w,actor}=await fixture(t),p=provider({search:page([meta(),meta({uid:43})],{page:1,perPage:2,total:2,totalPages:1})}),app=express()
 app.use(createProviderIngress({workflow:w,mailbox,mailboxSecret:secret,mailboxLookup:lookup(p),mailboxReader:hostinger.createHostingerReader({resourceId,mailbox,token,workflow:w,fetcher:p.fetcher})}))
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)))
 const r=await fetch(`http://127.0.0.1:${server.address().port}/providers/hostinger`,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+secret},body:JSON.stringify(event())})
 assert.equal(r.status,503);const body=await r.json();assert.equal(body.canSend,false);assert.equal(body.sendingEnabled,false)
 assert.equal((await w.state(actor)).receipts.length,0);assert.equal(p.calls.length,1)
})
