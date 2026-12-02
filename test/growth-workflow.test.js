import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createGrowthStore } from '../lib/growth/store.js'
import { createGrowthWorkflow } from '../lib/growth/workflow.js'
import { validateEvidence, validatePack } from '../lib/growth/domain.js'
import { seeds } from '../lib/growth/seeds.js'
import { validateRuntime } from '../lib/growth/runtime.js'

const now = '2026-12-02T12:00:00.000Z'
const actor = { workspace: 'ebenova-frontdesk', principal: 'internal-operator' }
const output = () => ({ themes: [{ title: 'Questions while working', observation: 'Ebenova offers calls and texts.', hypothesis: 'Salon owners may value help while serving clients.', evidenceIds: ['owned-frontdesk'] }], drafts: ['linkedin','facebook','instagram'].map(channel => ({ channel, title: 'Keep enquiries moving', body: 'Busy serving a client? Explore how a front desk can help answer business questions. Try the Ebenova demo.', evidenceIds: ['owned-frontdesk'] })), websiteBrief: { title: 'Explain booking requirements', body: 'Explain that a supported connection and business rules determine which booking actions are available.', evidenceIds: ['owned-booking'] } })
async function setup(generate) {
  const dir = await mkdtemp(join(tmpdir(), 'growth-test-'))
  const path = join(dir, 'state.json')
  const store = await createGrowthStore(path, { now: () => now })
  return { path, store, workflow: createGrowthWorkflow({ store, generate, now: () => now }) }
}
const request = (key='request-0001') => ({ requestId: key, evidenceIds: ['owned-frontdesk', 'owned-booking'] })

test('owned sources retain provenance and refuse unapproved third-party collection', () => {
  assert.equal(validateEvidence(seeds[0]).sourceKind, 'owned_website')
  for (const url of ['https://reddit.com/r/salons', 'https://ebenova.net.evil.test/', 'http://ebenova.net/', 'https://ebenova.net/?email=person@example.com']) {
    assert.throws(() => validateEvidence({ ...seeds[0], url }), /source|url|URL/i)
  }
  assert.throws(() => validateEvidence({ ...seeds[0], rightsConfirmed: false }))
  assert.throws(() => validateEvidence({ ...seeds[0], observedAt: 'not-date' }))
})

test('structured drafts require selected evidence, all three channels and separate hypotheses', () => {
  assert.equal(validatePack(output(), seeds).drafts.length, 3)
  const bad=output(); bad.drafts[0].evidenceIds=['invented']
  assert.throws(() => validatePack(bad, seeds), /evidence/i)
  const duplicates=output(); duplicates.drafts[1].channel='linkedin'
  assert.throws(() => validatePack(duplicates, seeds), /channel/i)
  const claim=output(); claim.drafts[0].body='Guaranteed 100% more bookings for every salon.'
  assert.throws(() => validatePack(claim, seeds), /claim/i)
})

test('concurrent duplicate generation calls the provider once; completed retries reuse a pack', async () => {
  let calls=0; let release
  const gate=new Promise(resolve => { release=resolve })
  const { workflow }=await setup(async () => { calls++; await gate; return { ok:true,text:JSON.stringify(output()),model:'synthetic-test' } })
  const first=workflow.generate(actor,request())
  await new Promise(resolve => setTimeout(resolve,20))
  await assert.rejects(workflow.generate(actor,request()), /progress/)
  release(); const pack=await first
  assert.equal((await workflow.generate(actor,request())).id,pack.id)
  assert.equal(calls,1)
  assert.equal(pack.mode,'draft_only')
  assert.equal(pack.claimsVerified,false)
})

test('authorization, unknown evidence and changed retry payload fail before model access', async () => {
  let calls=0; const { workflow }=await setup(async () => { calls++;return {ok:true,text:JSON.stringify(output())} })
  await assert.rejects(workflow.generate({...actor,workspace:'client'},request()), /workspace/)
  await assert.rejects(workflow.generate(actor,{...request(),evidenceIds:['missing']}), /evidence/)
  await workflow.generate(actor,request())
  await assert.rejects(workflow.generate(actor,{...request(),evidenceIds:['owned-frontdesk']}), /conflict/)
  assert.equal(calls,1)
})

test('provider failures are retained, never retried automatically and exhaust the durable five-attempt cap', async () => {
  let calls=0; const { workflow,path }=await setup(async () => { calls++;return {ok:false,error:'provider failure secret'} })
  for(let i=0;i<5;i++) await assert.rejects(workflow.generate(actor,request(`request-000${i}`)),/unavailable/)
  await assert.rejects(workflow.generate(actor,request('request-0000')), /failed/)
  await assert.rejects(workflow.generate(actor,request('request-0009')), /budget/)
  const reopened=await createGrowthStore(path,{now:()=>now})
  assert.equal((await reopened.read()).attempts,5)
  assert.equal(calls,5)
  assert.ok(!(await readFile(path,'utf8')).includes('failure secret'))
})

test('restart preserves drafts; unfinished attempts become interrupted and corrupt state fails closed', async () => {
  const {path,workflow}=await setup(async () => ({ok:true,text:JSON.stringify(output())}))
  const pack=await workflow.generate(actor,request())
  const state=JSON.parse(await readFile(path,'utf8'))
  state.requests['request-crash']={status:'running',inputHash:'a'.repeat(64),at:now}
  state.attempts++
  state.audit.push({type:'generation.reserved',principal:actor.principal,at:now,requestId:'request-crash'})
  await writeFile(path,JSON.stringify(state))
  const reopened=await createGrowthStore(path,{now:()=>now})
  assert.equal((await reopened.read()).packs[pack.id].id,pack.id)
  assert.equal((await reopened.read()).requests['request-crash'].status,'interrupted')
  await writeFile(path,'{}')
  await assert.rejects(createGrowthStore(path), /state/)
})

test('valid JSON with inconsistent quota or a missing completed pack cannot boot',async()=>{
  for(const mutate of [state=>{state.attempts=0},state=>{state.packs={}},state=>{state.requests={}}]){
    const {path,workflow}=await setup(async()=>({ok:true,text:JSON.stringify(output())}))
    await workflow.generate(actor,request())
    const state=JSON.parse(await readFile(path,'utf8'));mutate(state);await writeFile(path,JSON.stringify(state))
    await assert.rejects(createGrowthStore(path),/state/)
  }
})

test('contact details in note titles and URLs are rejected before model access',()=>{
  for(const change of [{title:'Contact customer@example.com'},{title:'Call +1 403 555 0123 please'},{url:'https://ebenova.net/private/customer@example.com'}])assert.throws(()=>validateEvidence({...seeds[0],...change}),/contact/)
})

test('two tabs with different request IDs cannot run the same evidence concurrently',async()=>{
  let release,calls=0;const gate=new Promise(resolve=>{release=resolve})
  const {workflow}=await setup(async()=>{calls++;await gate;return {ok:true,text:JSON.stringify(output())}})
  const first=workflow.generate(actor,request('request-tab-one'))
  await new Promise(resolve=>setTimeout(resolve,20))
  const second=workflow.generate(actor,request('request-tab-two')).then(value=>({value}),error=>({error}))
  await new Promise(resolve=>setTimeout(resolve,20));release();await first
  const outcome=await second
  assert.equal(calls,1)
  assert.match(outcome.error?.message||'',/progress/)
})

test('hosted startup refuses missing volumes, escaped paths and multiple replicas',()=>{
  const config={GROWTH_STAGE_MODE:'staging',RAILWAY_PROJECT_ID:'project',RAILWAY_ENVIRONMENT_NAME:'staging',RAILWAY_VOLUME_MOUNT_PATH:'/data',GROWTH_DATA_PATH:'/data/growth/state.json',RAILWAY_REPLICA_COUNT:'1'}
  assert.doesNotThrow(()=>validateRuntime(config))
  for(const change of [{RAILWAY_VOLUME_MOUNT_PATH:''},{GROWTH_DATA_PATH:'/tmp/state.json'},{RAILWAY_REPLICA_COUNT:'2'}])assert.throws(()=>validateRuntime({...config,...change}))
})

test('synthetic-only source items are explicitly hypothetical at item level',async()=>{
  const {workflow}=await setup(async()=>{const value=output();for(const item of [...value.themes,...value.drafts,value.websiteBrief])item.evidenceIds=['scenario-only'];return {ok:true,text:JSON.stringify(value)}})
  await workflow.addEvidence(actor,{id:'scenario-only',title:'Hypothetical working scenario',body:'Imagine a salon owner answering business questions between appointments.',sourceKind:'synthetic',observedAt:now,rightsConfirmed:true})
  const pack=await workflow.generate(actor,{requestId:'request-synthetic',evidenceIds:['scenario-only']})
  assert.equal(pack.themes[0].evidenceClass,'hypothetical')
  assert.equal(pack.drafts[0].evidenceClass,'hypothetical')
})

test('draft edits use optimistic versions, never change to published and append audit', async () => {
  const {workflow,store}=await setup(async()=>({ok:true,text:JSON.stringify(output())}))
  const pack=await workflow.generate(actor,request())
  const edited=await workflow.edit(actor,pack.id,{version:1,index:0,body:'Explore an AI front desk that can answer business questions while you work.',status:'reviewed'})
  assert.equal(edited.version,2)
  await assert.rejects(workflow.edit(actor,pack.id,{version:1,index:0,body:'Stale content',status:'reviewed'}),/version/)
  await assert.rejects(workflow.edit(actor,pack.id,{version:2,index:0,body:'Unsafe state',status:'published'}))
  assert.ok((await store.read()).audit.some(event=>event.type==='draft.edited'))
})

test('rejected AI output is quarantined with safe contract diagnostics, never promoted to a draft',async()=>{
  const malformed=output();malformed.drafts[0].evidenceIds=['not-selected']
  const {workflow,store}=await setup(async()=>({ok:true,text:JSON.stringify(malformed),model:'synthetic-test'}))
  await assert.rejects(workflow.generate(actor,request()),/invalid/)
  const state=await store.read()
  assert.equal(Object.keys(state.packs).length,0)
  assert.equal(state.requests['request-0001'].failureCode,'OUTPUT_REJECTED')
  assert.equal(state.requests['request-0001'].diagnostic,'Unknown evidence citation')
  assert.equal(state.requests['request-0001'].rejectedOutput,JSON.stringify(malformed))
})
