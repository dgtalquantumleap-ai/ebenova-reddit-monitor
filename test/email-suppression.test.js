import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,mkdir,readFile,unlink} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {createSuppressionStore} from '../lib/growth/email-suppression-store.js'
import {createEmailSuppression,signSimulationEvent} from '../lib/growth/email-suppression.js'

const at='2026-12-09T15:00:00.000Z',secret='synthetic-only-signing-secret-000000000000'
const actor={workspace:'ebenova-frontdesk',principal:'internal-operator'}
const command=(recipient='owner@example.test',purpose='marketing')=>({recipient,purpose,approved:true,approvalRef:'approval-fixture-001',contactBasisRef:'basis-fixture-001',approvalExpiresAt:'2026-12-09T16:00:00.000Z'})
async function setup(options={}){const path=join(await mkdtemp(join(tmpdir(),'suppression-')),'state.json');const store=await createSuppressionStore(path);return {path,store,flow:createEmailSuppression({store,secret,now:()=>at,outreachPaused:false,...options})}}
async function event(flow,intent,kind,extra={}){const value={id:randomUUID(),outboundId:intent.id,recipient:intent.recipient,kind,observedAt:at,...extra};const signed=signSimulationEvent(secret,value,at);return {value,signed,result:await flow.ingest(actor,signed)}}

test('public boundary exists and cannot enable real sending or accept production mode',async()=>{
 assert.equal(typeof createEmailSuppression,'function')
 const {flow,store}=await setup();assert.deepEqual((await flow.list(actor)).safety,{mode:'simulation_only',sendingEnabled:false,providerIngressEnabled:false,outreachPaused:false})
 assert.throws(()=>createEmailSuppression({store,secret,mode:'production'}),/staging/)
 assert.throws(()=>createEmailSuppression({store,secret,sendingEnabled:true}),/sending/)
 await assert.rejects(flow.prepare(actor,command('owner@real-business.com')),/synthetic|test/i)
 await assert.rejects(flow.prepare({...actor,workspace:'another'},command()),/authoriz/i)
 await assert.rejects(flow.prepare({...actor,principal:'visitor'},command()),/authoriz/i)
 await assert.rejects(flow.prepare(actor,{...command(),businessId:'other-business'}))
})

test('signed duplicate hard bounce persists once and blocks all simulated purposes after restart',async()=>{
 const {flow,path}=await setup(),job=await flow.prepare(actor,command());const e=await event(flow,job,'hard_bounce')
 assert.deepEqual(await flow.ingest(actor,e.signed),e.result)
 const other=createEmailSuppression({store:await createSuppressionStore(path),secret,now:()=>at,outreachPaused:false})
 const tx=await other.prepare(actor,command(job.recipient,'transactional'))
 assert.equal((await other.check(actor,{id:tx.id})).reason,'hard_bounce')
 const state=await other.list(actor);assert.equal(state.events.length,1);assert.equal(state.rules.length,1)
 assert.equal((await other.simulateDispatch(actor,{id:job.id,version:1})).status,'blocked')
 assert.equal(state.safety.sendingEnabled,false)
})

test('marketing opt-out blocks across sender queues but keeps essential transactional policy separate',async()=>{
 const {flow}=await setup(),a=await flow.prepare(actor,command('Owner+shop@example.test'))
 await flow.record(actor,{recipient:'owner+shop@EXAMPLE.TEST',reason:'opt_out',evidenceRef:'manual-fixture-optout'})
 const b=await flow.prepare(actor,command(a.recipient)),tx=await flow.prepare(actor,command(a.recipient,'transactional'))
 assert.equal((await flow.check(actor,{id:b.id})).reason,'opt_out')
 assert.equal((await flow.check(actor,{id:tx.id})).eligibleInSimulation,true)
 const different=await flow.prepare(actor,command('owner@example.test'));assert.equal((await flow.check(actor,{id:different.id})).eligibleInSimulation,true)
 await flow.record(actor,{recipient:a.recipient,reason:'provider_suppressed',evidenceRef:'manual-fixture-provider'})
 assert.equal((await flow.check(actor,{id:tx.id})).eligibleInSimulation,false)
})

test('routing failure and ambiguous opt-out hold marketing without blacklisting a whole domain',async()=>{
 const {flow}=await setup(),a=await flow.prepare(actor,command());await event(flow,a,'routing_failure')
 assert.equal((await flow.check(actor,{id:a.id})).reason,'routing_failure')
 const b=await flow.prepare(actor,command('another@example.test'));assert.equal((await flow.check(actor,{id:b.id})).eligibleInSimulation,true)
 await flow.record(actor,{recipient:b.recipient,reason:'ambiguous_opt_out',evidenceRef:'manual-fixture-ambiguous'})
 assert.equal((await flow.simulateDispatch(actor,{id:b.id,version:1})).status,'blocked')
})

test('forged, stale, conflicting, uncorrelated and cross-recipient events cannot change state',async()=>{
 const {flow}=await setup(),a=await flow.prepare(actor,command()),before=await flow.list(actor)
 const value={id:randomUUID(),outboundId:a.id,recipient:a.recipient,kind:'hard_bounce',observedAt:at}
 const good=signSimulationEvent(secret,value,at)
 await assert.rejects(flow.ingest(actor,{...good,signature:'0'.repeat(64)}),/signature/i)
 await assert.rejects(flow.ingest(actor,signSimulationEvent(secret,value,'2026-12-09T14:00:00.000Z')),/stale/i)
 await assert.rejects(flow.ingest(actor,signSimulationEvent(secret,{...value,outboundId:randomUUID()},at)),/correlat/i)
 await assert.rejects(flow.ingest(actor,signSimulationEvent(secret,{...value,recipient:'else@example.test'},at)),/correlat/i)
 assert.deepEqual(await flow.list(actor),before)
 await flow.ingest(actor,good)
 await assert.rejects(flow.ingest(actor,signSimulationEvent(secret,{...value,kind:'delivered'},at)),/conflict/i)
 assert.equal((await flow.list(actor)).events.length,1)
})

test('delivery never clears an opt-out and release needs exact version plus reviewed evidence',async()=>{
 const {flow}=await setup(),a=await flow.prepare(actor,command())
 const rule=await flow.record(actor,{recipient:a.recipient,reason:'opt_out',evidenceRef:'manual-fixture-stop'})
 await event(flow,a,'delivered');assert.equal((await flow.check(actor,{id:a.id})).eligibleInSimulation,false)
 await assert.rejects(flow.release(actor,{id:rule.id,version:0,evidenceRef:'manual-fixture-reconsent',acknowledge:true}),/version/i)
 await assert.rejects(flow.release(actor,{id:rule.id,version:1,evidenceRef:'manual-fixture-reconsent',acknowledge:false}))
 await flow.release(actor,{id:rule.id,version:1,evidenceRef:'manual-fixture-reconsent',acknowledge:true})
 assert.equal((await flow.check(actor,{id:a.id})).eligibleInSimulation,true)
})

test('approval, contact basis, expiry and pause remain mandatory and cannot be overridden in dispatch',async()=>{
 const {flow}=await setup();await assert.rejects(flow.prepare(actor,{...command(),approved:false}))
 await assert.rejects(flow.prepare(actor,{...command(),contactBasisRef:''}))
 const a=await flow.prepare(actor,command())
 await assert.rejects(flow.simulateDispatch(actor,{id:a.id,version:0}),/version/i)
 await assert.rejects(flow.simulateDispatch(actor,{id:a.id,version:1,outreachPaused:false}))
 const paused=await setup({outreachPaused:true}),b=await paused.flow.prepare(actor,command())
 assert.equal((await paused.flow.check(actor,{id:b.id})).reason,'outreach_paused')
 const expired=createEmailSuppression({store:(await setup()).store,secret,now:()=> '2026-12-09T17:00:00.000Z',outreachPaused:false})
 await assert.rejects(expired.prepare(actor,command()),/expired/i)
})

test('timeout after simulated acceptance reconciles once; retries create no duplicate receipt',async()=>{
 const {flow}=await setup(),a=await flow.prepare(actor,command())
 const result=await flow.simulateDispatch(actor,{id:a.id,version:1,scenario:'timeout_after_accept'})
 assert.equal(result.status,'uncertain');assert.equal(result.actualEmailsSent,0)
 const again=await flow.simulateDispatch(actor,{id:a.id,version:1});assert.equal(again.status,'uncertain')
 const final=await flow.reconcile(actor,{id:a.id});assert.equal(final.status,'accepted_simulated')
 assert.equal((await flow.list(actor)).acceptances.length,1)
})

test('two store handles serialize an opt-out committed before dispatch and deduplicate concurrent retries',async()=>{
 const {flow,path}=await setup(),a=await flow.prepare(actor,command())
 const second=createEmailSuppression({store:await createSuppressionStore(path),secret,now:()=>at,outreachPaused:false})
 const opt=flow.record(actor,{recipient:a.recipient,reason:'opt_out',evidenceRef:'manual-fixture-race'})
 const dispatch=second.simulateDispatch(actor,{id:a.id,version:1});await opt;assert.equal((await dispatch).status,'blocked')
 const b=await flow.prepare(actor,command('different@example.test'))
 await Promise.all(Array.from({length:10},(_,i)=>(i%2?flow:second).simulateDispatch(actor,{id:b.id,version:1})))
 assert.equal((await flow.list(actor)).acceptances.length,1)
})

test('corruption, missing state and stale cross-process locks fail closed without network calls',async()=>{
 const {flow,path}=await setup();await flow.prepare(actor,command())
 await writeFile(path,'{}');await assert.rejects(flow.list(actor),/storage|state/i)
 await assert.rejects(createSuppressionStore(path),/storage|state/i)
 const other=await setup();await mkdir(other.path+'.lock')
 await assert.rejects(other.flow.prepare(actor,command()),/storage|lock/i)
 assert.equal(JSON.parse(await readFile(other.path,'utf8')).outbound.length,0)
})

test('deleting a rule while its durable audit remains is corruption, never permission to send',async()=>{
 const {flow,path}=await setup();await flow.record(actor,{recipient:'owner@example.test',reason:'opt_out',evidenceRef:'manual-fixture-delete'})
 const state=JSON.parse(await readFile(path,'utf8'));state.rules=[];await writeFile(path,JSON.stringify(state))
 await assert.rejects(flow.list(actor),/state|storage/i)
})

test('a missing initialized ledger cannot be mistaken for a fresh empty installation',async()=>{
 const {flow,path}=await setup();await flow.record(actor,{recipient:'owner@example.test',reason:'opt_out',evidenceRef:'manual-fixture-missing'})
 await unlink(path);await assert.rejects(flow.list(actor),/state|storage/i)
 await assert.rejects(createSuppressionStore(path),/missing|storage/i)
})

test('queued approval is rechecked after expiry and the simulation invokes no network transport',async()=>{
 const {flow,store}=await setup();const a=await flow.prepare(actor,command())
 const later=createEmailSuppression({store,secret,now:()=> '2026-12-09T17:00:00.000Z',outreachPaused:false})
 assert.equal((await later.check(actor,{id:a.id})).reason,'approval_expired')
 const original=globalThis.fetch;let requests=0
 globalThis.fetch=()=>{requests++;throw Error('No network allowed')}
 try{assert.equal((await later.simulateDispatch(actor,{id:a.id,version:1})).status,'blocked');const b=await flow.prepare(actor,command('safe@example.test'));await flow.simulateDispatch(actor,{id:b.id,version:1});assert.equal(requests,0)}finally{globalThis.fetch=original}
})
