import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {generateKeyPairSync} from 'node:crypto'
import {createGrowthStore} from '../lib/growth/store.js'
import {createWeeklyReview,createStagingWeeklyReview} from '../lib/growth/weekly-review.js'
import {createEditorialImporter} from '../lib/growth/editorial.js'
import {frontDeskWeek} from '../content/frontdesk-week-one.js'
import {sealGrowthBackup,openGrowthBackup} from '../lib/growth/backup.js'

const at='2026-12-10T12:00:00.000Z',actor={workspace:'ebenova-frontdesk',principal:'internal-operator'}
const prospect=(id='salon-one',extra={})=>({id,business:'Synthetic salon '+id,market:'Calgary, Canada',sourceUrl:'https://salon.example/about',observedAt:at,fit:'A synthetic example of answering business questions while staff work.',contactStatus:'new',contactEmail:'owner@salon.example',contactEvidence:{url:'https://salon.example/about',observedAt:at,basis:'published_business_contact',role:'business_operations',noUnsolicitedStatementObserved:true},draft:'Synthetic invitation for review only. Nothing will be sent.',synthetic:true,...extra})
async function fixture({suppressionCheck=async()=> 'clear'}={}){
 const path=join(await mkdtemp(join(tmpdir(),'weekly-review-')),'state.json'),store=await createGrowthStore(path)
 return {path,store,w:createWeeklyReview({store,now:()=>at,suppressionCheck})}
}
test('weekly queue caps at three prospects and two existing posts, with stable order and original seven packs intact',async()=>{
 const {store,w}=await fixture();await createEditorialImporter({store})(actor,frontDeskWeek);const before=await store.read()
 for(const id of ['salon-d','salon-b','salon-a','salon-c'])await w.curate(actor,prospect(id))
 const list=await w.list(actor)
 assert.deepEqual(list.prospects.map(p=>p.id),['salon-a','salon-b','salon-c']);assert.equal(list.posts.length,2)
 assert.deepEqual((await store.read()).packs,before.packs);assert.equal(list.sendingEnabled,false);assert.equal(list.publishingEnabled,false)
 assert.equal(list.outcomes.replies,null);assert.equal(list.outcomes.demos,null);assert.equal(list.outcomes.payments,null)
 assert.ok(list.prospects.every(p=>p.synthetic&&p.buyingIntent==='not_established'))
})
test('real intake derives stable recipient identity, retains source evidence and cannot accept caller sent/clear/synthetic flags',async()=>{
 const {w,store}=await fixture({suppressionCheck:async()=> 'unknown'}),p=prospect(),{id,contactStatus,synthetic,...input}=p
 const a=await w.intake(actor,input),b=await w.intake(actor,input);assert.equal(a.id,b.id);assert.match(a.id,/^real-/);assert.equal(a.synthetic,false)
 assert.equal(Object.values((await store.read()).weeklyReview.prospects).length,1)
 const list=await w.list(actor);assert.equal(list.prospects.length,0);assert.equal(list.held.length,1);assert.equal(list.held[0].reason,'readiness_unknown')
 for(const extra of [{contactStatus:'sent'},{synthetic:true},{suppression:'clear'},{id:'caller-choice'}])await assert.rejects(w.intake(actor,{...input,...extra}))
 await assert.rejects(w.intake({...actor,workspace:'other'},input))
})
test('live contacted and suppressed findings cannot reappear as new invitations, including after intake',async()=>{
 let status='contacted';const {w}=await fixture({suppressionCheck:async()=>status}),{id,contactStatus,synthetic,...input}=prospect()
 const item=await w.intake(actor,input);assert.equal(item.contactStatus,'sent')
 let list=await w.list(actor);assert.equal(list.prospects.length,0);assert.equal(list.followups.length,1)
 status='suppressed';list=await w.list(actor);assert.equal(list.followups.length,0);assert.equal(list.held[0].reason,'suppressed')
})
test('staging fixture mode is explicit, never grants clearance to real businesses and is idempotent across reopening',async()=>{
 const {store}=await fixture(),original=await store.read()
 assert.equal(await createStagingWeeklyReview({store,env:{}}),undefined);assert.deepEqual(await store.read(),original)
 await assert.rejects(createStagingWeeklyReview({store,env:{GROWTH_WEEKLY_REVIEW_ENABLED:'true',GROWTH_STAGE_MODE:'production'}}))
 const env={GROWTH_WEEKLY_REVIEW_ENABLED:'true',GROWTH_STAGE_MODE:'staging',GROWTH_WEEKLY_SYNTHETIC_REHEARSAL:'true'}
 const w=await createStagingWeeklyReview({store,env,now:()=>at});assert.equal((await w.list(actor)).prospects.length,3)
 await w.curate(actor,prospect('real-business',{synthetic:false}));assert.equal((await w.list(actor)).prospects.length,3);assert.equal((await w.list(actor)).heldCount,1)
 const before=await store.read();await createStagingWeeklyReview({store,env,now:()=>at});assert.deepEqual(await store.read(),before)
})
test('sent, declined, held, stale, future and suppressed candidates never appear as new prospects; unknown readiness holds',async()=>{
 const {w}=await fixture({suppressionCheck:async p=>p.id==='salon-blocked'?'suppressed':p.id==='salon-unknown'?'unknown':'clear'})
 for(const status of ['sent','replied','declined','held'])await w.curate(actor,prospect('salon-'+status,{contactStatus:status}))
 await w.curate(actor,prospect('salon-stale',{observedAt:'2026-01-01T00:00:00.000Z'}))
 for(const id of ['salon-blocked','salon-unknown','salon-ready'])await w.curate(actor,prospect(id))
 await assert.rejects(w.curate(actor,prospect('salon-future',{observedAt:'2027-01-01T00:00:00.000Z'})))
 const list=await w.list(actor);assert.deepEqual(list.prospects.map(p=>p.id),['salon-ready']);assert.equal(list.followups.length,2);assert.equal(list.heldCount,5)
 const defaultClosed=createWeeklyReview({store:(await fixture()).store,now:()=>at});await defaultClosed.curate(actor,prospect());assert.equal((await defaultClosed.list(actor)).prospects.length,0)
})
test('authorized, versioned review is retry-safe, concurrent conflicting decisions are refused and dismiss survives restart',async()=>{
 const {w,path,store}=await fixture();await w.curate(actor,prospect())
 const command={requestId:'review-0001',id:'salon-one',version:1,action:'reviewed'}
 const first=await w.decide(actor,command);assert.equal(first.version,2);assert.deepEqual(await w.decide(actor,command),first)
 await assert.rejects(w.decide(actor,{...command,action:'dismissed'}),/conflict/i)
 const results=await Promise.allSettled(['reviewed','dismissed'].map((action,i)=>w.decide(actor,{...command,requestId:'review-race-'+i,version:2,action})))
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
 const current=(await w.list(actor)).prospects[0];await w.decide(actor,{requestId:'dismiss-0001',id:current.id,version:current.version,action:'dismissed'})
 const reopened=createWeeklyReview({store:await createGrowthStore(path),now:()=>at,suppressionCheck:async()=> 'clear'})
 assert.equal((await reopened.list(actor)).prospects.length,0);assert.equal((await store.read()).weeklyReview.prospects['salon-one'].contactStatus,'new')
})
test('rejects unauthorized scopes, unsafe URLs, injected fields, oversized records and forged clear status',async()=>{
 const {w}=await fixture()
 await assert.rejects(w.list({...actor,workspace:'other'}));await assert.rejects(w.curate({...actor,principal:'other'},prospect()))
 for(const url of ['javascript:alert(1)','https://user:password@salon.example/','http://salon.example/','https://127.0.0.1/','https://salon.example/?token=private'])await assert.rejects(w.curate(actor,prospect('salon-unsafe',{sourceUrl:url})))
 await assert.rejects(w.curate(actor,prospect('salon-forged',{suppression:'clear'})))
 await assert.rejects(w.curate(actor,prospect('salon-large',{fit:'x'.repeat(1001)})))
 await w.curate(actor,prospect());await assert.rejects(w.curate(actor,prospect('salon-one',{business:'Changed source identity'})),/conflict/i)
 await assert.rejects(w.decide(actor,{requestId:'forged-0001',id:'salon-one',version:1,action:'sent'}))
})
test('suppression is rechecked at decision time; unknown and rejected checks cannot approve a prospect',async()=>{
 let value='clear';const {w}=await fixture({suppressionCheck:async()=>value});await w.curate(actor,prospect())
 value='suppressed';await assert.rejects(w.decide(actor,{requestId:'blocked-0001',id:'salon-one',version:1,action:'reviewed'}),/held/i)
 value='unknown';assert.equal((await w.list(actor)).prospects.length,0)
})
test('public contact details need matching source provenance and a fresh observation, not merely an email string',async()=>{
 const {w}=await fixture();await assert.rejects(w.curate(actor,prospect('salon-unproven',{contactEvidence:undefined})))
 await assert.rejects(w.curate(actor,prospect('salon-wrongsource',{contactEvidence:{url:'https://unrelated.example/about',observedAt:at,basis:'published_business_contact',role:'business_operations',noUnsolicitedStatementObserved:true}})))
 await w.curate(actor,prospect('salon-stalecontact',{contactEvidence:{url:'https://salon.example/about',observedAt:'2026-01-01T00:00:00.000Z',basis:'published_business_contact',role:'business_operations',noUnsolicitedStatementObserved:true}}))
 assert.equal((await w.list(actor)).prospects.length,0)
})
test('reopen rejects tampered decision or missing ledger; encrypted separate recovery retains decisions and original packs',async()=>{
 const {w,store,path}=await fixture();await createEditorialImporter({store})(actor,frontDeskWeek);await w.curate(actor,prospect());await w.decide(actor,{requestId:'restore-0001',id:'salon-one',version:1,action:'reviewed'})
 const state=await store.read(),pair=generateKeyPairSync('rsa',{modulusLength:3072}),bytes=sealGrowthBackup(state,{publicKey:pair.publicKey.export({format:'pem',type:'spki'}).toString(),scope:'staging',at})
 const recovered=openGrowthBackup(bytes,{privateKey:pair.privateKey,scope:'staging'}),destination=join(await mkdtemp(join(tmpdir(),'weekly-restore-')),'state.json');await writeFile(destination,JSON.stringify(recovered))
 const restored=await createGrowthStore(destination);assert.deepEqual((await restored.read()).weeklyReview,state.weeklyReview);assert.deepEqual((await restored.read()).packs,state.packs)
 const raw=JSON.parse(await readFile(path,'utf8'));raw.weeklyReview.prospects['salon-one'].reviewStatus='draft';await writeFile(path,JSON.stringify(raw));await assert.rejects(createGrowthStore(path),/weekly/i)
 delete raw.weeklyReview;await writeFile(path,JSON.stringify(raw));await assert.rejects(createGrowthStore(path),/weekly/i)
})
