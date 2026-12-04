import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createGrowthStore} from '../lib/growth/store.js'
import {createGrowthWorkflow} from '../lib/growth/workflow.js'
import {createGrowthApp} from '../lib/growth/server.js'
import {normalizeSalonResearch} from '../lib/growth/discovery.js'
import {createSchedulingWorkflow} from '../lib/growth/scheduling.js'
import {createEditorialImporter} from '../lib/growth/editorial.js'
import {frontDeskWeek} from '../content/frontdesk-week-one.js'
import {createBuyerConversations} from '../lib/growth/buyer-conversations.js'
import {createCampaignProfiles} from '../lib/growth/campaign-profiles.js'
import {createOutcomeTracking} from '../lib/growth/outcome-tracking.js'

const password='test-only-access-password-000000000000'
const origin='http://localhost:3000'
const sample={themes:[{title:'Business questions',observation:'Ebenova handles business questions.',hypothesis:'Salon owners may need this support.',evidenceIds:['owned-frontdesk']}],drafts:['linkedin','facebook','instagram'].map(channel=>({channel,title:'Help while you work',body:'Explore an AI front desk for business questions and callback requests.',evidenceIds:['owned-frontdesk']})),websiteBrief:{title:'Explain integrations',body:'Explain supported booking connections and confirmation requirements.',evidenceIds:['owned-booking']}}
async function server(t,{live=true,discover,facebook,scheduling=false,signalPipeline,buyer=false,profiles=false,tracking=false}={}){
  let calls=0
  const dir=await mkdtemp(join(tmpdir(),'growth-http-'))
  const store=await createGrowthStore(join(dir,'data.json'))
  const fixture=structuredClone(sample)
  if(scheduling)fixture.drafts[1].visualBrief={format:'single_image',headline:'Answer questions while you work',concept:'A branded illustrative question card for salon owners.',altText:'An illustrative question card for salon owners.'}
  const workflow=createGrowthWorkflow({store,discover,generate:async()=>{calls++;return {ok:true,text:JSON.stringify(fixture),model:'synthetic-test'}}})
  const app=createGrowthApp({workflow,password,origin,secureCookies:false,liveEnabled:live,facebook,signalPipeline,outcomeTracking:tracking?createOutcomeTracking({store}):undefined,campaignProfiles:profiles?createCampaignProfiles({store}):undefined,buyerConversations:buyer?createBuyerConversations({store}):undefined,scheduler:scheduling?createSchedulingWorkflow({store}):undefined,editorialImport:createEditorialImporter({store})})
  const http=app.listen(0,'127.0.0.1');await new Promise(resolve=>http.once('listening',resolve))
  t.after(()=>new Promise(resolve=>http.close(resolve)))
  const url=`http://127.0.0.1:${http.address().port}`
  const request=(path,options={})=>fetch(url+path,options)
  const login=await request('/api/growth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({password})})
  const cookie=login.headers.get('set-cookie')?.split(';')[0]
  const {csrf}=await login.json()
  const post=(path,body,headers={})=>request(path,{method:'POST',headers:{origin,cookie,'x-csrf-token':csrf,'content-type':'application/json',...headers},body:JSON.stringify(body)})
  return {request,cookie,csrf,post,calls:()=>calls,store}
}

test('tracking rehearsal is authenticated, origin/CSRF guarded, synthetic-only and disconnected in production composition',async t=>{
 const s=await server(t,{tracking:true,live:false}),base='/api/growth/tracking/'
 assert.equal((await s.request(base+'state')).status,401)
 assert.equal((await s.post(base+'create',{}, {'x-csrf-token':''})).status,403)
 assert.equal((await s.post(base+'create',{}, {origin:'https://evil.test'})).status,403)
 const state=await(await s.request('/api/growth/state',{headers:{cookie:s.cookie}})).json(),proposal=state.outcomeTracking.approvedProposals[0]
 const c=await(await s.post(base+'create',{requestId:'http-campaign-001',profileId:'ebenova',proposalIndex:0,sourceHash:proposal.sourceHash,acknowledge:true})).json()
 const one=await(await s.post(base+'rehearse',{id:c.id,acknowledge:true})).json(),two=await(await s.post(base+'rehearse',{id:c.id,acknowledge:true})).json()
 assert.equal(one.synthetic.events,8);assert.deepEqual(two,one);assert.equal(one.real.payments,null);assert.equal(one.liveConnected,false)
 assert.equal((await s.post(base+'fixture',{verified:true})).status,400)
 for(const path of [base+'live',base+'send','/webhooks/stripe'])assert.equal((await s.post(path,{})).status,404)
 const after=await(await s.request('/api/growth/state',{headers:{cookie:s.cookie}})).json();assert.ok(!('events' in after.outcomeTracking));assert.equal(s.calls(),0)
 const absent=await server(t,{live:false});assert.equal((await absent.post(base+'create',{})).status,503)
})

test('campaign profile overview is metadata-only; individual content and writes require the protected internal session',async t=>{
 const s=await server(t,{profiles:true,live:false}),base='/api/growth/campaign-profiles/'
 assert.equal((await s.request(base+'ebenova')).status,401)
 assert.equal((await s.post(base+'save',{}, {'x-csrf-token':''})).status,403)
 assert.equal((await s.post(base+'save',{}, {origin:'https://evil.test'})).status,403)
 const profile=await(await s.request(base+'ebenova',{headers:{cookie:s.cookie}})).json();assert.equal(profile.proposals.length,3);assert.equal(profile.publishingEnabled,false)
 const overview=await(await s.request('/api/growth/state',{headers:{cookie:s.cookie}})).json();assert.equal(overview.campaignProfiles.length,3);assert.ok(overview.campaignProfiles.every(x=>!x.fields&&!x.proposals))
 assert.equal((await s.request(base+'unknown',{headers:{cookie:s.cookie}})).status,400)
 for(const action of ['send','publish'])assert.equal((await s.post(base+action,{})).status,404)
 assert.equal(s.calls(),0)
 const absent=await server(t,{live:false});assert.equal((await absent.request(base+'ebenova',{headers:{cookie:absent.cookie}})).status,503)
})

test('buyer conversation commands require auth, origin and CSRF; absent production injection remains disabled',async t=>{
 const s=await server(t,{buyer:true,live:false}),path='/api/growth/buyers/create'
 const input={requestId:'http-buyer-0001',label:'Barbershop test A',businessType:'barbershop',topic:'callbacks',question:'How do we hand off callback requests to staff?',sourceKind:'synthetic',acknowledge:true}
 assert.equal((await s.request(path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(input)})).status,401)
 assert.equal((await s.post(path,input,{'x-csrf-token':''})).status,403)
 assert.equal((await s.post(path,input,{origin:'https://evil.test'})).status,403)
 assert.equal((await s.post(path+'?send=true',input)).status,400)
 const created=await s.post(path,input);assert.equal(created.status,200);const r=await created.json();assert.equal(r.demoReply,null)
 const state=await (await s.request('/api/growth/state',{headers:{cookie:s.cookie}})).json();assert.equal(state.buyerConversations.items.length,1);assert.equal(state.buyerConversations.publishingEnabled,false)
 assert.equal(s.calls(),0)
 for(const command of ['send','publish'])assert.equal((await s.post('/api/growth/buyers/'+command,input)).status,404)
 const absent=await server(t,{live:false});assert.equal((await absent.post(path,input)).status,503)
})

test('campaign readiness stays authenticated and public preview serves only reviewed assets',async t=>{
 const s=await server(t,{live:false,scheduling:true})
 assert.equal((await s.request('/api/growth/state')).status,401)
 const state=await (await s.request('/api/growth/state',{headers:{cookie:s.cookie}})).json()
 assert.equal(state.readiness.publishing.enabled,false);assert.equal(state.readiness.content.reviewedFacebookDrafts,0)
 assert.match(state.readiness.pilot.demoLink,/utm_source=facebook/)
 const html=await (await s.request('/site-preview')).text()
 assert.match(html,/insights-home-pilot.css/);assert.match(html,/growth-walkins-example.png/)
 for(const file of ['insights-home-pilot.css','growth-pilot.css','images/growth-walkins-example.png'])assert.equal((await s.request('/'+file)).status,200)
 assert.equal((await s.request('/images/private.png')).status,404)
 assert.equal((await s.post('/api/growth/facebook/publish',{})).status,404)
 const desk=await (await s.request('/growth')).text();assert.match(desk,/id="readiness"/);assert.match(desk,/id="campaign-brief"/)
})

test('source connection requires session, origin and CSRF; unconfigured workspaces stay disconnected',async t=>{
 let calls=0;const s=await server(t,{signalPipeline:{connect:async()=>{calls++;return {status:'complete'}}}}),path='/api/growth/signals/onet/connect'
 assert.equal((await s.request(path,{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'})).status,401)
 assert.equal((await s.post(path,{}, {'x-csrf-token':''})).status,403)
 assert.equal((await s.post(path,{}, {origin:'https://evil.test'})).status,403);assert.equal(calls,0)
 assert.equal((await s.post(path,{})).status,200);assert.equal(calls,1)
 const disconnected=await server(t);assert.equal((await disconnected.post(path,{})).status,503)
})

test('editorial week import is protected, retry-safe, draft-only and does not use AI budget',async t=>{
 const s=await server(t,{live:false}),path='/api/growth/editorial/import'
 assert.equal((await s.request(path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(frontDeskWeek)})).status,401)
 assert.equal((await s.post(path,frontDeskWeek,{'x-csrf-token':''})).status,403)
 assert.equal((await s.post(path,frontDeskWeek,{origin:'https://evil.test'})).status,403)
 const r=await s.post(path,frontDeskWeek);assert.equal(r.status,200);const record=await r.json();assert.equal(record.packIds.length,7)
 assert.deepEqual(await (await s.post(path,frontDeskWeek)).json(),record)
 const state=await s.store.read();assert.equal(state.attempts,0);assert.equal(s.calls(),0);assert.equal(state.audit.filter(e=>e.type==='editorial.imported').length,1)
 assert.ok(Object.values(state.packs).every(p=>p.drafts.every(d=>d.status==='draft')))
})

test('scheduling simulation requires session, origin, CSRF and strict commands; complete approved rehearsal sends nothing',async t=>{
 const s=await server(t,{scheduling:true}),base='/api/growth/facebook-simulation/'
 assert.equal((await s.request(base+'prepare',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'})).status,401)
 assert.equal((await s.post(base+'prepare',{}, {'x-csrf-token':''})).status,403)
 assert.equal((await s.post(base+'prepare',{}, {origin:'https://evil.test'})).status,403)
 const p=await (await s.post('/api/growth/generate',{requestId:'schedule-http',evidenceIds:['owned-frontdesk','owned-booking']})).json()
 assert.equal((await s.post('/api/growth/packs/'+p.id,{version:p.version,index:1,body:sample.drafts[1].body,status:'reviewed'})).status,200)
 assert.equal((await s.post(base+'prepare',{packId:p.id,index:1,version:2,pageId:'nigerian'})).status,400)
 const j=await (await s.post(base+'prepare',{packId:p.id,index:1,version:2})).json()
 assert.equal(j.status,'awaiting_approval')
 assert.equal((await s.request(base+'images/'+j.id)).status,401)
 const image=await s.request(base+'images/'+j.id,{headers:{cookie:s.cookie}});assert.equal(image.status,200);assert.equal(image.headers.get('content-type'),'image/png')
 assert.equal((await s.post(base+'dispatch',{id:j.id,revision:j.revision})).status,400)
 const a=await (await s.post(base+'approve',{id:j.id,revision:j.revision,scheduledFor:new Date(Date.now()+3600000).toISOString(),acknowledge:true})).json()
 const r=await (await s.post(base+'dispatch',{id:j.id,revision:a.revision,scenario:'timeout_after_accept'})).json();assert.equal(r.status,'uncertain')
 const verified=await (await s.post(base+'reconcile',{id:j.id,revision:r.revision})).json();assert.equal(verified.status,'scheduled')
 const done=await (await s.post(base+'simulateDue',{id:j.id,revision:verified.revision})).json();assert.equal(done.status,'published_simulated')
 const data=await (await s.request('/api/growth/state',{headers:{cookie:s.cookie}})).json()
 assert.equal(data.scheduling.publishingEnabled,false);assert.equal(data.scheduling.mode,'simulation_only');assert.ok(!('provider' in data.scheduling));assert.ok(!('image' in data.scheduling.jobs[0]))
 for(const path of ['/api/growth/publish','/api/growth/facebook/publish','/api/growth/ads'])assert.equal((await s.post(path,{})).status,404)
})

test('Facebook connection check is private, same-origin and CSRF guarded; it cannot publish',async t=>{
 let checks=0
 const facebook={status:()=>({configured:true,identityVerified:false,publishingEnabled:false}),check:async()=>{checks++;return {configured:true,identityVerified:true,publishingEnabled:false,page:{id:'1535057569681552',name:'Ebenova Front Desk'}}}}
 const s=await server(t,{facebook})
 assert.equal((await s.request('/api/growth/facebook/connection')).status,401)
 assert.equal((await s.request('/api/growth/facebook/connection',{headers:{cookie:s.cookie}})).status,200)
 assert.equal((await s.post('/api/growth/facebook/connection/check',{}, {'x-csrf-token':''})).status,403)
 assert.equal((await s.post('/api/growth/facebook/connection/check',{}, {origin:'https://evil.test'})).status,403)
 assert.equal(checks,0)
 assert.equal((await s.post('/api/growth/facebook/connection/check',{pageId:'other'})).status,400)
 const checked=await s.post('/api/growth/facebook/connection/check',{})
 assert.equal(checked.status,200);assert.equal((await checked.json()).publishingEnabled,false);assert.equal(checks,1)
 assert.equal((await s.post('/api/growth/facebook/publish',{})).status,404)
})

test('only health is public; authenticated staging state excludes secrets and enables no distribution',async t=>{
  const s=await server(t)
  assert.equal((await s.request('/health')).status,200)
  assert.equal((await s.request('/api/growth/state')).status,401)
  const response=await s.request('/api/growth/state',{headers:{cookie:s.cookie}})
  const data=await response.json()
  assert.equal(data.mode,'draft_only');assert.equal(data.distributionEnabled,false)
  assert.equal(data.workspace,'ebenova-frontdesk');assert.ok(!JSON.stringify(data).includes(password))
})

test('protected discovery endpoint admits only registered sources and cannot send or generate',async t=>{
  let fetches=0
  const source=JSON.parse(await readFile(new URL('./fixtures/growth-salon-audit.json',import.meta.url),'utf8'))
  const s=await server(t,{discover:async()=>{fetches++;return normalizeSalonResearch(source)}})
  assert.equal((await s.request('/api/growth/discover',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'})).status,401)
  assert.equal((await s.post('/api/growth/discover',{requestId:'discovery-http',url:'https://reddit.com'})).status,400)
  const response=await s.post('/api/growth/discover',{requestId:'discovery-http'})
  assert.equal(response.status,200);assert.equal((await response.json()).added,4)
  assert.equal((await s.post('/api/growth/discover',{requestId:'discovery-http'})).status,200)
  assert.equal(fetches,1);assert.equal(s.calls(),0)
  const state=await (await s.request('/api/growth/state',{headers:{cookie:s.cookie}})).json();const id=state.reviewQueue.items[0].id
  assert.equal((await s.post('/api/growth/opportunities/dismiss',{id},{'x-csrf-token':''})).status,403)
  assert.equal((await s.post('/api/growth/opportunities/dismiss',{id})).status,200)
  const after=await (await s.request('/api/growth/state',{headers:{cookie:s.cookie}})).json()
  assert.ok(!after.reviewQueue.items.some(item=>item.id===id));assert.equal(after.attempts,0)
})

test('cross-origin, missing CSRF, unknown workspaces and publishing/outreach routes cannot mutate',async t=>{
  const s=await server(t)
  assert.equal((await s.post('/api/growth/generate',{requestId:'request-0001',evidenceIds:['owned-frontdesk']},{origin:'https://evil.test'})).status,403)
  assert.equal((await s.post('/api/growth/generate',{}, {'x-csrf-token':''})).status,403)
  assert.equal((await s.post('/api/growth/generate',{workspace:'other',requestId:'request-0001',evidenceIds:['owned-frontdesk']})).status,400)
  for(const path of ['/api/growth/publish','/api/growth/send','/v1/search','/v1/billing/checkout']) assert.equal((await s.post(path,{})).status,404)
  assert.equal(s.calls(),0)
})

test('end-to-end evidence selection, generation, reload and conflict-safe review',async t=>{
  const s=await server(t)
  const result=await s.post('/api/growth/generate',{requestId:'request-0001',evidenceIds:['owned-frontdesk','owned-booking']})
  assert.equal(result.status,200);const pack=await result.json();assert.equal(pack.drafts.length,3)
  const edit={version:1,index:0,body:'Explore how a front desk can help answer your business questions.',status:'reviewed'}
  assert.equal((await s.post(`/api/growth/packs/${pack.id}`,edit)).status,200)
  assert.equal((await s.post(`/api/growth/packs/${pack.id}`,edit)).status,409)
  const state=await (await s.request('/api/growth/state',{headers:{cookie:s.cookie}})).json()
  assert.equal(state.packs[pack.id].drafts[0].status,'reviewed')
  assert.equal(state.packs[pack.id].claimsVerified,false)
})

test('disabled live generation fails closed before provider use and storage reservations',async t=>{
  const s=await server(t,{live:false})
  assert.equal((await s.post('/api/growth/images/generate',{requestId:'images-disabled'})).status,503)
  assert.equal((await s.post('/api/growth/generate',{requestId:'request-0001',evidenceIds:['owned-frontdesk']})).status,503)
  assert.equal(s.calls(),0);assert.equal((await s.store.read()).attempts,0)
})

test('owner notes require permission, exclude contacts and disallow third-party collection',async t=>{
  const s=await server(t)
  const note={id:'owner-note-1',title:'First-party research note',body:'A synthetic scenario for discussing business questions.',sourceKind:'synthetic',observedAt:new Date().toISOString(),rightsConfirmed:true}
  assert.equal((await s.post('/api/growth/evidence',{...note,rightsConfirmed:false})).status,400)
  assert.equal((await s.post('/api/growth/evidence',{...note,url:'https://reddit.com/r/test'})).status,400)
  assert.equal((await s.post('/api/growth/evidence',{...note,body:'Please contact customer@example.com for further information.'})).status,400)
  assert.equal((await s.post('/api/growth/evidence',note)).status,201)
})

test('logout invalidates session; login rejects wrong secrets and rate-limits attempts',async t=>{
  const s=await server(t)
  assert.equal((await s.post('/api/growth/logout',{})).status,200)
  assert.equal((await s.request('/api/growth/state',{headers:{cookie:s.cookie}})).status,401)
  for(let i=0;i<9;i++) assert.equal((await s.request('/api/growth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({password:'wrong'})})).status,401)
  assert.equal((await s.request('/api/growth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({password:'wrong'})})).status,429)
})
