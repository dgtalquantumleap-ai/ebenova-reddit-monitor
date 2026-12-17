import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {createGrowthStore} from '../lib/growth/store.js'
import {createObservedFunnel,observedReceiver,signObserved} from '../lib/growth/observed-funnel.js'
import express from 'express'
import {createGrowthApp} from '../lib/growth/server.js'
const actor={workspace:'ebenova-frontdesk',principal:'internal-operator'},at='2026-12-17T03:00:00.000Z',now=()=>at,key='a'.repeat(64)
const event=(type='visit',journeyId=randomUUID())=>({schema:1,eventId:randomUUID(),journeyId,market:'CA',type,occurredAt:at,reference:'b'.repeat(64)})
async function setup(send){const path=join(await mkdtemp(join(tmpdir(),'observed-funnel-')),'state.json'),store=await createGrowthStore(path);return {store,path,funnel:await createObservedFunnel({store,now,send})}}
test('real staging observations stay separate from fixtures and atomically reserve one signup alert across concurrent retries',async()=>{
 let sent=0;const {funnel,path}=await setup(async()=>{sent++;return {id:randomUUID()}}),visit=event(),signup=event('signup_created',visit.journeyId)
 await funnel.accept('website',visit);await Promise.all(Array.from({length:8},()=>funnel.accept('signup',signup)))
 const result=await funnel.list(actor);assert.equal(result.staging.CA.visits,1);assert.equal(result.staging.CA.accounts,1);assert.equal(sent,1);assert.equal(result.alerts[0].status,'accepted');assert.equal(result.live.connected,false)
 const recovered=await createObservedFunnel({store:await createGrowthStore(path),now,send:async()=>{throw Error('Must not resend')}});await recovered.accept('signup',signup);assert.deepEqual(await recovered.list(actor),result)
 await assert.rejects(funnel.accept('website',event('signup_created')));await assert.rejects(funnel.accept('signup',{...signup,email:'private@example.com'}));await assert.rejects(funnel.list({...actor,workspace:'another'}))
})
test('uncertain email is held without automatic resend; four provider attempts survive restart',async()=>{
 let sends=0;const {funnel,path}=await setup(async()=>{sends++;throw Error('Uncertain provider outcome')})
 const e=event('signup_created');await funnel.accept('signup',e);await funnel.accept('signup',e)
 for(let i=0;i<6;i++)await funnel.accept('signup',event('signup_created'))
 assert.equal(sends,4);const r=await funnel.list(actor);assert.equal(r.alerts.filter(a=>a.status==='uncertain').length,4);assert.equal(r.alerts.filter(a=>a.status==='budget_hold').length,3)
 const restarted=await createObservedFunnel({store:await createGrowthStore(path),now,send:async()=>{sends++;return {id:randomUUID()}}});await restarted.accept('signup',event('signup_created'));assert.equal(sends,4)
})
test('receiver checks raw signatures, source-specific credentials and scope without allowing website claims to create signups',async t=>{
 const {funnel}=await setup(),app=express();app.use(observedReceiver({funnel,keys:{website:key,signup:'c'.repeat(64)},now}));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());const base=`http://127.0.0.1:${server.address().port}`
 const send=(source,e,secret=key)=>{const body=JSON.stringify(e),timestamp=String(Date.parse(at)/1000);return fetch(base+'/integrations/funnel/observed',{method:'POST',headers:{'content-type':'application/json','x-funnel-source':source,'x-funnel-time':timestamp,'x-funnel-signature':signObserved({body,timestamp,source,secret})},body})}
 assert.equal((await send('website',event())).status,200);assert.equal((await send('website',event('signup_created'))).status,400);assert.equal((await send('signup',event('signup_created'))).status,401);assert.equal((await send('signup',event('signup_created'),'c'.repeat(64))).status,200)
 assert.equal((await funnel.list(actor)).staging.CA.accounts,1)
})
test('owner-confirmed unsubscribe stops staging alerts without stopping event intake',async()=>{
 let sent=0;const {store}=await setup(),token='d'.repeat(64),f=await createObservedFunnel({store,now,unsubscribeToken:token,send:async()=>{sent++;return {id:randomUUID()}}})
 await f.pause(actor,{token});await f.accept('signup',event('signup_created'));assert.equal(sent,0);const r=await f.list(actor);assert.equal(r.staging.CA.accounts,1);assert.equal(r.alertsPaused,true)
 await assert.rejects(f.pause({...actor,workspace:'other'},{token}));await assert.rejects(f.pause(actor,{token:'e'.repeat(64)}))
})
test('unknown source header cannot resolve object prototypes or escape authentication handling',async t=>{
 const {funnel}=await setup(),app=express();app.use(observedReceiver({funnel,keys:{website:key,signup:'c'.repeat(64)},now}));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());
 const r=await fetch(`http://127.0.0.1:${server.address().port}/integrations/funnel/observed`,{method:'POST',signal:AbortSignal.timeout(700),headers:{'content-type':'application/json','x-funnel-source':'constructor','x-funnel-time':String(Date.parse(at)/1000),'x-funnel-signature':'a'.repeat(64)},body:JSON.stringify(event())});assert.equal(r.status,401)
})

test('assembled Growth app verifies raw events before the business sign-in JSON parser',async t=>{
 const {funnel}=await setup(),businessApp=express();businessApp.use(express.json());
 const app=createGrowthApp({business:{app:businessApp},observedHandler:observedReceiver({funnel,keys:{website:key,signup:'c'.repeat(64)},now}),password:'fictional-staging-password-for-test-only',origin:'http://localhost',secureCookies:false});
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());const e=event(),body=JSON.stringify(e),timestamp=String(Date.parse(at)/1000);
 const r=await fetch(`http://127.0.0.1:${server.address().port}/integrations/funnel/observed`,{method:'POST',headers:{'content-type':'application/json','x-funnel-source':'website','x-funnel-time':timestamp,'x-funnel-signature':signObserved({body,timestamp,source:'website',secret:key})},body});assert.equal(r.status,200);assert.equal((await funnel.list(actor)).staging.CA.visits,1);
})

