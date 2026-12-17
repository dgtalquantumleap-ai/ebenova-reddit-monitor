import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createFacebookPhotoTransport} from '../lib/growth/facebook-photo-transport.js'
import {renderSocialGraphic} from '../lib/growth/image-template.js'
const id='1535057569681552',token='synthetic-page-token-never-real',now=()=> '2026-12-03T15:00:00.000Z'
const png=await renderSocialGraphic({headline:'Walk-ins or appointments?'},undefined,{publication:true})
const job={pageId:id,caption:'An approved example caption for salon owners.',altText:'An illustrative walk-in policy question.',image:png.toString('base64'),scheduledFor:'2026-12-03T16:00:00.000Z'}
const json=body=>new Response(JSON.stringify(body),{headers:{'content-type':'application/json'}})
test('transport is off by default and cannot write without the fixed Page identity',async()=>{
 let calls=0
 const disabled=createFacebookPhotoTransport({token,fetchImpl:async()=>{calls++},now})
 await assert.rejects(disabled.create(job),/disabled/);assert.equal(calls,0)
 const wrong=createFacebookPhotoTransport({token,enabled:true,now,fetchImpl:async()=>{calls++;return json({id:'1182972921567439',name:'Other Page'})}})
 await assert.rejects(wrong.create(job),/unavailable/);assert.equal(calls,1)
})
test('photo request is fixed, binary, scheduled, redirect-refusing and secret-safe',async()=>{
 const seen=[]
 const t=createFacebookPhotoTransport({token,enabled:true,now,fetchImpl:async(url,options)=>{
  seen.push(url);assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Bearer '+token);assert.ok(options.signal);assert.ok(!url.includes(token))
  if(options.method==='GET')return json({id,name:'Ebenova Front Desk'})
  assert.equal(url,`https://graph.facebook.com/v27.0/${id}/photos`)
  assert.equal(options.body.get('published'),'false');assert.equal(options.body.get('caption'),job.caption)
  assert.equal(options.body.get('alt_text_custom'),job.altText);assert.equal(options.body.get('scheduled_publish_time'),'1796313600')
  assert.deepEqual(Buffer.from(await options.body.get('source').arrayBuffer()),png)
  assert.equal(options.body.get('unpublished_content_type'),'SCHEDULED');assert.equal(options.body.has('url'),false)
  return json({id:'9001',post_id:id+'_9002'})
 }})
 assert.deepEqual(await t.create(job),{photoId:'9001',postId:id+'_9002'});assert.equal(seen.length,2)
 assert.ok(!JSON.stringify(t.status()).includes(token))
})
test('no token/page/endpoint overrides, invalid PNG or outside-window time can reach the provider',async()=>{
 let calls=0;const t=createFacebookPhotoTransport({token,enabled:true,now,fetchImpl:async()=>{calls++}})
 for(const change of [{pageId:'1182972921567439'},{token:'override'},{url:'https://evil.test'},{image:Buffer.from('invalid').toString('base64')},{scheduledFor:'2026-12-03T15:01:00.000Z'}])await assert.rejects(t.create({...job,...change}))
 assert.equal(calls,0)
})
test('network, oversized, redirect and malformed responses never expose tokens',async()=>{
 for(const fetchImpl of [async()=>{throw Error(token)},async()=>new Response('x'.repeat(70000)),async()=>new Response('{}',{status:302}),async()=>json({id,name:token})]){
  const t=createFacebookPhotoTransport({token,enabled:true,now,fetchImpl});await assert.rejects(t.create(job),e=>!e.message.includes(token))
 }
})
test('disconnect during identity check prevents POST',async()=>{
 let finish,calls=0
 const t=createFacebookPhotoTransport({token,enabled:true,now,fetchImpl:async()=>{calls++;return new Promise(r=>finish=r)}})
 const pending=t.create(job);await Promise.resolve();t.disconnect();finish(json({id,name:'Ebenova Front Desk'}))
 await assert.rejects(pending);assert.equal(calls,1)
})
test('readback only accepts fixed-Page post IDs, uses GET and returns no raw provider body',async()=>{
 let calls=0;const t=createFacebookPhotoTransport({token,enabled:true,now,fetchImpl:async(url,options)=>{
  calls++;assert.equal(options.method,'GET')
  return url.includes('/9001?')?json({id:'9001',from:{id},name:job.caption,alt_text_custom:job.altText}):json({id:id+'_9002',from:{id},message:job.caption,is_published:false,scheduled_publish_time:1796313600,permalink_url:'https://www.facebook.com/'+id+'/posts/9002',attachments:{data:[{target:{id:'9001'}}]}})
 }})
 await assert.rejects(t.read({photoId:'9001',postId:'1182972921567439_9002'}));assert.equal(calls,0)
 const r=await t.read({photoId:'9001',postId:id+'_9002'});assert.equal(r.photo.id,'9001');assert.equal(r.post.id,id+'_9002');assert.equal(calls,2)
})
