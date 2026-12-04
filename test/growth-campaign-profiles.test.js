import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {generateKeyPairSync} from 'node:crypto'
import {sealGrowthBackup,openGrowthBackup} from '../lib/growth/backup.js'
import {createGrowthStore} from '../lib/growth/store.js'
import {createCampaignProfiles} from '../lib/growth/campaign-profiles.js'
const actor={workspace:'ebenova-frontdesk',principal:'internal-operator'}
const fields={offer:'Synthetic haircut enquiry service',audience:'Adults looking for a haircut',area:'Synthetic local area',claims:'Ask the team about service details and availability.',restrictions:'Do not promise an appointment or price.',ctaUrl:'https://perfecttouchyyc.ca/book-appointment/'}
const command=(extra={})=>({profileId:'perfect-touch',version:0,requestId:'profile-save-0001',fields,notes:'Synthetic rehearsal only; owner confirmation is pending.',acknowledge:true,...extra})
async function setup(){const path=join(await mkdtemp(join(tmpdir(),'growth-profile-')),'state.json'),store=await createGrowthStore(path);return {path,store,flow:createCampaignProfiles({store})}}
test('three profiles prepare nine distinct review-required proposals without creating packs or spending',async()=>{
 const {flow,store}=await setup(),before=await store.read(),overview=await flow.list(actor)
 assert.equal(overview.length,3);assert.ok(overview.every(x=>!('fields' in x)&&!('proposals' in x)))
 let count=0
 for(const meta of overview){const r=await flow.get(actor,meta.id);count+=r.proposals.length;assert.equal(r.humanApprovalRequired,true);assert.equal(r.publishingEnabled,false);assert.equal(r.status,'owner_confirmation_pending');assert.ok(Object.values(r.measurement).every(x=>x===null))}
 assert.equal(count,9);assert.match((await flow.get(actor,'ebenova')).proposals[0].caption,/https:\/\/ebenova.net\/#demo/)
 assert.match((await flow.get(actor,'stilt-heights')).proposals[0].caption,/clean/i)
 assert.deepEqual(await store.read(),before)
})
test('claim and CTA gates reject normalized controls, contact paths, unapproved hosts and performance promises',async()=>{
 const {flow}=await setup()
 for(const changes of [{claims:'Triple your revenue in thirty days.'},{claims:'Your sales will grow overnight.'},{offer:'Visit evil.com for the offer'},{ctaUrl:'https://perfecttouch\nyyc.ca/'},{ctaUrl:'https://intranet.corp/'},{ctaUrl:'https://perfecttouchyyc.ca/customer/jane@example.com'},{ctaUrl:'https://perfecttouchyyc.ca/customer/jane%40example.com'},{ctaUrl:'https://stiltheights.com/'}])await assert.rejects(flow.save(actor,command({fields:{...fields,...changes}})))
})
test('raw persisted strings cannot change while their normalized audit hash remains unchanged',async()=>{
 const {flow,path}=await setup();await flow.save(actor,command());const state=JSON.parse(await readFile(path,'utf8'));state.campaignProfiles['perfect-touch'].revisions[0].fields.offer='  '+fields.offer+'  ';await writeFile(path,JSON.stringify(state));await assert.rejects(createGrowthStore(path),/profile/i)
})
test('profile revisions are atomic, idempotent, isolated and restart-safe, without changing original packs and quotas',async()=>{
 const {flow,store,path}=await setup(),before=await store.read()
 const [a,b]=await Promise.all([flow.save(actor,command()),flow.save(actor,command())]);assert.equal(a.version,1);assert.deepEqual(a,b)
 assert.equal((await flow.get(actor,'stilt-heights')).version,0);assert.doesNotMatch(JSON.stringify(await flow.get(actor,'stilt-heights')),/Synthetic haircut/)
 await assert.rejects(flow.save(actor,command({profileId:'stilt-heights',fields:{...fields,ctaUrl:'https://stiltheights.com/#contact'}})),/conflict/)
 await assert.rejects(flow.save(actor,command({fields:{...fields,offer:'Different synthetic offer'}})),/conflict/)
 const results=await Promise.allSettled(['profile-save-0002','profile-save-0003'].map(requestId=>flow.save(actor,command({requestId,version:1}))))
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1)
 const after=await store.read();for(const key of Object.keys(before).filter(k=>k!=='audit'))assert.deepEqual(after[key],before[key],key)
 const reopened=createCampaignProfiles({store:await createGrowthStore(path)});assert.equal((await reopened.get(actor,'perfect-touch')).version,2)
 assert.notEqual(a.proposals[0].sourceHash,(await reopened.get(actor,'perfect-touch')).proposals[0].sourceHash)
})
test('untrusted fields reject private contacts, guarantees, invalid URLs, unknown fields and unauthorized workspace',async()=>{
 const {flow}=await setup()
 for(const changes of [{offer:'Guaranteed 100% revenue growth'},{claims:'Email owner@example.com for private details'},{ctaUrl:'http://example.com'},{ctaUrl:'https://127.0.0.1/admin'},{ctaUrl:'https://example.com/?secret=abc'},{ctaUrl:'https://user:pass@example.com/'},{offer:'        '},{send:true}])await assert.rejects(flow.save(actor,command({fields:{...fields,...changes}})))
 await assert.rejects(flow.save(actor,command({acknowledge:false})));await assert.rejects(flow.get({...actor,workspace:'other'},'ebenova'),/Unauthorized/)
 await assert.rejects(flow.get(actor,'constructor'));await assert.rejects(flow.save(actor,command({profileId:'unknown'})))
})
test('missing, altered or cross-profile ledger/audit fails closed',async()=>{
 const {flow,path}=await setup();await flow.save(actor,command());const good=JSON.parse(await readFile(path,'utf8'))
 for(const change of [s=>delete s.campaignProfiles,s=>{s.campaignProfiles['perfect-touch'].revisions[0].fields.offer='Changed without owner review'},s=>{s.campaignProfiles['stilt-heights']=s.campaignProfiles['perfect-touch'];delete s.campaignProfiles['perfect-touch']}]){
  const changed=structuredClone(good);change(changed);await writeFile(path,JSON.stringify(changed));await assert.rejects(createGrowthStore(path),/profile/i)
 }
})
test('encrypted state recovery retains profile revision bindings and all three drafts in a separate store',async()=>{
 const {flow,store}=await setup(),expected=await flow.save(actor,command()),pair=generateKeyPairSync('rsa',{modulusLength:3072})
 const envelope=sealGrowthBackup(await store.read(),{publicKey:pair.publicKey.export({type:'spki',format:'pem'}).toString(),scope:'staging'})
 const recovered=openGrowthBackup(envelope,{privateKey:pair.privateKey,scope:'staging'}),path=join(await mkdtemp(join(tmpdir(),'growth-profile-recovered-')),'state.json');await writeFile(path,JSON.stringify(recovered))
 assert.deepEqual(await createCampaignProfiles({store:await createGrowthStore(path)}).get(actor,'perfect-touch'),expected)
})
