import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createGrowthStore} from '../lib/growth/store.js'
import {createGrowthWorkflow} from '../lib/growth/workflow.js'
import {fetchOccupationContext,normalizeSalonResearch} from '../lib/growth/discovery.js'
import {createSignalPipeline} from '../lib/growth/signal-pipeline.js'
import {createEditorialImporter} from '../lib/growth/editorial.js'
import {frontDeskWeek} from '../content/frontdesk-week-one.js'
const now='2026-12-03T06:00:00.000Z',actor={workspace:'ebenova-frontdesk',principal:'internal-operator'},input={requestId:'4e2dfafb-b711-4ddb-a1b6-1a20f5f0df4d'}
const license='<h1>O*NET OnLine Content License</h1><a href="https://creativecommons.org/licenses/by/4.0/">CC</a>'
const fetchImpl=async url=>new Response(license+(url.endsWith('39-5011.00')?'<title>39-5011.00 - Barbers</title>Keep card files on clientele, recording notes of work done, products used and fees charged after each visit.':url.endsWith('39-5012.00')?'<title>39-5012.00 - Hairdressers</title>Schedule client appointments.':''),{headers:{'content-type':'text/html'}})
async function setup(discover){const path=join(await mkdtemp(join(tmpdir(),'growth-signal-')),'state.json'),store=await createGrowthStore(path,{now:()=>now});let fetches=0
 await createEditorialImporter({store,now:()=>now})(actor,frontDeskWeek)
 const workflow=createGrowthWorkflow({store,now:()=>now,discover:async()=>normalizeSalonResearch(JSON.parse(await readFile(new URL('./fixtures/growth-salon-audit.json',import.meta.url),'utf8')),now),discoverContext:async opts=>{fetches++;return discover?discover(opts):fetchOccupationContext({...opts,fetchImpl})}})
 return {path,store,workflow,pipeline:createSignalPipeline({store,workflow,now:()=>now}),fetches:()=>fetches}
}
test('official signal creates a credited draft pack once, preserving seven packs and all AI/media/schedule state',async()=>{
 const f=await setup(),before=await f.store.read();const results=await Promise.allSettled([f.pipeline.connect(actor,input),f.pipeline.connect(actor,input)])
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);const result=results.find(r=>r.status==='fulfilled').value
 const after=await f.store.read();assert.equal(after.signalConnection.status,'complete');const pack=after.packs[result.packId]
 assert.equal(pack.model,'source_template_v1');assert.ok(pack.drafts.every(d=>d.status==='draft'));assert.ok(pack.sourceCredits.every(c=>/O\*NET.*USDOL\/ETA/.test(c)))
 assert.equal(pack.opportunity.buyingIntent,'not_established');assert.ok(pack.evidence.some(e=>e.sourceKind==='licensed_context'));assert.equal(after.discovery.attempts,before.discovery.attempts+1)
 assert.equal(after.attempts,before.attempts);assert.deepEqual(after.requests,before.requests);assert.deepEqual(after.media,before.media);assert.deepEqual(after.scheduling,before.scheduling)
 for(const [id,p]of Object.entries(before.packs))assert.deepEqual(after.packs[id],p)
 assert.equal((await f.pipeline.connect(actor,input)).packId,result.packId);assert.equal(f.fetches(),1)
 const restored=await createGrowthStore(f.path,{now:()=>now});assert.equal((await restored.read()).signalConnection.packId,result.packId)
})
test('unknown tenant and client source overrides fail before collection',async()=>{
 const f=await setup();await assert.rejects(f.pipeline.connect({...actor,workspace:'other'},input),/Unauthorized/)
 await assert.rejects(f.pipeline.connect(actor,{...input,url:'https://other.test'}));assert.equal(f.fetches(),0)
})
test('collection failure leaves a durable failed connection and never creates a draft or retries',async()=>{
 const f=await setup(async()=>{throw Error('private upstream error')});await assert.rejects(f.pipeline.connect(actor,input),/source/i)
 const s=await f.store.read();assert.equal(s.signalConnection.status,'failed');assert.equal(Object.keys(s.packs).length,7)
 await assert.rejects(f.pipeline.connect(actor,input),/failed/);assert.equal(f.fetches(),1)
})
test('missing signal ledger or orphan pack fails boot rather than forgetting the connection',async()=>{
 const f=await setup();await f.pipeline.connect(actor,input);const s=JSON.parse(await readFile(f.path,'utf8'));delete s.signalConnection
 await writeFile(f.path,JSON.stringify(s));await assert.rejects(createGrowthStore(f.path),/signal/i)
})
test('existing higher-ranked research cannot hide the source connection topic',async()=>{
 const f=await setup();await f.workflow.discover(actor,{requestId:'existing-research'})
 const result=await f.pipeline.connect(actor,input);assert.ok(result.packId)
})
test('expired cached context is not reused or silently refreshed',async()=>{
 const f=await setup();await f.pipeline.connect(actor,input)
 const later=createSignalPipeline({store:f.store,workflow:f.workflow,now:()=> '2027-12-03T06:00:00.000Z'})
 await assert.rejects(later.connect(actor,input),/stale|expired/);assert.equal(f.fetches(),1)
})
test('restart retains an interrupted source check and cannot silently retry it',async()=>{
 const f=await setup();await f.store.transact(s=>{s.signalConnection={source:'onet-salon-tasks-2026',requestId:input.requestId,discoveryRequestId:`signal-${input.requestId}`,at:now,status:'running'};s.audit.push({type:'signal.reserved',requestId:input.requestId,at:now})})
 const restored=await createGrowthStore(f.path,{now:()=>now}),s=await restored.read();assert.equal(s.signalConnection.status,'interrupted')
 const pipeline=createSignalPipeline({store:restored,workflow:f.workflow,now:()=>now});await assert.rejects(pipeline.connect(actor,input),/interrupted/);assert.equal(f.fetches(),0)
})
