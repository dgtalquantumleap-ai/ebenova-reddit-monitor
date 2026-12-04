import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {createProductionGrowthGateway} from '../lib/growth/production.js'
import {signMultiResult} from '../lib/growth/multi-results.js'
const hash=email=>createHash('sha256').update(email.trim().toLowerCase()).digest('hex')
const ids=['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222']
const keys={CA:'a'.repeat(64),US:'b'.repeat(64)}
const enrollments=['CA','US'].map((country,i)=>({id:ids[i],country,environment:'live',tenantId:'tenant-'+country.toLowerCase(),label:'Synthetic '+country,readers:['reader-'+country.toLowerCase()]}))
const readers=['CA','US'].map(country=>({ownerHash:hash(country+'@synthetic.example.test'),principal:'reader-'+country.toLowerCase(),tenantId:'tenant-'+country.toLowerCase()}))
const base={GROWTH_DESK_ENABLED:'true',GROWTH_DESK_OWNER:'operator@synthetic.example.test',APP_URL:'https://ebenova.org',RAILWAY_VOLUME_MOUNT_PATH:'/data',RAILWAY_REPLICA_COUNT:'1'}
const config={...base,GROWTH_MULTI_RESULTS_ENABLED:'true',GROWTH_MULTI_RESULTS_ENROLLMENTS:JSON.stringify(enrollments),GROWTH_MULTI_RESULTS_READERS:JSON.stringify(readers),GROWTH_MULTI_RESULTS_CA_SECRET:keys.CA,GROWTH_MULTI_RESULTS_US_SECRET:keys.US}
async function fixture(t,env=config){const dataPath=join(await mkdtemp(join(tmpdir(),'multi-prod-')),'state.json'),authenticate=async req=>{const key=req.headers.authorization?.replace(/^Bearer synthetic-reader-/, '');return ['CA','US'].includes(key)?{ok:true,owner:key+'@synthetic.example.test'}:{ok:false}},gateway=await createProductionGrowthGateway({env,authenticate,dataPath,secureCookies:false});const app=express();app.use(gateway.handle);app.get('/legacy',(_q,r)=>r.json({legacy:true}));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)));return {gateway,request:(path,init)=>fetch('http://127.0.0.1:'+server.address().port+path,init)}}
test('production composition connects signed country events and derives reader tenant from existing identity only',async t=>{
 const s=await fixture(t);assert.equal(s.gateway.available,true)
 for(const [i,country]of ['CA','US'].entries()){
  const e={schema:3,eventId:'',country,environment:'live',enrollmentId:ids[i],workspaceId:'33333333-3333-4333-8333-333333333333',type:'signup_registered',occurredAt:new Date().toISOString(),checkoutId:null};e.eventId='fd3-'+createHash('sha256').update(JSON.stringify([e.country,e.environment,e.enrollmentId,e.workspaceId,e.type])).digest('hex');const body=JSON.stringify(e),timestamp=String(Math.floor(Date.now()/1000));
  const init={method:'POST',headers:{'content-type':'application/json','x-ebenova-source':country,'x-ebenova-timestamp':timestamp,'x-ebenova-signature':signMultiResult({body,country,timestamp,secret:keys[country]})},body};
  const first=await s.request('/integrations/frontdesk/workspaces',init);assert.equal(first.status,200);assert.equal((await first.json()).duplicate,false);assert.equal((await (await s.request('/integrations/frontdesk/workspaces',init)).json()).duplicate,true)
  const r=await s.request('/api/growth/workspace-results',{headers:{authorization:'Bearer synthetic-reader-'+country}}),v=await r.json();assert.equal(r.status,200);assert.equal(v.businesses.length,1);assert.equal(v.businesses[0].country,country);assert.equal(v.businesses[0].signups,1);assert.equal(v.humanApprovalRequired,true);assert.equal(v.publishingEnabled,false);assert.ok(!JSON.stringify(v).includes(e.workspaceId));
 }
 assert.equal((await s.request('/api/growth/workspace-results')).status,401);assert.equal((await s.request('/api/growth/workspace-results',{headers:{authorization:'Bearer unknown'}})).status,401);assert.equal((await s.request('/api/growth/workspace-results?tenantId=tenant-us',{headers:{authorization:'Bearer CA'}})).status,400);assert.equal((await s.request('/api/growth/state',{headers:{authorization:'Bearer CA'}})).status,401);assert.equal((await s.request('/legacy')).status,200)
})
test('production multi results default off; ambiguous or nonmember reader mappings fail closed',async t=>{
 const closed=await fixture(t,base);assert.equal((await closed.request('/integrations/frontdesk/workspaces',{method:'POST'})).status,404);assert.equal((await closed.request('/api/growth/workspace-results')).status,404)
 for(const list of [[...readers,{...readers[0],tenantId:'tenant-us'}],[{...readers[0],principal:'unknown'},readers[1]]]){const s=await fixture(t,{...config,GROWTH_MULTI_RESULTS_READERS:JSON.stringify(list)});assert.equal(s.gateway.available,false);assert.equal((await s.request('/legacy')).status,200)}
})
