import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {generateKeyPairSync} from 'node:crypto'
import {sealGrowthBackup,openGrowthBackup} from '../lib/growth/backup.js'
import {createGrowthStore} from '../lib/growth/store.js'
import {createCampaignProfiles} from '../lib/growth/campaign-profiles.js'
import {createOutcomeTracking} from '../lib/growth/outcome-tracking.js'
const actor={workspace:'ebenova-frontdesk',principal:'internal-operator'},at='2026-12-04T02:00:00.000Z',now=()=>at
async function setup(){const path=join(await mkdtemp(join(tmpdir(),'growth-tracking-')),'state.json'),store=await createGrowthStore(path),flow=createOutcomeTracking({store,now}),profile=await createCampaignProfiles({store}).get(actor,'ebenova');const command={requestId:'campaign-test-0001',profileId:'ebenova',proposalIndex:0,sourceHash:profile.proposals[0].sourceHash,acknowledge:true};return {path,store,flow,profile,command}}
const fixture=(campaign,extra={})=>({schema:1,eventId:'syn-payment-delivery-001',campaignId:campaign.id,journeyId:'syn-journey-001',subjectId:'syn-invoice-001',type:'payment_succeeded',occurredAt:at,amountMinor:39900,currency:'CAD',...extra})
test('campaign binds exact approved Ebenova content; retries reuse it, wrong tenant/content/client profile reject',async()=>{
 const {flow,command,store}=await setup(),before=await store.read();const [a,b]=await Promise.all([flow.create(actor,command),flow.create(actor,command)])
 assert.equal(a.id,b.id);assert.equal(a.mode,'synthetic_only');assert.equal(a.snapshot.sourceHash,command.sourceHash)
 await assert.rejects(flow.create(actor,{...command,proposalIndex:1}),/conflict/)
 for(const change of [{profileId:'perfect-touch'},{sourceHash:'a'.repeat(64)},{acknowledge:false},{publishingApproved:true}])await assert.rejects(flow.create(actor,{...command,requestId:'other-request-0001',...change}))
 await assert.rejects(flow.create({...actor,workspace:'other'},command),/Unauthorized/)
 const after=await store.read();for(const key of Object.keys(before).filter(k=>k!=='audit'))assert.deepEqual(after[key],before[key],key)
 assert.equal(after.audit.filter(x=>x.type==='tracking.campaign.created').length,1)
})
test('event delivery and logical subject retries count once under concurrency, while conflicting IDs and reassignment reject',async()=>{
 const {flow,command}=await setup(),c=await flow.create(actor,command),input=fixture(c)
 await Promise.all([flow.recordFixture(actor,input),flow.recordFixture(actor,input),flow.recordFixture(actor,{...input,eventId:'syn-new-delivery-001'})])
 let s=await flow.list(actor);assert.equal(s.synthetic.events,1);assert.equal(s.synthetic.stages.payment_succeeded,1);assert.equal(s.synthetic.grossMinor.CAD,39900);assert.equal(s.real.connection,'not_connected');assert.equal(s.real.payments,null)
 await assert.rejects(flow.recordFixture(actor,{...input,amountMinor:40000}),/conflict/)
 const second=await flow.create(actor,{...command,requestId:'campaign-second-0002',proposalIndex:1,sourceHash:(await setup()).profile.proposals[1].sourceHash})
 await assert.rejects(flow.recordFixture(actor,{...input,eventId:'syn-other-delivery-001',campaignId:second.id}),/correlation|conflict/)
 await assert.rejects(flow.recordFixture(actor,{...input,eventId:'syn-other-delivery-002',journeyId:'syn-journey-002'}),/correlation|conflict/)
})
test('out-of-order stages do not invent missing stages; amounts stay separated by currency',async()=>{
 const {flow,command}=await setup(),c=await flow.create(actor,command)
 await flow.recordFixture(actor,fixture(c));await flow.recordFixture(actor,fixture(c,{eventId:'syn-usd-001',subjectId:'syn-invoice-usd',amountMinor:29900,currency:'USD'}))
 await flow.recordFixture(actor,fixture(c,{eventId:'syn-enquiry-001',subjectId:'syn-enquiry-001',type:'enquiry_received',amountMinor:undefined,currency:undefined}))
 const s=await flow.list(actor);assert.deepEqual(s.synthetic.grossMinor,{CAD:39900,USD:29900});assert.equal(s.synthetic.stages.signup_created,0);assert.equal(s.synthetic.stages.activation_completed,0);assert.equal(s.synthetic.stages.enquiry_received,1)
})
test('strict fixture command rejects live/verified flags, personal payload, time and monetary errors',async()=>{
 const {flow,command}=await setup(),c=await flow.create(actor,command),input=fixture(c)
 for(const changes of [{verified:true},{source:'stripe'},{email:'person@example.com'},{journeyId:'person@example.com'},{type:'click'},{occurredAt:'2027-01-01T00:00:00.000Z'},{occurredAt:'2026-12-01T00:00:00.000Z'},{currency:'EUR'},{amountMinor:-1},{amountMinor:1.5},{amountMinor:undefined},{type:'enquiry_received'}])await assert.rejects(flow.recordFixture(actor,{...input,...changes}))
})
test('full synthetic rehearsal replays without duplicates, persists after restart and never populates real totals',async()=>{
 const {flow,command,path,store}=await setup(),c=await flow.create(actor,command)
 const one=await flow.rehearse(actor,{id:c.id,acknowledge:true}),before=await store.read(),two=await flow.rehearse(actor,{id:c.id,acknowledge:true})
 assert.equal(one.synthetic.events,8);assert.deepEqual(two,one);assert.deepEqual(await store.read(),before)
 const recovered=createOutcomeTracking({store:await createGrowthStore(path),now});assert.deepEqual(await recovered.list(actor),one);assert.ok(Object.entries(one.real).filter(([k])=>k!=='connection').every(([,v])=>v===null))
})
test('missing, modified or normalized-raw ledger/audit fails closed on restart',async()=>{
 const {flow,command,path}=await setup(),c=await flow.create(actor,command);await flow.recordFixture(actor,fixture(c));const good=JSON.parse(await readFile(path,'utf8'))
 for(const change of [s=>delete s.outcomeTracking,s=>{Object.values(s.outcomeTracking.events)[0].event.amountMinor=1},s=>{Object.values(s.outcomeTracking.campaigns)[0].snapshot.caption+=' '},s=>{Object.values(s.outcomeTracking.events)[0].source='stripe'}]){const bad=structuredClone(good);change(bad);await writeFile(path,JSON.stringify(bad));await assert.rejects(createGrowthStore(path),/tracking/i)}
})
test('changed profile approval blocks new campaigns while preserving the earlier approved campaign history',async()=>{
 const {flow,command,profile,store,path}=await setup(),c=await flow.create(actor,command)
 await createCampaignProfiles({store,now}).save(actor,{profileId:'ebenova',requestId:'stale-profile-0001',version:0,fields:{...profile.fields,offer:'Synthetic revised callback enquiry offer'},notes:'Synthetic profile revision for stale-approval testing.',acknowledge:true})
 await assert.rejects(flow.create(actor,{...command,requestId:'new-campaign-0002'}),/approval changed/)
 assert.equal((await flow.create(actor,command)).id,c.id)
 assert.equal((await createOutcomeTracking({store:await createGrowthStore(path),now}).list(actor)).campaigns[0].snapshot.sourceHash,command.sourceHash)
})
test('encrypted backup recovers tracking ledger and repeat rehearsal without duplicate events in a separate store',async()=>{
 const {flow,command,store}=await setup(),c=await flow.create(actor,command),expected=await flow.rehearse(actor,{id:c.id,acknowledge:true}),pair=generateKeyPairSync('rsa',{modulusLength:3072})
 const bytes=sealGrowthBackup(await store.read(),{publicKey:pair.publicKey.export({type:'spki',format:'pem'}).toString(),scope:'staging'}),state=openGrowthBackup(bytes,{privateKey:pair.privateKey,scope:'staging'})
 const path=join(await mkdtemp(join(tmpdir(),'tracking-recovered-')),'state.json');await writeFile(path,JSON.stringify(state))
 const recovered=createOutcomeTracking({store:await createGrowthStore(path),now});assert.deepEqual(await recovered.rehearse(actor,{id:c.id,acknowledge:true}),expected)
})
test('a deduplicated delivery ID stays reserved across restart and cannot be rebound to another outcome',async()=>{
 const {flow,command,path}=await setup(),c=await flow.create(actor,command),input=fixture(c)
 await flow.recordFixture(actor,input);await flow.recordFixture(actor,{...input,eventId:'syn-alias-delivery-001'})
 const recovered=createOutcomeTracking({store:await createGrowthStore(path),now})
 await assert.rejects(recovered.recordFixture(actor,{...input,eventId:'syn-alias-delivery-001',subjectId:'syn-different-invoice'}),/conflict/)
 assert.equal((await recovered.list(actor)).synthetic.grossMinor.CAD,39900)
})
