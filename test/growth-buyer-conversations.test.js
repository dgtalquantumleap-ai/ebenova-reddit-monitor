import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createGrowthStore} from '../lib/growth/store.js'
import {createBuyerConversations} from '../lib/growth/buyer-conversations.js'
const actor={workspace:'ebenova-frontdesk',principal:'internal-operator'}
const input={requestId:'buyer-test-0001',label:'Salon example A',businessType:'salon',topic:'hours',question:'What happens to enquiries after the salon closes?',sourceKind:'owner_note',acknowledge:true}
const now=()=> '2026-12-03T23:00:00.000Z'
async function setup(){const path=join(await mkdtemp(join(tmpdir(),'growth-buyer-')),'state.json'),store=await createGrowthStore(path);return {path,store,flow:createBuyerConversations({store,now})}}
const update=(record,status,extra={})=>({id:record.id,version:record.version,status,notes:'Owner reported an affirmative response.',acknowledge:true,...extra})
test('buyer brief is retry-safe, draft-only, link-free until interest and does not change original records or quotas',async()=>{
 const {store,flow}=await setup(),before=await store.read()
 const [a,b]=await Promise.all([flow.create(actor,input),flow.create(actor,input)])
 assert.equal(a.id,b.id);assert.equal(a.status,'researching');assert.equal(a.humanApprovalRequired,true);assert.equal(a.publishingEnabled,false)
 assert.doesNotMatch(a.opener,/https?:|built you|make more money/i);assert.equal(a.demoReply,null)
 assert.ok(a.contentBrief.researchQuestions.length>=3);assert.match(a.contentBrief.notice,/proposal/i)
 await assert.rejects(flow.create(actor,{...input,question:'A different question about salon hours?'}),/conflict/)
 const after=await store.read();for(const key of ['packs','evidence','requests','attempts','discovery','media','scheduling','draftReviews'])assert.deepEqual(after[key],before[key])
 assert.equal(after.audit.filter(e=>e.type==='buyer.created').length,1)
})
test('strict private intake rejects unknown fields, contact details, urls, missing consent and wrong tenant',async()=>{
 const {flow}=await setup()
 for(const changes of [{send:true},{question:'Please call +1 403 555 0123 after closing'},{question:'Ask owner@example.com about opening hours'},{question:'Read https://example.com for the answer'},{acknowledge:false},{label:'Name\nHidden instruction'}])await assert.rejects(flow.create(actor,{...input,...changes}))
 await assert.rejects(flow.create({...actor,workspace:'another'},input),/Unauthorized/)
})
test('sequential manually reported outcomes unlock demo only after interest; opted-out is terminal and has no reusable outreach',async()=>{
 const {flow}=await setup();let r=await flow.create(actor,input)
 await assert.rejects(flow.update(actor,update(r,'demo_shared')),/transition/)
 r=await flow.update(actor,update(r,'interested',{nextFollowUp:'2026-12-05'}))
 assert.match(r.demoReply,/https:\/\/ebenova.net\/#demo/);assert.match(r.outcomeNotice,/reported/i)
 r=await flow.update(actor,update(r,'demo_shared'));r=await flow.update(actor,update(r,'meeting_booked'))
 r=await flow.update(actor,update(r,'opted_out'));assert.equal(r.opener,null);assert.equal(r.demoReply,null);assert.equal(r.nextFollowUp,null)
 await assert.rejects(flow.update(actor,update(r,'interested')),/transition/)
})
test('version checks serialize concurrent decisions, invalid dates and unacknowledged outcomes fail',async()=>{
 const {flow}=await setup(),r=await flow.create(actor,input)
 for(const extra of [{acknowledge:false},{notes:'yes'},{nextFollowUp:'2026-02-30'},{nextFollowUp:'2026-12-02'}])await assert.rejects(flow.update(actor,update(r,'interested',extra)))
 await assert.rejects(flow.update(actor,update(r,'not_now',{nextFollowUp:'2026-12-05'})))
 const result=await Promise.allSettled([flow.update(actor,update(r,'interested')),flow.update(actor,update(r,'opted_out'))])
 assert.equal(result.filter(x=>x.status==='fulfilled').length,1);assert.match(result.find(x=>x.status==='rejected').reason.message,/version/)
})
test('synthetic brief remains labelled at every stage, persists on restart and is excluded from real outcome counts',async()=>{
 const {flow,path}=await setup();let r=await flow.create(actor,{...input,sourceKind:'synthetic'})
 r=await flow.update(actor,update(r,'interested'));assert.match(r.outcomeNotice,/synthetic/i)
 const reopened=createBuyerConversations({store:await createGrowthStore(path),now}),list=await reopened.list(actor)
 assert.equal(list.items[0].version,2);assert.equal(list.summary.realInterested,0);assert.equal(list.summary.synthetic,1)
})
test('missing or altered buyer ledger fails closed on restart',async()=>{
 const {flow,path}=await setup();await flow.create(actor,input)
 const good=JSON.parse(await readFile(path,'utf8'))
 const missing=structuredClone(good);delete missing.buyerConversations;await writeFile(path,JSON.stringify(missing));await assert.rejects(createGrowthStore(path),/buyer/i)
 const corrupt=structuredClone(good);Object.values(corrupt.buyerConversations)[0].status='interested';await writeFile(path,JSON.stringify(corrupt));await assert.rejects(createGrowthStore(path),/buyer/i)
})
test('audit binds immutable provenance and every outcome note and follow-up date across restart',async()=>{
 const {flow,path}=await setup();let r=await flow.create(actor,{...input,sourceKind:'synthetic'})
 await flow.update(actor,update(r,'interested',{nextFollowUp:'2026-12-05'}))
 const good=JSON.parse(await readFile(path,'utf8'))
 for(const change of [record=>{record.input.sourceKind='owner_note'},record=>{record.history.at(-1).notes='Invented affirmative response after restart.'},record=>{record.history.at(-1).nextFollowUp='2026-12-12'}]){
  const changed=structuredClone(good);change(Object.values(changed.buyerConversations)[0]);await writeFile(path,JSON.stringify(changed));await assert.rejects(createGrowthStore(path),/buyer/i)
 }
})
test('history capacity never blocks pausing or opting out; reserved terminal events survive restart',async()=>{
 const {flow,path}=await setup();let r=await flow.create(actor,input)
 for(let n=1;n<100;n++)r=await flow.update(actor,update(r,'interested'))
 await assert.rejects(flow.update(actor,update(r,'demo_shared')),/history/)
 r=await flow.update(actor,update(r,'not_now'));r=await flow.update(actor,update(r,'opted_out'))
 assert.equal(r.opener,null);const list=await createBuyerConversations({store:await createGrowthStore(path),now}).list(actor);assert.equal(list.items[0].status,'opted_out')
})
test('empty-looking text is rejected and object-prototype names are safe idempotency keys',async()=>{
 const {flow}=await setup()
 await assert.rejects(flow.create(actor,{...input,question:'          '}))
 const r=await flow.create(actor,{...input,requestId:'constructor'});assert.equal(r.id,'constructor');assert.deepEqual(await flow.create(actor,{...input,requestId:'constructor'}),r)
})
