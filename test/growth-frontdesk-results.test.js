import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createGrowthStore} from '../lib/growth/store.js'
import {createFrontDeskResults,createFrontDeskResultHandler,checkoutResult,signFrontDeskResult} from '../lib/growth/frontdesk-results.js'
import express from 'express'
import {createGrowthApp} from '../lib/growth/server.js'
import {createGrowthWorkflow} from '../lib/growth/workflow.js'
import {generateKeyPairSync} from 'node:crypto'
import {sealGrowthBackup,openGrowthBackup} from '../lib/growth/backup.js'
const workspaceId='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222'
const at='2026-12-04T02:00:00.000Z',now=()=>at,secret='a'.repeat(64),actor={workspace:'ebenova-frontdesk',principal:'internal-operator'}
const verified={id:'cs_test_example123',workspace:workspaceId,status:'active'}
async function setup(){const path=join(await mkdtemp(join(tmpdir(),'fd-results-')),'state.json'),store=await createGrowthStore(path);return {path,store,results:await createFrontDeskResults({store,workspaceId,now})}}
const event=()=>checkoutResult({stripe:{paidCheckout:async()=>verified},workspaceId,checkoutId:verified.id,now})
async function http(t,{enabled=true,key=secret}={}){const s=await setup(),app=express();app.use(createFrontDeskResultHandler({results:s.results,enabled,secret:key,now}));app.use((err,req,res,next)=>res.status(400).json({error:'Invalid request'}));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());return {...s,url:`http://127.0.0.1:${server.address().port}/integrations/frontdesk/results`}}
function request(body,overrides={}){const timestamp=String(Date.parse(at)/1000);return {method:'POST',headers:{'Content-Type':'application/json','x-ebenova-timestamp':timestamp,'x-ebenova-signature':signFrontDeskResult({body,timestamp,secret}),...overrides},body}}

test('adapter independently checks paidCheckout; unpaid, wrong workspace, live and unconfirmed results cannot be proposed as paid',async()=>{
 let calls=0;const value=await checkoutResult({stripe:{paidCheckout:async id=>{calls++;assert.equal(id,verified.id);return {...verified,email:'not-exported@example.com',amount:999}}},workspaceId,checkoutId:verified.id,now})
 assert.equal(calls,1);assert.equal(value.environment,'sandbox');assert.equal(value.type,'checkout_paid');assert.ok(!JSON.stringify(value).includes('email'));assert.equal(value.amountMinor,undefined)
 for(const result of [null,{...verified,workspace:other},{...verified,id:'cs_test_other'},{...verified,status:'incomplete'}])assert.equal(await checkoutResult({stripe:{paidCheckout:async()=>result},workspaceId,checkoutId:verified.id,now}),null)
 await assert.rejects(checkoutResult({stripe:{paidCheckout:async()=>{throw Error('must not run')}},workspaceId,checkoutId:'cs_live_example',now}),/sandbox/)
})
test('signed HTTP delivery is durable and concurrent retries count once; sandbox results never become live revenue',async t=>{
 const {url,results,path}=await http(t),body=JSON.stringify(await event())
 const responses=await Promise.all(Array.from({length:8},()=>fetch(url,request(body))))
 assert.ok(responses.every(r=>r.status===200));const summary=await results.list(actor)
 assert.equal(summary.sandbox.checkoutsPaid,1);assert.equal(summary.live.connection,'not_connected');assert.equal(summary.live.payments,null);assert.equal(summary.attribution,'unattributed');assert.equal(summary.revenue,null)
 assert.deepEqual(await (await createFrontDeskResults({store:await createGrowthStore(path),workspaceId,now})).list(actor),summary)
 await assert.rejects(results.list({...actor,workspace:'other'}),/Unauthorized/)
})
test('wrong signatures, changed bytes, stale timestamps, oversized input, extra fields, wrong scope and live payloads reject without writes',async t=>{
 const {url,store}=await http(t),good=await event(),body=JSON.stringify(good),before=await store.read()
 const badRequests=[request(body,{'x-ebenova-signature':'0'.repeat(64)}),request(body+' ',{}),request(body,{'x-ebenova-timestamp':'1'}),request('x'.repeat(5000))]
 // Sign original bytes, then tamper with the body.
 badRequests[1].headers['x-ebenova-signature']=request(body).headers['x-ebenova-signature']
 for(const delta of [{workspaceId:other},{environment:'live'},{verified:true},{email:'x@example.com'},{eventId:'fd-'+'0'.repeat(64)},{observedAt:'2027-01-01T00:00:00.000Z'}])badRequests.push(request(JSON.stringify({...good,...delta})))
 for(const req of badRequests)assert.ok((await fetch(url,req)).status>=400)
 assert.ok((await fetch(url+'?workspace=other',request(body))).status>=400)
 assert.deepEqual(await store.read(),before)
})
test('receiver is off by default and fails closed for weak credentials',async t=>{
 const {url,store}=await http(t,{enabled:false,key:undefined}),before=await store.read();assert.equal((await fetch(url,request(JSON.stringify(await event())))).status,404);assert.deepEqual(await store.read(),before)
 assert.throws(()=>createFrontDeskResultHandler({enabled:true,secret:'weak',results:{},now}),/credential/)
})
test('ledger or audit tampering and deletion fail on restart',async()=>{
 const {path,results}=await setup();await results.accept(await event());const good=JSON.parse(await readFile(path,'utf8'))
 for(const alter of [s=>delete s.frontDeskResults,s=>{Object.values(s.frontDeskResults.events)[0].event.environment='live'},s=>{s.audit.pop()},s=>{s.audit.at(-1).extra='unexpected'},s=>{Object.values(s.frontDeskResults.events)[0].event.checkoutId='cs_test_changed'}]){const bad=structuredClone(good);alter(bad);await writeFile(path,JSON.stringify(bad));await assert.rejects(createGrowthStore(path),/Front Desk results/)}
})
test('general state and protected result API expose aggregates only; raw receiver runs before JSON middleware',async t=>{
 const {store,results}=await setup(),origin='http://localhost:3034',password='local-test-password-000000000000000'
 const handler=createFrontDeskResultHandler({results,enabled:true,secret,now})
 const app=createGrowthApp({workflow:createGrowthWorkflow({store}),frontDeskResults:results,frontDeskResultHandler:handler,password,origin,secureCookies:false})
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());const base=`http://127.0.0.1:${server.address().port}`
 assert.equal((await fetch(base+'/api/growth/frontdesk-results/state')).status,401)
 const body=JSON.stringify(await event());assert.equal((await fetch(base+'/integrations/frontdesk/results',request(body))).status,200)
 const login=await fetch(base+'/api/growth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({password})}),cookie=login.headers.get('set-cookie').split(';')[0]
 for(const path of ['/api/growth/state','/api/growth/frontdesk-results/state']){const response=await fetch(base+path,{headers:{cookie}});assert.equal(response.status,200);const output=await response.text();assert.ok(!output.includes(verified.id));assert.ok(!output.includes(workspaceId));const state=JSON.parse(output);assert.equal((state.frontDeskResults||state).sandbox.checkoutsPaid,1)}
})
test('encrypted recovery restores the independent result ledger and retries preserve all existing growth data',async()=>{
 const {store,results}=await setup(),before=await store.read(),input=await event();await results.accept(input)
 const pair=generateKeyPairSync('rsa',{modulusLength:3072}),sealed=sealGrowthBackup(await store.read(),{publicKey:pair.publicKey.export({type:'spki',format:'pem'}).toString(),scope:'staging'})
 const restored=openGrowthBackup(sealed,{privateKey:pair.privateKey,scope:'staging'}),path=join(await mkdtemp(join(tmpdir(),'fd-recovery-')),'recovered.json');await writeFile(path,JSON.stringify(restored))
 const recoveredStore=await createGrowthStore(path),recovered=await createFrontDeskResults({store:recoveredStore,workspaceId,now})
 assert.equal((await recovered.accept(input)).duplicate,true)
 assert.equal((await recovered.list(actor)).sandbox.checkoutsPaid,1)
 assert.deepEqual(await recoveredStore.read(),restored)
 for(const key of Object.keys(before).filter(k=>k!=='audit'))assert.deepEqual(restored[key],before[key])
 await assert.rejects(async()=>createFrontDeskResults({store:recoveredStore,workspaceId:other,now}),/workspace mismatch/)
})
test('a repeated identity with changed observation content is a conflict without state mutation',async()=>{
 const {store,results}=await setup(),input=await event();await results.accept(input);const before=await store.read()
 await assert.rejects(results.accept({...input,observedAt:'2001-01-01T00:00:00.000Z'}),/conflict/)
 assert.deepEqual(await store.read(),before)
})
