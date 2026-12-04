import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash,generateKeyPairSync} from 'node:crypto'
import {createGrowthStore} from '../lib/growth/store.js'
import {sealGrowthBackup,openGrowthBackup} from '../lib/growth/backup.js'
import {createMultiResults,createMultiResultsRouter,signMultiResult} from '../lib/growth/multi-results.js'
import express from 'express'
const at='2026-12-04T07:00:00.000Z',now=()=>at,ca='11111111-1111-4111-8111-111111111111',us='22222222-2222-4222-8222-222222222222',workspace='33333333-3333-4333-8333-333333333333'
const enrollments=[{id:ca,country:'CA',environment:'sandbox',tenantId:'tenant-ca',label:'Synthetic Canada',readers:['reader-ca']},{id:us,country:'US',environment:'sandbox',tenantId:'tenant-us',label:'Synthetic US',readers:['reader-us']}]
const keys={CA:'a'.repeat(64),US:'b'.repeat(64)},actor=country=>({principal:'reader-'+country.toLowerCase(),tenantId:'tenant-'+country.toLowerCase()})
function event(country,type='signup_registered',extra={}){const enrollmentId=country==='CA'?ca:us,environment='sandbox',e={schema:3,eventId:'',country,environment,enrollmentId,workspaceId:workspace,type,occurredAt:at,checkoutId:type==='signup_registered'?null:'cs_test_multifixture123',...extra};e.eventId='fd3-'+createHash('sha256').update(JSON.stringify([e.country,e.environment,e.enrollmentId,e.workspaceId,e.type])).digest('hex');return e}
async function fixture(){const path=join(await mkdtemp(join(tmpdir(),'multi-results-')),'state.json'),store=await createGrowthStore(path),results=await createMultiResults({store,enrollments,now});return {path,store,results}}
test('two enrolled countries keep independent first-payment funnels despite shared workspace IDs, ordering and retries',async()=>{
 const {store,results}=await fixture();await results.accept(event('CA'));await results.accept(event('US','first_payment_verified'));await results.accept(event('US'));
 await Promise.all(Array.from({length:5},()=>results.accept(event('CA','first_payment_verified'))));
 for(const country of ['CA','US']){const view=await results.view(actor(country));assert.equal(view.businesses.length,1);assert.equal(view.businesses[0].label,country==='CA'?'Synthetic Canada':'Synthetic US');assert.equal(view.businesses[0].signups,1);assert.equal(view.businesses[0].firstPayments,1);assert.equal(view.businesses[0].registeredAt,at);assert.equal(view.humanApprovalRequired,true);assert.equal(view.publishingEnabled,false);assert.equal(view.synthetic,true);assert.ok(!JSON.stringify(view).includes(workspace));assert.ok(!JSON.stringify(view).includes('cs_test_'))}
 await assert.rejects(results.view({principal:'reader-ca',tenantId:'tenant-us'}));await assert.rejects(results.view({}));await assert.rejects(results.view({principal:'unknown',tenantId:'tenant-ca'}));
 assert.equal((await store.read()).multiFrontDeskResults.receipts.length,4);
 const before=await store.read();await assert.rejects(results.accept(event('CA','signup_registered',{occurredAt:'2026-12-04T06:59:59.000Z'})),/conflict/);await assert.rejects(results.accept(event('CA','signup_registered',{workspaceId:'44444444-4444-4444-8444-444444444444'})),/binding/);await assert.rejects(results.accept(event('US','signup_registered',{enrollmentId:ca})));assert.deepEqual(await store.read(),before);
})
test('restart, encrypted recovery and trusted enrollment changes cannot remap old results',async()=>{
 const {path,store,results}=await fixture();await results.accept(event('CA'));const pair=generateKeyPairSync('rsa',{modulusLength:3072}),bytes=sealGrowthBackup(await store.read(),{publicKey:pair.publicKey.export({type:'spki',format:'pem'}).toString(),scope:'staging'}),copy=join(await mkdtemp(join(tmpdir(),'multi-recovery-')),'state.json');await writeFile(copy,JSON.stringify(openGrowthBackup(bytes,{privateKey:pair.privateKey,scope:'staging'})));
 const restored=await createMultiResults({store:await createGrowthStore(copy),enrollments,now});assert.equal((await restored.accept(event('CA'))).duplicate,true);assert.deepEqual(await restored.view(actor('CA')),await results.view(actor('CA')));
 await assert.rejects(createMultiResults({store:await createGrowthStore(path),enrollments:enrollments.map(e=>e.id===ca?{...e,tenantId:'tenant-us'}:e),now}),/mapping/);
 const broken=JSON.parse(await readFile(path,'utf8'));broken.multiFrontDeskResults.receipts[0].event.workspaceId=us;await writeFile(path,JSON.stringify(broken));await assert.rejects(createGrowthStore(path),/multi-workspace/);
})
test('HTTP uses separate country keys and authenticated read identity; payload/query cannot choose another tenant',async t=>{
 const {store,results}=await fixture(),app=express();app.use(createMultiResultsRouter({results,keys,enabled:true,now,authenticate:async req=>req.get('authorization')==='Bearer ca-reader-token'?actor('CA'):req.get('authorization')==='Bearer us-reader-token'?actor('US'):null}));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());const origin='http://127.0.0.1:'+server.address().port;
 const send=async(e,keyCountry=e.country)=>{const body=JSON.stringify(e),timestamp=String(Date.parse(at)/1000);return fetch(origin+'/integrations/frontdesk/workspaces',{method:'POST',headers:{'content-type':'application/json','x-ebenova-source':e.country,'x-ebenova-timestamp':timestamp,'x-ebenova-signature':signMultiResult({body,country:e.country,timestamp,secret:keys[keyCountry]})},body})};
 assert.equal((await send(event('CA'),'US')).status,401);assert.equal((await send(event('CA'))).status,200);assert.equal((await send(event('US'))).status,200);assert.equal((await send(event('US','first_payment_verified',{enrollmentId:ca}))).status,400);
 for(const token of ['ca','us']){const response=await fetch(origin+'/api/growth/workspace-results',{headers:{authorization:'Bearer '+token+'-reader-token'}}),v=await response.json();assert.equal(v.businesses.length,1);assert.equal(v.businesses[0].country,token.toUpperCase());}
 assert.equal((await fetch(origin+'/api/growth/workspace-results')).status,401);assert.equal((await fetch(origin+'/api/growth/workspace-results?tenantId=tenant-us',{headers:{authorization:'Bearer ca-reader-token'}})).status,400);
 const before=await store.read();const raw=JSON.stringify(event('CA'));assert.equal((await fetch(origin+'/integrations/frontdesk/workspaces',{method:'POST',headers:{'content-type':'application/json'},body:raw})).status,401);assert.deepEqual(await store.read(),before);
})
test('ingestion can close while scoped reads remain available without retaining signing credentials',async t=>{
 const {results}=await fixture();await results.accept(event('CA'));const app=express();app.use(createMultiResultsRouter({results,enabled:true,ingestionEnabled:false,authenticate:async()=>actor('CA'),now}));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());const base='http://127.0.0.1:'+server.address().port;
 assert.equal((await fetch(base+'/integrations/frontdesk/workspaces',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status,404);const v=await (await fetch(base+'/api/growth/workspace-results')).json();assert.equal(v.businesses[0].signups,1)
})
