import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createGrowthStore} from '../lib/growth/store.js'
import {createGrowthWorkflow} from '../lib/growth/workflow.js'
import {createSchedulingWorkflow} from '../lib/growth/scheduling.js'

const actor={workspace:'ebenova-frontdesk',principal:'internal-operator'}
const sample={themes:[{title:'Business questions',observation:'Ebenova handles business questions.',hypothesis:'Salon owners may need this support.',evidenceIds:['owned-frontdesk']}],drafts:['linkedin','facebook','instagram'].map(channel=>({channel,title:'Help while you work',body:'Explore an AI front desk for business questions and callback requests.',evidenceIds:['owned-frontdesk'],visualBrief:{format:'single_image',headline:'Answer questions while you work',concept:'A branded illustrative question card for salon owners.',altText:'An illustrative question card for salon owners.'}})),websiteBrief:{title:'Explain integrations',body:'Explain supported booking connections and confirmation requirements.',evidenceIds:['owned-booking']}}
async function fixture(){
 const dir=await mkdtemp(join(tmpdir(),'growth-scheduling-')),path=join(dir,'state.json');let time=Date.now()
 const now=()=>new Date(time).toISOString(),store=await createGrowthStore(path,{now})
 const workflow=createGrowthWorkflow({store,now,generate:async()=>({ok:true,text:JSON.stringify(sample),model:'synthetic-test'})})
 const pack=await workflow.generate(actor,{requestId:'schedule-fixture',evidenceIds:['owned-frontdesk','owned-booking']})
 await workflow.edit(actor,pack.id,{version:pack.version,index:1,body:sample.drafts[1].body,status:'reviewed'})
 const scheduler=createSchedulingWorkflow({store,now})
 const prepare=()=>scheduler.prepare(actor,{packId:pack.id,index:1,version:2})
 const approve=job=>scheduler.approve(actor,{id:job.id,revision:job.revision,scheduledFor:new Date(time+3600000).toISOString(),acknowledge:true})
 return {store,path,workflow,pack,scheduler,prepare,approve,now,advance:ms=>{time+=ms}}
}
test('exact reviewed Facebook snapshot requires explicit timed approval; simulator never publishes externally',async()=>{
 const f=await fixture(),job=await f.prepare()
 assert.equal(job.status,'awaiting_approval');assert.equal(job.page.name,'Ebenova Front Desk');assert.ok(job.imageHash);assert.ok(job.caption.includes('callback'));assert.ok(!('image' in job))
 await assert.rejects(f.scheduler.dispatch(actor,{id:job.id,revision:job.revision}),/approval/)
 await assert.rejects(f.scheduler.approve(actor,{id:job.id,revision:1,scheduledFor:f.now(),acknowledge:false}))
 const approved=await f.approve(job),scheduled=await f.scheduler.dispatch(actor,{id:job.id,revision:approved.revision})
 assert.equal(scheduled.status,'scheduled');assert.equal(scheduled.mode,'simulation_only')
 f.advance(3600001);assert.equal((await f.scheduler.reconcile(actor,{id:job.id,revision:scheduled.revision})).status,'published_simulated')
 assert.equal((await f.store.read()).scheduling.provider[job.id].creates,1)
})
test('concurrent prepares and dispatch retries create exactly one simulated post',async()=>{
 const f=await fixture(),jobs=await Promise.all([f.prepare(),f.prepare()]);assert.equal(jobs[0].id,jobs[1].id)
 const a=await f.approve(jobs[0]),results=await Promise.allSettled([f.scheduler.dispatch(actor,{id:a.id,revision:a.revision}),f.scheduler.dispatch(actor,{id:a.id,revision:a.revision})])
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
 const scheduled=(await f.scheduler.list(actor)).jobs[0]
 assert.equal((await f.scheduler.dispatch(actor,{id:a.id,revision:scheduled.revision})).status,'scheduled')
 assert.equal((await f.store.read()).scheduling.provider[a.id].creates,1)
})
test('edits invalidate approval; wrong tenant, non-Facebook and unreviewed drafts cannot prepare',async()=>{
 const f=await fixture(),a=await f.approve(await f.prepare())
 await f.workflow.edit(actor,f.pack.id,{version:2,index:1,body:'Updated business questions and callback requests for salon owners.',status:'reviewed'})
 await assert.rejects(f.scheduler.dispatch(actor,{id:a.id,revision:a.revision}),/changed/)
 await assert.rejects(f.scheduler.prepare({...actor,workspace:'other'},{packId:f.pack.id,index:1,version:3}))
 await assert.rejects(f.scheduler.prepare(actor,{packId:f.pack.id,index:0,version:3}),/reviewed Facebook/)
 await f.workflow.edit(actor,f.pack.id,{version:3,index:1,body:sample.drafts[1].body,status:'draft'})
 await assert.rejects(f.scheduler.prepare(actor,{packId:f.pack.id,index:1,version:4}),/reviewed Facebook/)
 assert.deepEqual((await f.store.read()).scheduling.provider,{})
})
test('schedule limits, explicit acknowledgement and optimistic versions are enforced',async()=>{
 const f=await fixture(),j=await f.prepare()
 for(const scheduledFor of [f.now(),new Date(Date.parse(f.now())+31*86400000).toISOString()])await assert.rejects(f.scheduler.approve(actor,{id:j.id,revision:1,scheduledFor,acknowledge:true}),/10 minutes.*30 days/)
 await assert.rejects(f.scheduler.approve(actor,{id:j.id,revision:8,scheduledFor:new Date(Date.parse(f.now())+3600000).toISOString(),acknowledge:true}),/version/)
 const a=await f.approve(j);await assert.rejects(f.approve(j),/version/)
 await assert.rejects(f.scheduler.approve(actor,{id:a.id,revision:a.revision,scheduledFor:new Date(Date.parse(f.now())+3600000).toISOString(),acknowledge:true}),/awaiting/)
})
test('timeout after acceptance reconciles after restart without another create',async()=>{
 const f=await fixture(),a=await f.approve(await f.prepare())
 const uncertain=await f.scheduler.dispatch(actor,{id:a.id,revision:a.revision,scenario:'timeout_after_accept'})
 assert.equal(uncertain.status,'uncertain')
 await assert.rejects(f.scheduler.dispatch(actor,{id:a.id,revision:uncertain.revision}),/reconcile/)
 const restored=await createGrowthStore(f.path,{now:f.now}),scheduler=createSchedulingWorkflow({store:restored,now:f.now})
 const reconciled=await scheduler.reconcile(actor,{id:a.id,revision:uncertain.revision})
 assert.equal(reconciled.status,'scheduled');assert.equal((await restored.read()).scheduling.provider[a.id].creates,1)
})
test('timeout before acceptance remains uncertain, never blindly resubmits; rejection stays failed',async()=>{
 const f=await fixture(),a=await f.approve(await f.prepare())
 const u=await f.scheduler.dispatch(actor,{id:a.id,revision:a.revision,scenario:'timeout_before_accept'})
 assert.equal((await f.scheduler.reconcile(actor,{id:a.id,revision:u.revision})).status,'uncertain')
 assert.deepEqual((await f.store.read()).scheduling.provider,{})
 const g=await fixture(),b=await g.approve(await g.prepare())
 assert.equal((await g.scheduler.dispatch(actor,{id:b.id,revision:b.revision,scenario:'reject'})).status,'failed')
})
test('cancellation before dispatch and after scheduling is verified; cancelled snapshots cannot dispatch',async()=>{
 for(const send of [false,true]){
  const f=await fixture();let j=await f.approve(await f.prepare())
  if(send)j=await f.scheduler.dispatch(actor,{id:j.id,revision:j.revision})
  const c=await f.scheduler.cancel(actor,{id:j.id,revision:j.revision});assert.equal(c.status,'cancelled')
  await assert.rejects(f.scheduler.dispatch(actor,{id:c.id,revision:c.revision}),/approval/)
  f.advance(7200000);assert.equal((await f.scheduler.reconcile(actor,{id:c.id,revision:c.revision})).status,'cancelled')
 }
})
test('wrong provider readback cannot be marked verified and does not resend',async()=>{
 const f=await fixture(),a=await f.approve(await f.prepare()),s=await f.scheduler.dispatch(actor,{id:a.id,revision:a.revision})
 await f.store.transact(state=>{state.scheduling.provider[a.id].caption='Different caption'})
 const result=await f.scheduler.reconcile(actor,{id:a.id,revision:s.revision});assert.equal(result.status,'uncertain');assert.equal(result.lastError,'Simulated provider readback mismatch')
 assert.equal((await f.store.read()).scheduling.provider[a.id].creates,1)
})
test('corrupted PNG and missing ledger fail closed on restart',async()=>{
 const f=await fixture(),j=await f.prepare(),saved=JSON.parse(await readFile(f.path,'utf8'))
 saved.scheduling.jobs[j.id].image='AA=='
 await writeFile(f.path,JSON.stringify(saved));await assert.rejects(createGrowthStore(f.path),/scheduling/)
 delete saved.scheduling;await writeFile(f.path,JSON.stringify(saved));await assert.rejects(createGrowthStore(f.path),/scheduling/)
})
test('interrupted submissions recover as uncertain, and cancellation cannot race a submission',async()=>{
 const f=await fixture(),a=await f.approve(await f.prepare())
 const results=await Promise.allSettled([f.scheduler.dispatch(actor,{id:a.id,revision:a.revision}),f.scheduler.cancel(actor,{id:a.id,revision:a.revision})])
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
 await f.store.transact(s=>{s.scheduling.jobs[a.id].status='submitting'})
 const restored=await createGrowthStore(f.path,{now:f.now}),scheduler=createSchedulingWorkflow({store:restored,now:f.now}),j=(await scheduler.list(actor)).jobs[0]
 assert.equal(j.status,'uncertain');assert.equal((await scheduler.reconcile(actor,{id:j.id,revision:j.revision})).status,'scheduled')
})
test('expired permission, corrupted image and approval too near its time block dispatch without side effects',async()=>{
 for(const reason of ['expiry','image','time']){
  const f=await fixture(),a=await f.approve(await f.prepare())
  if(reason==='time')f.advance(3600000)
  else await f.store.transact(s=>{if(reason==='image')s.scheduling.jobs[a.id].image='AA==';else s.evidence.find(e=>e.id==='owned-frontdesk').validUntil=f.now()})
  await assert.rejects(f.scheduler.dispatch(actor,{id:a.id,revision:a.revision}))
  assert.deepEqual((await f.store.read()).scheduling.provider,{})
 }
})
test('concurrent draft edits between reservation and acceptance stop the simulated provider create',async()=>{
 const f=await fixture(),a=await f.approve(await f.prepare())
 const [result]=await Promise.all([f.scheduler.dispatch(actor,{id:a.id,revision:a.revision}),f.workflow.edit(actor,f.pack.id,{version:2,index:1,body:sample.drafts[1].body,status:'draft'})])
 assert.equal(result.status,'failed');assert.match(result.lastError,/changed/)
 assert.deepEqual((await f.store.read()).scheduling.provider,{})
})
