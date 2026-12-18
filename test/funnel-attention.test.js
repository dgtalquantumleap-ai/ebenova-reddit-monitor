import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const now=Date.parse('2026-12-18T10:00:00Z'),MINUTE=60000,DAY=86400000
const journey=randomUUID(),actor={workspace:'ebenova-frontdesk',principal:'internal-operator'}
const row=(source,type,ago=40*MINUTE,id=journey)=>({source,received:now-ago,event:{schema:1,environment:'production',eventId:randomUUID(),journeyId:id,market:'CA',businessCountry:null,type,occurredAt:new Date(now-ago).toISOString(),reference:'f'.repeat(64)}})
const library=async()=>import('../lib/growth/funnel-attention.js')

test('attention distinguishes confirmed validation from possible abandonment and resolves linked completion in either order',async()=>{
 const {signupAttention}=await library(),start=row('canada','signup_started'),failed=row('canada','validation_failed',5*MINUTE)
 const view=signupAttention([row('website','signup_clicked'),start,failed,failed],{now})
 assert.equal(view.total,1);assert.equal(view.items[0].status,'validation_failed');assert.equal(view.items[0].lastStep,'validation_failed');assert.equal(view.items[0].source,'canada');assert.equal(view.items[0].steps.signup_clicked,true)
 for(const rows of [[row('canada','signup_created',10*MINUTE),failed,start],[start,failed,row('canada','signup_created',2*MINUTE)]])assert.equal(signupAttention(rows,{now}).total,0)
 const incomplete=signupAttention([start],{now});assert.equal(incomplete.items[0].status,'possibly_left');assert.equal(incomplete.items[0].lastStep,'signup_started')
})
test('30-minute boundary, visits, native service separation and exact handoff links do not invent completion',async()=>{
 const {signupAttention}=await library()
 assert.equal(signupAttention([row('canada','signup_started',30*MINUTE-1)],{now}).inProgress,1)
 assert.equal(signupAttention([row('canada','signup_started',30*MINUTE)],{now}).total,1)
 assert.equal(signupAttention([row('website','visit',50*MINUTE)],{now}).total,0)
 const rows=[row('website','signup_clicked'),row('canada','signup_started'),row('us','signup_created')]
 assert.equal(signupAttention(rows,{now}).items[0].source,'canada');assert.equal(signupAttention(rows,{now}).total,1)
 assert.equal(signupAttention([row('canada','signup_started'),row('canada','signup_created',2*MINUTE,randomUUID())],{now}).total,1)
})
test('attention is bounded and excludes expired rows, raw identifiers, input fields and provider text',async()=>{
 const {signupAttention}=await library(),rows=Array.from({length:55},()=>row('us','validation_failed',MINUTE,randomUUID()))
 const view=signupAttention(rows,{now});assert.equal(view.total,55);assert.equal(view.items.length,50);assert.equal(view.truncated,true)
 const text=JSON.stringify(view);for(const r of rows){assert.ok(!text.includes(r.event.journeyId));assert.ok(!text.includes(r.event.reference));assert.ok(!text.includes(r.event.eventId))}
 assert.equal(signupAttention([row('canada','validation_failed',7*DAY)],{now}).total,0)
 assert.throws(()=>signupAttention([{...row('canada','signup_started'),event:{email:'private@example.test'}}],{now}))
 const limited=signupAttention(rows,{now,recoveryHold:true});assert.equal(limited.status,'recovery_limited');assert.equal(limited.total,null);assert.deepEqual(limited.items,[])
})
test('owner attention survives restart, defaults off, never sends mail and reads do not mutate ledger',async t=>{
 const {createProductionFunnel,provisionFunnelStorage}=await import('../lib/growth/funnel-production.js')
 const directory=await mkdtemp(join(tmpdir(),'attention-')),base={GROWTH_FUNNEL_PRODUCTION_SCOPE:'all',GROWTH_FUNNEL_PRODUCTION_INGEST_ENABLED:'true',GROWTH_FUNNEL_PRODUCTION_EMAIL_ENABLED:'false',GROWTH_FUNNEL_PRODUCTION_WEBSITE_SECRET:'a'.repeat(64),GROWTH_FUNNEL_PRODUCTION_CANADA_SECRET:'b'.repeat(64),GROWTH_FUNNEL_PRODUCTION_US_SECRET:'c'.repeat(64)}
 await provisionFunnelStorage(directory);let sends=0
 const options={directory,now:()=>now,request:async()=>{sends++;throw Error('No provider allowed')}}
 const off=await createProductionFunnel({...options,env:base});assert.equal((await off.readOwnerState(actor)).attention,undefined);await off.close()
 const env={...base,GROWTH_FUNNEL_ATTENTION_ENABLED:'true'},f=await createProductionFunnel({...options,env});t.after(()=>f.close())
 const e=row('canada','validation_failed',5*MINUTE).event;await f.accept('canada',e);await f.accept('canada',e)
 const before=await f.snapshot(),state=await f.readOwnerState(actor);assert.equal(state.attention.total,1);assert.equal(state.emailDispatchEnabled,false);assert.deepEqual(await f.snapshot(),before);assert.equal(sends,0)
 await f.accept('us',row('us','signup_created',MINUTE,randomUUID()).event);assert.equal(sends,0);assert.equal((await f.readOwnerState(actor)).email.attempts,0)
 await assert.rejects(f.readOwnerState({...actor,workspace:'other'}));await f.close()
 const restarted=await createProductionFunnel({...options,env});t.after(()=>restarted.close());assert.equal((await restarted.readOwnerState(actor)).attention.total,1);assert.equal(sends,0)
})
test('malformed retained telemetry reports unavailable without exposing the body or hiding aggregate observations',async t=>{
 const {DatabaseSync}=await import('node:sqlite'),{createProductionFunnel,provisionFunnelStorage}=await import('../lib/growth/funnel-production.js')
 const directory=await mkdtemp(join(tmpdir(),'attention-corrupt-')),env={GROWTH_FUNNEL_PRODUCTION_SCOPE:'all',GROWTH_FUNNEL_PRODUCTION_INGEST_ENABLED:'true',GROWTH_FUNNEL_ATTENTION_ENABLED:'true',GROWTH_FUNNEL_PRODUCTION_EMAIL_ENABLED:'false',GROWTH_FUNNEL_PRODUCTION_WEBSITE_SECRET:'a'.repeat(64),GROWTH_FUNNEL_PRODUCTION_CANADA_SECRET:'b'.repeat(64),GROWTH_FUNNEL_PRODUCTION_US_SECRET:'c'.repeat(64)}
 await provisionFunnelStorage(directory);const f=await createProductionFunnel({directory,env,now:()=>now});await f.accept('canada',row('canada','validation_failed').event);await f.close()
 const db=new DatabaseSync(join(directory,'ledger.sqlite'));db.prepare('UPDATE events SET body=?').run('private-input@example.test');db.close()
 const reopened=await createProductionFunnel({directory,env,now:()=>now});t.after(()=>reopened.close());const state=await reopened.readOwnerState(actor)
 assert.equal(state.attention.status,'unavailable');assert.equal(state.attention.total,null);assert.equal(state.types.validation_failed,1);assert.equal(state.emailDispatchEnabled,false);assert.ok(!JSON.stringify(state).includes('private-input'))
})
