import test from 'node:test'
import assert from 'node:assert/strict'
import {createHostingerEventLookup,createHostingerReader} from '../lib/email-suppression/hostinger-reader.js'

test('rejected provider responses cancel their unread streams in lookup and metadata reader',async()=>{
 for(const kind of ['lookup','reader'])for(const status of [302,403,429,503]){
  let cancelled=0
  const stream=new ReadableStream({cancel(){cancelled++}})
  const options={resourceId:'ACsynthetic123',mailbox:'info@synthetic.test',token:'t'.repeat(64),fetcher:async()=>new Response(stream,{status})}
  const invoke=kind==='lookup'?()=>createHostingerEventLookup(options)({event:'message.received',data:{messageId:'<synthetic@test.invalid>'}}):()=>createHostingerReader({...options,workflow:{}})({mailbox:options.mailbox,uid:'42',folder:'INBOX'})
  await assert.rejects(invoke(),/Mailbox read unavailable/);assert.equal(cancelled,1)
 }
})

test('cancellation failure cannot replace the sanitized provider-read failure',async()=>{
 const read=createHostingerEventLookup({resourceId:'ACsynthetic123',mailbox:'info@synthetic.test',token:'t'.repeat(64),fetcher:async()=>new Response(new ReadableStream({cancel(){throw Error('private upstream details')}}),{status:503})})
 await assert.rejects(read({event:'message.received',data:{messageId:'<synthetic@test.invalid>'}}),error=>error.message==='Mailbox read unavailable')
})
