import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createGrowthStore} from '../lib/growth/store.js'
import {createEditorialImporter} from '../lib/growth/editorial.js'
import {createGrowthWorkflow} from '../lib/growth/workflow.js'
import {frontDeskWeek} from '../content/frontdesk-week-one.js'
import {createFacebookDelivery} from '../lib/growth/facebook-delivery.js'
const actor={workspace:'ebenova-frontdesk',principal:'internal-operator'},pageId='1535057569681552'
export async function deliveryFixture({enabled=true}={}){
 const path=join(await mkdtemp(join(tmpdir(),'facebook-delivery-')),'state.json'),now=()=> '2026-12-03T15:00:00.000Z'
 const store=await createGrowthStore(path,{now}),workflow=createGrowthWorkflow({store,now})
 const imported=await createEditorialImporter({store,now})(actor,frontDeskWeek),packId=imported.packIds[0]
 const pack=(await store.read()).packs[packId],index=pack.drafts.findIndex(d=>d.channel==='facebook')
 await workflow.edit(actor,packId,{version:1,index,body:pack.drafts[index].body,status:'reviewed'})
 let creates=0,reads=0,accepted,createImpl,readImpl
 const provider={async create(j){creates++;accepted=j;if(createImpl)return createImpl(j);return {photoId:'9001',postId:pageId+'_9002'}},async read(ref){reads++;if(readImpl)return readImpl(ref);return {photo:{id:ref.photoId,from:{id:pageId},name:accepted.caption,alt_text_custom:accepted.altText},post:{id:ref.postId,from:{id:pageId},message:accepted.caption,is_published:false,scheduled_publish_time:Date.parse(accepted.scheduledFor)/1000,permalink_url:'https://www.facebook.com/'+pageId+'/posts/9002',attachments:{data:[{target:{id:ref.photoId}}]}}}}}
 const delivery=await createFacebookDelivery({store,provider,enabled,now})
 const prepare=()=>delivery.prepare(actor,{packId,index,version:2})
 const approve=j=>delivery.approve(actor,{id:j.id,revision:j.revision,scheduledFor:'2026-12-03T16:00:00.000Z',acknowledge:true})
 return {path,store,workflow,delivery,provider,prepare,approve,now,packId,index,creates:()=>creates,reads:()=>reads,onCreate:fn=>createImpl=fn,onRead:fn=>readImpl=fn}
}
test('separate exact approval and current source policy precede any provider create',async()=>{
 const f=await deliveryFixture(),j=await f.prepare()
 await assert.rejects(f.delivery.dispatch(actor,{id:j.id,revision:j.revision}),/approval/)
 await assert.rejects(f.delivery.approve({...actor,workspace:'another'},{}),/Unauthorized/)
 await assert.rejects(f.delivery.approve(actor,{id:j.id,revision:j.revision,scheduledFor:'2026-12-03T16:00:00.000Z',acknowledge:false}))
 const approved=await f.approve(j),result=await f.delivery.dispatch(actor,{id:j.id,revision:approved.revision})
 assert.equal(result.status,'scheduled');assert.ok(result.verifiedAt);assert.equal(result.originalBytesVerified,false)
 assert.equal(f.creates(),1);assert.equal(f.reads(),1)
 assert.deepEqual(await f.delivery.dispatch(actor,{id:j.id,revision:result.revision}),result);assert.equal(f.creates(),1)
})
test('disabled transport cannot reserve submission or contact a provider',async()=>{
 const f=await deliveryFixture({enabled:false}),a=await f.approve(await f.prepare())
 const before=await f.store.read();await assert.rejects(f.delivery.dispatch(actor,{id:a.id,revision:a.revision}),/disabled/)
 assert.deepEqual(await f.store.read(),before);assert.equal(f.creates(),0)
})
test('changed draft and expired/revoked evidence block submission',async()=>{
 for(const change of ['draft','rights','expired','body']){
  const f=await deliveryFixture(),a=await f.approve(await f.prepare())
  await f.store.transact(s=>{if(change==='draft')s.packs[f.packId].drafts[f.index].body+=' Changed.';else if(change==='rights')s.evidence[0].rightsConfirmed=false;else if(change==='expired')s.evidence[0].validUntil=f.now();else s.evidence[0].body+=' Changed.'})
  const r=await f.delivery.dispatch(actor,{id:a.id,revision:a.revision});assert.equal(r.status,'failed_preflight');assert.equal(f.creates(),0)
 }
})
test('mutating an approved delivery snapshot cannot send different caption, alt text or Page',async()=>{
 for(const change of [j=>j.caption+=' Unapproved',j=>j.altText+=' Unapproved',j=>j.pageId='1182972921567439',j=>j.imageHash='0'.repeat(64)]){
  const f=await deliveryFixture(),a=await f.approve(await f.prepare())
  await f.store.transact(s=>change(s.facebookDelivery.jobs[a.id]))
  const r=await f.delivery.dispatch(actor,{id:a.id,revision:a.revision})
  assert.equal(r.status,'failed_preflight');assert.equal(f.creates(),0)
 }
})
test('concurrent dispatch, timeout and repeated preparation never cause duplicate creation',async()=>{
 const f=await deliveryFixture(),a=await f.approve(await f.prepare());let finish
 f.onCreate(()=>new Promise(resolve=>finish=resolve))
 const first=f.delivery.dispatch(actor,{id:a.id,revision:a.revision})
 while(!finish)await new Promise(resolve=>setImmediate(resolve))
 const second=f.delivery.dispatch(actor,{id:a.id,revision:a.revision})
 finish({photoId:'9001',postId:pageId+'_9002'})
 const results=await Promise.allSettled([first,second]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(f.creates(),1)
 assert.equal((await f.prepare()).id,a.id)
})
test('timeout after possible acceptance has no automatic retry or fabricated provider ID',async()=>{
 const f=await deliveryFixture(),a=await f.approve(await f.prepare());f.onCreate(()=>{throw Error('secret-token')})
 const r=await f.delivery.dispatch(actor,{id:a.id,revision:a.revision});assert.equal(r.status,'uncertain');assert.equal(r.ref,undefined)
 await assert.rejects(f.delivery.dispatch(actor,{id:r.id,revision:r.revision}),/reconcile/i)
 const reconciled=await f.delivery.reconcile(actor,{id:r.id,revision:r.revision});assert.equal(reconciled.status,'uncertain');assert.equal(f.reads(),0)
 assert.ok(!JSON.stringify(await f.store.read()).includes('secret-token'));assert.equal(f.creates(),1)
})
test('known IDs support GET-only reconciliation after failed readback',async()=>{
 const f=await deliveryFixture(),a=await f.approve(await f.prepare());f.onRead(()=>{throw Error('private-provider-error')})
 const r=await f.delivery.dispatch(actor,{id:a.id,revision:a.revision});assert.equal(r.status,'uncertain');assert.ok(r.ref)
 f.onRead(null);const verified=await f.delivery.reconcile(actor,{id:r.id,revision:r.revision});assert.equal(verified.status,'scheduled');assert.equal(f.creates(),1)
 assert.ok(!JSON.stringify(await f.store.read()).includes('private-provider-error'))
})
test('wrong Page, altered caption, alt text, media or time cannot verify delivery',async()=>{
 for(const mutate of [r=>r.photo.from.id='1182972921567439',r=>r.post.message+=' Changed',r=>r.photo.alt_text_custom+=' Changed',r=>r.post.attachments.data[0].target.id='9999',r=>r.post.scheduled_publish_time++]){
  const f=await deliveryFixture(),a=await f.approve(await f.prepare()),original=f.provider.read
  // Capture the normal read function before overriding the injected provider.
  f.provider.read=async ref=>{const r=await original(ref);mutate(r);return r}
  assert.equal((await f.delivery.dispatch(actor,{id:a.id,revision:a.revision})).status,'uncertain')
 }
})
test('restart retains a spent submission intent and requires reconciliation',async()=>{
 const f=await deliveryFixture(),a=await f.approve(await f.prepare())
 await f.store.transact(s=>{const j=s.facebookDelivery.jobs[a.id];j.status='submitting';j.attempted=true;j.revision++;s.audit.push({type:'facebook_delivery.submitting',jobId:j.id,at:f.now()})})
 const reopened=await createGrowthStore(f.path,{now:f.now}),delivery=await createFacebookDelivery({store:reopened,provider:f.provider,enabled:true,now:f.now})
 const j=(await delivery.list(actor)).jobs[0];assert.equal(j.status,'uncertain')
 await assert.rejects(delivery.dispatch(actor,{id:j.id,revision:j.revision}),/reconcile/i);assert.equal(f.creates(),0)
})
test('cancellation before dispatch sends nothing and preserves existing seven packs',async()=>{
 const f=await deliveryFixture(),before=(await f.store.read()).packs,a=await f.approve(await f.prepare())
 const c=await f.delivery.cancel(actor,{id:a.id,revision:a.revision});assert.equal(c.status,'cancelled')
 await assert.rejects(f.delivery.dispatch(actor,{id:c.id,revision:c.revision}));assert.equal(f.creates(),0)
 assert.deepEqual((await f.store.read()).packs,before)
})
test('orphaned, forged or deleted delivery records fail closed on reopening',async()=>{
 for(const corrupt of [s=>delete s.facebookDelivery,s=>s.facebookDelivery.jobs[Object.keys(s.facebookDelivery.jobs)[0]].imageHash='0'.repeat(64),s=>s.facebookDelivery.jobs[Object.keys(s.facebookDelivery.jobs)[0]].pageId='1182972921567439']){
  const f=await deliveryFixture();await f.prepare();const s=JSON.parse(await readFile(f.path,'utf8'));corrupt(s);await writeFile(f.path,JSON.stringify(s))
  const reopened=await createGrowthStore(f.path,{now:f.now});await assert.rejects(createFacebookDelivery({store:reopened,provider:f.provider,enabled:true,now:f.now}),/Invalid Facebook delivery state/)
 }
})
