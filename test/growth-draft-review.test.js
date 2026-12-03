import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createGrowthStore} from '../lib/growth/store.js'
import {createEditorialImporter} from '../lib/growth/editorial.js'
import {frontDeskWeek} from '../content/frontdesk-week-one.js'
import {createDraftReviewWorkflow} from '../lib/growth/draft-review.js'
import {validateReview} from '../lib/growth/draft-check-rules.js'
import {routeAIWithProviders,routeAI} from '../lib/ai-router.js'
import {createGrowthWorkflow} from '../lib/growth/workflow.js'
import {createHash} from 'node:crypto'
const actor={workspace:'ebenova-frontdesk',principal:'internal-operator'},now=()=> '2026-12-03T21:00:00.000Z'
const draft={body:'Salon owners: Keep your opening hours easy to find. Ebenova Front Desk can answer business questions and capture callback requests. Try the demo: https://ebenova.net/#demo',evidenceIds:['owned-frontdesk'],reason:'Useful practical next step.'}
const check={verdict:'no_material_issues',issues:[]}
test('only the exact standalone demo URL is accepted, including ordinary sentence punctuation',async()=>{
 for(const suffix of ['-other','?','?redirect=elsewhere','/next','#extra','%2Dother','@elsewhere.example','&extra=true']){
  let calls=0;const s=await fixture(async()=>{calls++;return {ok:true,text:JSON.stringify({...draft,body:draft.body+suffix})}})
  await assert.rejects(s.workflow.start(actor,s.input),/unavailable/);assert.equal(calls,1);assert.equal((await s.workflow.list(actor)).runs[0].checkAttempt,undefined)
 }
 for(const body of [draft.body,draft.body+'.',draft.body+'!',draft.body+'\nMore practical tips.','Try [the demo](https://ebenova.net/#demo).','Try “https://ebenova.net/#demo”.','Try **https://ebenova.net/#demo**.','Try _https://ebenova.net/#demo_.']){
  const s=await fixture(async a=>({ok:true,text:JSON.stringify(a.task==='growth_draft_copy'?{...draft,body}:check)}));assert.equal((await s.workflow.start(actor,s.input)).status,'complete')
 }
})
test('raw provider replies never reach saved state, including malformed draft and checker responses',async()=>{
 for(const stage of ['success','draft','checker']){
  const marker='PRIVATE-RAW-REPLY-SHOULD-NOT-PERSIST',s=await fixture(async a=>({ok:true,text:stage==='draft'||stage==='checker'&&a.task==='growth_check_copy'?marker:JSON.stringify(a.task==='growth_draft_copy'?draft:check)}))
  if(stage==='success')await s.workflow.start(actor,s.input);else await assert.rejects(s.workflow.start(actor,s.input))
  const disk=await readFile(s.path,'utf8');assert.ok(!disk.includes(marker));assert.ok(!disk.includes('rawDraft'));assert.ok(!disk.includes('rawCheck'))
 }
})
test('legacy raw fields are scrubbed durably before an old-style state projection without resetting reservations or approval',async()=>{
 const s=await fixture(),run=await s.workflow.start(actor,s.input)
 await s.workflow.review(actor,{id:run.id,version:1,status:'reviewed',acknowledge:true,notes:'Checked sources and exact wording.'})
 const original=JSON.parse(await readFile(s.path,'utf8')),legacy=structuredClone(original),entry=legacy.draftReviews.runs[s.input.requestId]
 entry.rawDraft='PRIVATE-LEGACY-DRAFT';entry.rawCheck='PRIVATE-LEGACY-CHECK';await writeFile(s.path,JSON.stringify(legacy))
 const reopened=await createGrowthStore(s.path,{now}),disk=JSON.parse(await readFile(s.path,'utf8'))
 assert.deepEqual(disk,original)
 const legacyProjection=JSON.stringify(await createGrowthWorkflow({store:reopened,now}).state(actor));assert.ok(!legacyProjection.includes('PRIVATE-LEGACY'));assert.ok(!legacyProjection.includes('rawDraft'));assert.ok(!legacyProjection.includes('rawCheck'))
 const workflow=createDraftReviewWorkflow({store:reopened,enabled:true,now});assert.equal((await workflow.start(actor,s.input)).id,run.id);assert.equal((await workflow.list(actor)).runs[0].humanStatus,'reviewed')
})
test('a historical invalid demo fragment is preserved for inspection but cannot receive a new human review',async()=>{
 const s=await fixture(),run=await s.workflow.start(actor,s.input),data=JSON.parse(await readFile(s.path,'utf8')),r=data.draftReviews.runs[s.input.requestId]
 r.copy.body+='-other';r.copyHash=createHash('sha256').update(JSON.stringify(r.copy)).digest('hex');r.checkedHash=r.copyHash;await writeFile(s.path,JSON.stringify(data))
 const store=await createGrowthStore(s.path,{now}),workflow=createDraftReviewWorkflow({store,enabled:true,now})
 assert.equal((await workflow.list(actor)).runs[0].stale,true)
 await assert.rejects(workflow.review(actor,{id:run.id,version:1,status:'reviewed',acknowledge:true,notes:'Checked exact text.'}),/demo link/)
})
test('current evidence changes block start, checker dispatch and human review',async()=>{
 for(const phase of ['start','checker','review']){
  let calls=0,s;const changed=async()=>s.store.transact(state=>{const id=state.packs[s.input.packId].drafts[s.input.index].evidenceIds[0];state.evidence=state.evidence.filter(e=>e.id!==id)})
  s=await fixture(async a=>{calls++;if(phase==='checker')await changed();return {ok:true,text:JSON.stringify(a.task==='growth_draft_copy'?draft:check)}})
  if(phase==='start')await changed()
  if(phase!=='review'){await assert.rejects(s.workflow.start(actor,s.input));assert.equal(calls,phase==='start'?0:1)}
  else{const run=await s.workflow.start(actor,s.input);await changed();assert.equal((await s.workflow.list(actor)).runs[0].stale,true);await assert.rejects(s.workflow.review(actor,{id:run.id,version:1,status:'reviewed',acknowledge:true,notes:'Checked sources carefully.'}))}
 }
})
test('Growth dispatch rejects unpriced effective models and nonofficial checker endpoint before network',async()=>{
 const saved={DEEPSEEK_BASE_URL:process.env.DEEPSEEK_BASE_URL,DEEPSEEK_MODEL:process.env.DEEPSEEK_MODEL,GROQ_FAST_MODEL:process.env.GROQ_FAST_MODEL},original=globalThis.fetch;let calls=0
 globalThis.fetch=async()=>{calls++;throw Error('Network must not run')}
 try{
  process.env.DEEPSEEK_BASE_URL='https://alternate.example.test'
  let r=await routeAI({task:'growth_check_copy',prompt:'synthetic'});assert.equal(r.error,'Growth provider configuration is not approved');assert.equal(calls,0)
  delete process.env.DEEPSEEK_BASE_URL;process.env.DEEPSEEK_MODEL='other-priced-model'
  r=await routeAI({task:'growth_check_copy',prompt:'synthetic'});assert.equal(r.error,'Growth provider configuration is not approved')
  process.env.GROQ_FAST_MODEL='other-model';r=await routeAI({task:'growth_draft_copy',prompt:'synthetic'});assert.equal(r.error,'Growth provider configuration is not approved');assert.equal(calls,0)
 }finally{globalThis.fetch=original;for(const [k,v]of Object.entries(saved))if(v===undefined)delete process.env[k];else process.env[k]=v}
})
async function fixture(generate=async args=>({ok:true,text:JSON.stringify(args.task==='growth_draft_copy'?{...draft,evidenceIds:JSON.parse(args.prompt).evidence.map(e=>e.id)}:check)}),enabled=true){
 const path=join(await mkdtemp(join(tmpdir(),'growth-review-')),'state.json'),store=await createGrowthStore(path,{now});await createEditorialImporter({store,now})(actor,frontDeskWeek)
 const before=await store.read(),pack=Object.values(before.packs).find(p=>p.editorial.day===1)
 return {path,store,before,workflow:createDraftReviewWorkflow({store,generate,enabled,now}),input:{requestId:'request-review-0001',packId:pack.id,index:1,version:pack.version}}
}
test('revised checker normalizes optional metadata while rejecting forged approval and citations',()=>{
 const ev=[{id:'owned-frontdesk'}],body='This ensures no inquiry is lost'
 const r=validateReview({verdict:'revise',issues:[{category:'unsupported_guarantee',quote:body,reason:'An absolute outcome is not established by the evidence.',evidenceIds:['owned-frontdesk']}]},body,ev)
 assert.equal(r.issues[0].severity,'medium');assert.equal(r.humanApprovalRequired,true);assert.equal(r.publishingAllowed,false)
 assert.throws(()=>validateReview({...check,approved:true},body,ev))
 assert.throws(()=>validateReview({...r,issues:[{...r.issues[0],quote:'not present'}]},body,ev))
})
test('Groq then DeepSeek produce a separate unapproved copy and leave all originals and old budgets untouched',async()=>{
 const calls=[],s=await fixture(async a=>{calls.push(a);return {ok:true,text:JSON.stringify(a.task==='growth_draft_copy'?draft:check)}})
 const result=await s.workflow.start(actor,s.input);assert.equal(result.status,'complete');assert.equal(result.humanStatus,'draft');assert.equal(result.check.humanApprovalRequired,true);assert.equal(result.check.publishingAllowed,false)
 assert.deepEqual(calls.map(a=>a.task),['growth_draft_copy','growth_check_copy']);assert.equal((await calls[0].costCap('DEEPSEEK')).allowed,false);assert.equal((await calls[1].costCap('GROQ_FAST')).allowed,false)
 const after=await s.store.read();for(const key of ['packs','requests','attempts','discovery','media','scheduling'])assert.deepEqual(after[key],s.before[key],key)
 assert.equal((await s.workflow.list(actor)).attempts,1);assert.ok((await s.workflow.list(actor)).reservedUSD<=0.05)
})
test('concurrent duplicate requests and new IDs for identical source cannot repeat a provider stage',async()=>{
 let calls=0,release;const gate=new Promise(resolve=>{release=resolve}),s=await fixture(async a=>{calls++;if(a.task==='growth_draft_copy')await gate;return {ok:true,text:JSON.stringify(a.task==='growth_draft_copy'?draft:check)}})
 const first=s.workflow.start(actor,s.input);await new Promise(r=>setTimeout(r,25));await assert.rejects(s.workflow.start(actor,{...s.input,requestId:'different-request'}),/progress/)
 release();const result=await first;assert.equal((await s.workflow.start(actor,s.input)).id,result.id);assert.equal((await s.workflow.start(actor,{...s.input,requestId:'third-request'})).id,result.id);assert.equal(calls,2)
 await assert.rejects(s.workflow.start(actor,{...s.input,index:0}),/conflict/)
})
test('authorization, disabled configuration, expired sources and invalid input fail before spending',async()=>{
 let calls=0;const s=await fixture(async()=>{calls++})
 await assert.rejects(s.workflow.start({...actor,workspace:'client'},s.input),/workspace/)
 await assert.rejects(s.workflow.start(actor,{...s.input,model:'expensive'}))
 const disabled=createDraftReviewWorkflow({store:s.store,enabled:false,generate:async()=>{calls++},now});await assert.rejects(disabled.start(actor,s.input),/disabled/)
 await s.store.transact(state=>{state.packs[s.input.packId].evidence[0].validUntil='2026-12-01T00:00:00.000Z'})
 await assert.rejects(s.workflow.start(actor,s.input),/expired/);assert.equal(calls,0)
})
test('checker failure is retained without secret errors or automatic retry; no human approval is possible',async()=>{
 let calls=0;const s=await fixture(async a=>{calls++;if(a.task==='growth_check_copy')throw Error('private-provider-token');return {ok:true,text:JSON.stringify(draft)}})
 await assert.rejects(s.workflow.start(actor,s.input),/unavailable/);assert.equal(calls,2)
 await assert.rejects(s.workflow.start(actor,{...s.input,requestId:'another-id'}),/failed/);assert.equal(calls,2)
 const run=(await s.workflow.list(actor)).runs[0];assert.equal(run.status,'failed');assert.equal(run.humanStatus,'draft');assert.ok(run.copy)
 await assert.rejects(s.workflow.review(actor,{id:run.id,version:1,status:'reviewed',acknowledge:true,notes:'Reviewed the sources.'}),/complete/i)
 assert.ok(!(await readFile(s.path,'utf8')).includes('private-provider-token'))
})
test('seven-attempt lifetime cap and reservation ledger survive restart and cannot be reset',async()=>{
 const s=await fixture();const packs=Object.values(s.before.packs)
 for(let i=0;i<7;i++){const p=packs[i];await s.workflow.start(actor,{requestId:'request-cap-'+i,packId:p.id,index:0,version:p.version})}
 const reopened=await createGrowthStore(s.path,{now}),workflow=createDraftReviewWorkflow({store:reopened,enabled:true,now})
 assert.equal((await workflow.list(actor)).attempts,7);assert.ok((await workflow.list(actor)).reservedUSD<=0.05)
 await assert.rejects(workflow.start(actor,{...s.input,requestId:'request-over-cap',index:2}),/budget/)
 const data=JSON.parse(await readFile(s.path,'utf8'));data.draftReviews.reservedMicrousd=0;await writeFile(s.path,JSON.stringify(data));await assert.rejects(createGrowthStore(s.path,{now}),/draft review/)
})
test('source edit during drafting prevents a checker call, and later source edits make reviews stale',async()=>{
 let calls=0,s;s=await fixture(async a=>{calls++;await s.store.transact(state=>{state.packs[s.input.packId].version++});return {ok:true,text:JSON.stringify(draft)}})
 await assert.rejects(s.workflow.start(actor,s.input),/unavailable/);assert.equal(calls,1)
 const t=await fixture(),run=await t.workflow.start(actor,t.input)
 await t.store.transact(state=>{state.packs[t.input.packId].version++})
 await assert.rejects(t.workflow.review(actor,{id:run.id,version:run.version,status:'reviewed',acknowledge:true,notes:'Checked carefully.'}),/version|changed/)
})
test('human review requires acknowledgement and current version and never enables publishing',async()=>{
 const s=await fixture(),run=await s.workflow.start(actor,s.input)
 await assert.rejects(s.workflow.review(actor,{id:run.id,version:1,status:'reviewed',acknowledge:false}))
 const reviewed=await s.workflow.review(actor,{id:run.id,version:1,status:'reviewed',acknowledge:true,notes:'Checked the cited sources and exact copy.'})
 assert.equal(reviewed.humanStatus,'reviewed');assert.equal(reviewed.version,2);assert.equal((await s.workflow.list(actor)).publishingEnabled,false)
 await assert.rejects(s.workflow.review(actor,{id:run.id,version:1,status:'rejected',acknowledge:true,notes:'Stale action'}),/version/)
})
test('new router lanes never fall back after a Groq or DeepSeek failure',async()=>{
 for(const [task,key]of [['growth_draft_copy','GROQ_FAST'],['growth_check_copy','DEEPSEEK']]){let calls=0;const provider={name:'test',call:async()=>{calls++;throw Error('test failure')}};const r=await routeAIWithProviders({GROQ_FAST:provider,GROQ_QUALITY:provider,DEEPSEEK:provider,CLAUDE:provider},{task,prompt:'x'});assert.equal(r.ok,false);assert.equal(calls,1);assert.equal(r.attempts[0].provider,key)}
})
test('unsupported model configuration disables the pair before any provider request',async()=>{
 const previous=process.env.DEEPSEEK_MODEL;process.env.DEEPSEEK_MODEL='unpriced-model'
 try{let calls=0;const s=await fixture(async()=>{calls++});assert.equal(s.workflow.enabled,false);await assert.rejects(s.workflow.start(actor,s.input),/disabled/);assert.equal(calls,0)}finally{if(previous===undefined)delete process.env.DEEPSEEK_MODEL;else process.env.DEEPSEEK_MODEL=previous}
})
test('interrupted checker attempts retain their reservation and never resume on startup',async()=>{
 const s=await fixture(async a=>a.task==='growth_draft_copy'?{ok:true,text:JSON.stringify(draft)}:{ok:false})
 await assert.rejects(s.workflow.start(actor,s.input))
 const data=JSON.parse(await readFile(s.path,'utf8')),run=data.draftReviews.runs[s.input.requestId];run.status='checking';delete run.failureCode;const reserved=data.draftReviews.reservedMicrousd
 await writeFile(s.path,JSON.stringify(data));const store=await createGrowthStore(s.path,{now}),workflow=createDraftReviewWorkflow({store,enabled:true,now})
 const state=await workflow.list(actor);assert.equal(state.runs[0].status,'interrupted');assert.equal(state.reservedUSD,reserved/1e6);await assert.rejects(workflow.start(actor,s.input),/interrupted/)
})
test('AI cannot forge a human approval and malformed checks remain unreviewed after restart',async()=>{
 const s=await fixture(async a=>({ok:true,text:JSON.stringify(a.task==='growth_draft_copy'?draft:{...check,publishingAllowed:true})}))
 await assert.rejects(s.workflow.start(actor,s.input),/unavailable/);const store=await createGrowthStore(s.path,{now});const run=(await createDraftReviewWorkflow({store,now}).list(actor)).runs[0]
 assert.equal(run.status,'failed');assert.equal(run.humanStatus,'draft');assert.equal(run.check,undefined)
})
