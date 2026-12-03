import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fetchSalonResearch,normalizeSalonResearch,SALON_SOURCE,creditForEvidence} from '../lib/growth/discovery.js'
import {createGrowthStore} from '../lib/growth/store.js'
import {createGrowthWorkflow} from '../lib/growth/workflow.js'
import {validateEvidence,validatePack} from '../lib/growth/domain.js'
const now='2026-12-02T18:00:00.000Z'
const actor={workspace:'ebenova-frontdesk',principal:'internal-operator'}
export const research=()=>({edition:'2026-Q4',source:'corpus',sample:false,sampleSize:193,license:'CC BY 4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/',url:'https://clikiti.com/research/salons/2026-q4',scannedAt:'2026-10-15T23:04:46.522Z',publishedAt:'2026-10-15T23:05:02.343Z',questions:[{id:'walkin',passPct:20},{id:'policy',passPct:42},{id:'price',passPct:49},{id:'hours',passPct:62},{id:'reviews',passPct:18}]})
async function setup(discover){const dir=await mkdtemp(join(tmpdir(),'growth-discovery-')),path=join(dir,'state.json');const store=await createGrowthStore(path,{now:()=>now});return {path,store,workflow:createGrowthWorkflow({store,discover,now:()=>now})}}

test('licensed salon research produces ranked gaps, with scope and attribution rather than invented complaints',()=>{
  const items=normalizeSalonResearch(research(),now)
  assert.equal(items.length,4);assert.equal(items[0].provenance.topic,'walkin')
  assert.equal(items[0].provenance.gapPct,80);assert.equal(items[0].provenance.sampleSize,193)
  assert.equal(items[0].sourceKind,'licensed_research');assert.match(items[0].provenance.limitations,/not.*complaint/i)
  assert.match(creditForEvidence(items),/Clikiti/);assert.match(creditForEvidence(items),/CC BY 4.0/)
  items.forEach(validateEvidence)
})
test('changed license, fabricated sample, duplicate topics, invalid percentages and stale dates fail closed',()=>{
  for(const edit of [data=>{data.license='All rights reserved'},data=>{data.sample=true},data=>{data.questions[1].id='walkin'},data=>{data.questions[0].passPct=101},data=>{data.publishedAt='2027-01-01T00:00:00.000Z'}]){const data=research();edit(data);assert.throws(()=>normalizeSalonResearch(data,now))}
  assert.throws(()=>normalizeSalonResearch(research(),'2028-01-01T00:00:00.000Z'))
})
test('fetches only a fixed source URL with redirect rejection and enforces content type/body size',async()=>{
  let called
  const result=await fetchSalonResearch({now,fetchImpl:async(url,opts)=>{called={url,opts};return new Response(JSON.stringify(research()),{headers:{'content-type':'application/json'}})}})
  assert.equal(called.url,SALON_SOURCE.dataUrl);assert.equal(called.opts.redirect,'error');assert.equal(result.length,4)
  for(const response of [new Response('blocked',{status:403}),new Response('html',{headers:{'content-type':'text/html'}}),new Response('x'.repeat(140000),{headers:{'content-type':'application/json'}})])await assert.rejects(fetchSalonResearch({now,fetchImpl:async()=>response}))
})
test('discovery deduplicates retries/content without spending AI attempts, survives restart and refuses client source overrides',async()=>{
  let calls=0;const {workflow,path}=await setup(async()=>{calls++;return normalizeSalonResearch(research(),now)})
  await assert.rejects(workflow.discover({...actor,workspace:'customer'},{requestId:'discover-001'}),/workspace/)
  await assert.rejects(workflow.discover(actor,{requestId:'discover-001',url:'https://reddit.com'}))
  const first=await workflow.discover(actor,{requestId:'discover-001'})
  assert.equal(first.added,4)
  assert.deepEqual(await workflow.discover(actor,{requestId:'discover-001'}),first)
  const repeat=await workflow.discover(actor,{requestId:'discover-002'})
  assert.equal(repeat.added,0);assert.equal(calls,2)
  const state=await (await createGrowthStore(path,{now:()=>now})).read()
  assert.equal(state.evidence.length,7);assert.equal(state.attempts,0);assert.equal(state.discovery.attempts,2)
})
test('discovery fetch failure is retained and cannot reset its three-attempt cap or quota ledger',async()=>{
  const {workflow,path}=await setup(async()=>{throw new Error('private upstream details')})
  for(let i=0;i<3;i++)await assert.rejects(workflow.discover(actor,{requestId:'discover-00'+i}),/unavailable/)
  await assert.rejects(workflow.discover(actor,{requestId:'discover-009'}),/budget/)
  const state=JSON.parse(await readFile(path,'utf8'));assert.equal(state.discovery.attempts,3)
  assert.ok(!JSON.stringify(state).includes('private upstream details'))
  state.discovery.attempts=0;await writeFile(path,JSON.stringify(state));await assert.rejects(createGrowthStore(path),/state/)
})
test('in-flight discovery is single-flight across tabs and cannot be automatically retried',async()=>{
  let release,calls=0;const gate=new Promise(resolve=>{release=resolve})
  const {workflow}=await setup(async()=>{calls++;await gate;return normalizeSalonResearch(research(),now)})
  const first=workflow.discover(actor,{requestId:'discover-tab-1'})
  await new Promise(resolve=>setTimeout(resolve,20))
  const second=workflow.discover(actor,{requestId:'discover-tab-2'}).then(value=>({value}),error=>({error}))
  await new Promise(resolve=>setTimeout(resolve,20));release();await first
  assert.match((await second).error?.message||'',/progress/);assert.equal(calls,1)
})
test('operators cannot forge licensed evidence and problem-led drafts require product support, research and a visual brief',async()=>{
  const items=normalizeSalonResearch(research(),now)
  const {workflow}=await setup(async()=>items)
  await assert.rejects(workflow.addEvidence(actor,items[0]),/curated|discovery/)
  const owned={id:'owned-frontdesk',title:'Product description',body:'Ebenova answers business questions.',sourceKind:'owned_website',url:'https://ebenova.net/',observedAt:now,rightsConfirmed:true}
  const pack={themes:[{title:'Walk-in questions',observation:'A website audit found gaps in walk-in information.',hypothesis:'Clear answers may help clients plan a visit.',evidenceIds:[items[0].id]}],drafts:['linkedin','facebook','instagram'].map(channel=>({channel,title:'Walk-ins or booking?',body:'Before a client asks, is your walk-in policy clear? Make the answer easy to find.',evidenceIds:[items[0].id,'owned-frontdesk'],visualBrief:{format:'tip_card',headline:'Walk-ins or booking?',concept:'A branded card showing both options without claiming any result.',altText:'A simple card asking whether clients need an appointment.'}})),websiteBrief:{title:'Explain walk-in options',body:'Put the business walk-in policy beside the booking link.',evidenceIds:[items[0].id,'owned-frontdesk']}}
  assert.equal(validatePack(pack,[...items,owned]).drafts.length,3)
  const bad=structuredClone(pack);delete bad.drafts[0].visualBrief;assert.throws(()=>validatePack(bad,[...items,owned]),/visual/i)
  const unsupported=structuredClone(pack);unsupported.drafts[0].evidenceIds=[items[0].id];assert.throws(()=>validatePack(unsupported,[...items,owned]),/product/i)
})

test('discovered evidence produces a credited problem-led pack without changing older saved data',async()=>{
  const items=normalizeSalonResearch(research(),now)
  const {store,path}=await setup(async()=>items)
  let prompt
  const visualBrief={format:'tip_card',headline:'Walk-ins or booking?',concept:'A simple card with both options and a question mark.',altText:'A card asking whether appointments are needed.'}
  const draft={title:'Make walk-in answers easy',body:'Does your salon welcome walk-ins? Put that answer where clients can find it. Ebenova can answer business questions using your saved rules.',evidenceIds:[items[0].id,'owned-frontdesk'],visualBrief}
  const output={themes:[{title:'Walk-in information gaps',observation:'Clikiti audited 193 US websites for client information.',hypothesis:'Owners may value clearer walk-in answers for their clients.',evidenceIds:[items[0].id]}],drafts:['linkedin','facebook','instagram'].map(channel=>({...draft,channel})),websiteBrief:{title:'Explain the walk-in policy',body:'Create a practical guide to answering walk-in questions before a client calls.',evidenceIds:[items[0].id,'owned-frontdesk']}}
  const workflow=createGrowthWorkflow({store,now:()=>now,discover:async()=>items,generate:async args=>{prompt=args;return {ok:true,text:JSON.stringify(output),model:'synthetic-test'}}})
  await workflow.discover(actor,{requestId:'discover-pack'})
  const pack=await workflow.generate(actor,{requestId:'generate-pack',evidenceIds:[items[0].id,'owned-frontdesk']})
  assert.match(prompt.system,/ONE client question/);assert.match(prompt.system,/website gap is not a customer complaint/)
  assert.equal(pack.drafts[0].visualBrief.format,'tip_card');assert.match(pack.sourceCredits[0],/Adapted from Clikiti/)
  const reloaded=await (await createGrowthStore(path,{now:()=>now})).read()
  assert.equal(reloaded.packs[pack.id].drafts.length,3);assert.equal(reloaded.attempts,1);assert.equal(reloaded.discovery.attempts,1)
})

test('research-only selection fails before reserving AI budget or calling a provider',async()=>{
  const items=normalizeSalonResearch(research(),now);let calls=0
  const {store}=await setup(async()=>items)
  const workflow=createGrowthWorkflow({store,discover:async()=>items,generate:async()=>{calls++;return {ok:false}},now:()=>now})
  await workflow.discover(actor,{requestId:'discover-selection'})
  await assert.rejects(workflow.generate(actor,{requestId:'research-only-pack',evidenceIds:[items[0].id]}),/product evidence/i)
  assert.equal(calls,0);assert.equal((await store.read()).attempts,0)
})

test('completed discovery metadata must be valid before the saved desk is accepted',async()=>{
  for(const corrupt of [result=>{delete result.at},result=>{result.source='unknown'},result=>{result.evidenceIds=['owned-frontdesk']},result=>{result.evidenceIds.fill(result.evidenceIds[0])}]){
    const items=normalizeSalonResearch(research(),now),{workflow,path}=await setup(async()=>items)
    await workflow.discover(actor,{requestId:'discover-integrity'})
    const state=JSON.parse(await readFile(path,'utf8'));corrupt(state.discovery.runs['discover-integrity'].result)
    await writeFile(path,JSON.stringify(state));await assert.rejects(createGrowthStore(path),/state/)
  }
})

test('research credits are reconstructed from evidence when persisted credits are absent',async()=>{
  const items=normalizeSalonResearch(research(),now),{store,path}=await setup(async()=>items)
  const draft={channel:'linkedin',title:'Walk-in questions matter',body:'Make your walk-in policy easy to find before clients call.',evidenceIds:[items[0].id,'owned-frontdesk'],visualBrief:{format:'tip_card',headline:'Walk-ins or booking?',concept:'A simple card showing the walk-in question.',altText:'A card asking about appointment requirements.'}}
  const output={themes:[{title:'Walk-in questions matter',observation:'The audit examined 193 US salon websites.',hypothesis:'Clearer answers may help clients plan visits.',evidenceIds:[items[0].id]}],drafts:['linkedin','facebook','instagram'].map(channel=>({...draft,channel})),websiteBrief:{title:'Explain walk-in policies',body:'Write a practical guide to making walk-in rules clear.',evidenceIds:[items[0].id,'owned-frontdesk']}}
  const workflow=createGrowthWorkflow({store,discover:async()=>items,now:()=>now,generate:async()=>({ok:true,text:JSON.stringify(output)})})
  await workflow.discover(actor,{requestId:'discover-credits'})
  const pack=await workflow.generate(actor,{requestId:'generate-credits',evidenceIds:[items[0].id,'owned-frontdesk']})
  const state=JSON.parse(await readFile(path,'utf8'));delete state.packs[pack.id].sourceCredits;await writeFile(path,JSON.stringify(state))
  const saved=await (await createGrowthStore(path,{now:()=>now})).read()
  assert.match(saved.packs[pack.id].sourceCredits[0],/CC BY 4.0/)
})
