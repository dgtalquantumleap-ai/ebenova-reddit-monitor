import test from 'node:test'
import assert from 'node:assert/strict'
import {createHostingerEventLookup,createHostingerReader} from '../lib/email-suppression/hostinger-reader.js'
const resource='AC5ed02b232e8efca3454a285c9e86',base=`https://api.mail.hostinger.com/api/v1/mailboxes/${resource}/folders/INBOX/messages`,origin='https://ebenova-acquisition-mail-reader.utsutc.workers.dev'
const secret='synthetic-relay-secret-'.repeat(3),token='synthetic-provider-token-'.repeat(3),now=()=>Date.parse('2026-12-09T19:00:00Z'),id='<reply@synthetic.test>'
async function functions(){let m;try{m=await import('../lib/email-suppression/mailbox-relay.js')}catch(error){if(error.code!=='ERR_MODULE_NOT_FOUND')throw error}assert.equal(typeof m?.createMailboxRelay,'function','reviewable isolated relay must exist');return m}
async function setup(options={}){
 const {createMailboxRelay,createMailboxRelayTransport}=await functions(),calls=[],requests=[]
 const relay=createMailboxRelay({enabled:true,token,secret,now,fetcher:async(url,opts)=>{
  calls.push({url,opts});assert.equal(opts.redirect,'manual');assert.equal(opts.headers.authorization,'Bearer '+token)
  const meta={uid:42,path:'INBOX',messageId:id,from:{address:'buyer@synthetic.test',name:'PRIVATE NAME'},inReplyTo:'<out@synthetic.test>',subject:'PRIVATE SUBJECT'}
  if(url===base+'/search?page=1&perPage=2&sort=-uid')return Response.json({data:[meta],pagination:{page:1,perPage:2,total:1,totalPages:1}})
  if(url===base+'/42')return Response.json({data:meta})
  if(url===base+'/42/text')return Response.json({data:{text:'stop',html:'PRIVATE HTML',truncated:false}})
  throw Error('Unexpected provider operation')
 },...options})
 const fetcher=createMailboxRelayTransport({origin,secret,now,fetcher:async(url,opts)=>{requests.push({url,opts});return relay(new Request(url,opts))}})
 return {relay,fetcher,calls,requests,createMailboxRelayTransport}
}

test('disabled relay and unsigned requests never contact Hostinger',async()=>{
 const s=await setup({enabled:false});await assert.rejects(s.fetcher(base+'/42',{method:'GET'}));assert.equal(s.calls.length,0)
 const active=await setup();const r=await active.relay(new Request(origin+'/read',{method:'POST',body:'{}'}));assert.equal(r.status,401);assert.equal(active.calls.length,0)
})

test('relay forwards only fixed search and metadata GET and removes unnecessary fields',async()=>{
 const s=await setup(),r=await s.fetcher(base+'/42',{method:'GET'}),body=await r.json()
 assert.equal(body.data.uid,42);assert.equal(body.data.subject,undefined);assert.equal(body.data.from.name,undefined)
 assert.ok(!JSON.stringify(s.requests).includes(token));assert.equal(s.calls.length,1)
})

test('arbitrary hosts, resource/folder/UID overrides, send and delete fail before relay access',async()=>{
 const s=await setup()
 for(const [url,method] of [['https://evil.test','GET'],[base.replace(resource,'ACother12345')+'/42','GET'],[base.replace('INBOX','Trash')+'/42','GET'],[base+'/../42','GET'],[base+'/0','GET'],[base+'/42','DELETE'],[base+'/send','POST'],[base+'/42?override=1','GET']])await assert.rejects(s.fetcher(url,{method}))
 assert.equal(s.requests.length,0);assert.equal(s.calls.length,0)
})

test('signed request body, time and path cannot be altered; reads expire after sixty seconds',async()=>{
 const s=await setup();await s.fetcher(base+'/42',{method:'GET'});const original=s.requests[0]
 for(const [url,opts] of [[origin+'/read',{...original.opts,body:'{"op":"text","uid":42}'}],[origin+'/read?x=1',original.opts],[origin+'/send',original.opts]]){
  const r=await s.relay(new Request(url,opts));assert.ok([401,404].includes(r.status))
 }
 const stale=await setup({now:()=>now()+61000});const r=await stale.relay(new Request(original.url,original.opts));assert.equal(r.status,401);assert.equal(stale.calls.length,0)
 assert.equal(s.calls.length,1)
})

test('provider failures cancel unread data and return only generic no-store failure',async()=>{
 let cancelled=0;const s=await setup({fetcher:async()=>new Response(new ReadableStream({cancel(){cancelled++}}),{status:503})})
 await assert.rejects(s.fetcher(base+'/42',{method:'GET'}),/Mailbox relay unavailable/);assert.equal(cancelled,1)
 const req=s.requests[0],r=await s.relay(new Request(req.url,req.opts));assert.equal(r.headers.get('cache-control'),'no-store');assert.ok(!JSON.stringify(await r.json()).includes(token))
})

test('provider response size is bounded and relay client ignores upstream error details',async()=>{
 const s=await setup({fetcher:async()=>new Response('x'.repeat(65537))});await assert.rejects(s.fetcher(base+'/42',{method:'GET'}),/Mailbox relay unavailable/)
})

test('native mapper and canonical reader work through relay without a provider token on the client',async()=>{
 const s=await setup(),options={resourceId:resource,mailbox:'info@ebenova.net',token:'relay-client-placeholder-'.repeat(3),fetcher:s.fetcher}
 const locator=await createHostingerEventLookup(options)({event:'message.received',data:{messageId:id}})
 assert.deepEqual(locator,{mailbox:options.mailbox,uid:'42',folder:'INBOX',expectedMessageId:id})
 const reader=createHostingerReader({...options,workflow:{store:{read:async()=>({outbound:[{recipient:'buyer@synthetic.test'}]})}}})
 const result=await reader(locator);assert.equal(result.text,'stop');assert.equal(result.messageId,id)
 assert.ok(!JSON.stringify(result).includes('PRIVATE'));assert.ok(s.calls.every(x=>x.opts.method==='GET'||x.url.endsWith('/search?page=1&perPage=2&sort=-uid')))
})

test('signed request expires while its body is delayed and cannot start a provider read',async()=>{
 const s=await setup();await s.fetcher(base+'/42',{method:'GET'});const signed=s.requests[0]
 let clock=now(),providerReads=0
 const {createMailboxRelay}=await functions(),relay=createMailboxRelay({enabled:true,token,secret,now:()=>clock,fetcher:async()=>{providerReads++;return Response.json({data:{}})}})
 const delayed=new ReadableStream({pull(c){clock+=61000;c.enqueue(new TextEncoder().encode(signed.opts.body));c.close()}})
 const r=await relay(new Request(signed.url,{...signed.opts,body:delayed,duplex:'half'}));assert.equal(r.status,401);assert.equal(providerReads,0)
})

test('malformed nested provider metadata and pagination cannot escape the projection',async()=>{
 for(const data of [{uid:42,path:'INBOX',messageId:id,from:{address:{private:'LEAK'}},inReplyTo:null},{uid:42,path:'INBOX',messageId:id,from:{address:'buyer@synthetic.test'},inReplyTo:{private:'LEAK'}}]){
  const s=await setup({fetcher:async()=>Response.json({data})});await assert.rejects(s.fetcher(base+'/42',{method:'GET'}),/Mailbox relay unavailable/)
 }
 const s=await setup({fetcher:async()=>Response.json({data:[],pagination:{page:{private:'LEAK'},perPage:2,total:0,totalPages:0}})})
 await assert.rejects(s.fetcher(base+'/search?page=1&perPage=2&sort=-uid',{method:'POST',body:JSON.stringify({header:'Message-ID:'+id})}),/Mailbox relay unavailable/)
})

test('Workers upstream fetch uses supported manual mode and rejects redirects without following them',async()=>{
 let requestedRedirect,cancelled=0,calls=0
 const s=await setup({fetcher:async(url,options)=>{calls++;requestedRedirect=options.redirect;return new Response(new ReadableStream({cancel(){cancelled++}}),{status:302,headers:{location:'https://untrusted.test'}})}})
 await assert.rejects(s.fetcher(base+'/42',{method:'GET'}),/Mailbox relay unavailable/)
 assert.equal(requestedRedirect,'manual');assert.equal(calls,1);assert.equal(cancelled,1)
})
