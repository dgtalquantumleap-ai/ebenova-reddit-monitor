import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import express from 'express'
import {createAttentionStaging} from '../lib/growth/attention-staging.js'
import {createGrowthApp} from '../lib/growth/server.js'
import {createGrowthStore} from '../lib/growth/store.js'
import {createGrowthWorkflow} from '../lib/growth/workflow.js'
import {createSchedulingWorkflow} from '../lib/growth/scheduling.js'
const env={GROWTH_STAGE_MODE:'staging',GROWTH_FUNNEL_ATTENTION_ENABLED:'true',GROWTH_FUNNEL_EMAIL_ENABLED:'false'},actor={workspace:'ebenova-frontdesk',principal:'internal-operator'}
test('synthetic rehearsal cannot start outside staging or with email on and never writes existing state',async()=>{
 assert.equal(createAttentionStaging({}),undefined)
 for(const e of [{...env,GROWTH_STAGE_MODE:'production'},{...env,GROWTH_FUNNEL_EMAIL_ENABLED:'true'},{...env,GROWTH_BUSINESS_REAL_SIGNIN_ENABLED:'true'},{...env,RAILWAY_PROJECT_ID:'production-project'}])assert.throws(()=>createAttentionStaging(e))
 const f=createAttentionStaging(env),view=await f.readOwnerState(actor);assert.equal(view.synthetic,true);assert.equal(view.attention.total,3);assert.equal(view.emailDispatchEnabled,false);assert.equal(view.attention.inProgress,1)
 await f.rehearse(actor,{scenario:'resolved'});assert.equal((await f.readOwnerState(actor)).attention.total,0)
 await f.rehearse(actor,{scenario:'recovery'});assert.equal((await f.readOwnerState(actor)).attention.status,'recovery_limited')
 await f.rehearse(actor,{scenario:'unavailable'});assert.equal((await f.readOwnerState(actor)).attention.status,'unavailable')
 await assert.rejects(f.rehearse(actor,{scenario:'review',email:'private@example.test'}));await assert.rejects(f.readOwnerState({...actor,workspace:'other'}))
})
test('hosted staging bindings use existing owner session and CSRF without changing stored drafts',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'hosted-attention-')),path=join(dir,'state.json'),store=await createGrowthStore(path),before=await readFile(path,'utf8'),origin='https://staging.example.test'
 const app=createGrowthApp({productionFunnel:createAttentionStaging(env),workflow:createGrowthWorkflow({store}),scheduler:createSchedulingWorkflow({store}),password:'synthetic-test-password-00000000000000',origin,secureCookies:false})
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());const base='http://127.0.0.1:'+server.address().port,request=(p,o)=>fetch(base+p,o),post=(path,body,headers={})=>request('/api/growth/'+path,{method:'POST',headers:{origin,'content-type':'application/json',...headers},body:JSON.stringify(body)})
 assert.equal((await request('/api/growth/funnel-production/state')).status,401);assert.equal((await post('funnel-attention/rehearse',{scenario:'review'})).status,401)
 const login=await post('login',{password:'synthetic-test-password-00000000000000'}),cookie=login.headers.get('set-cookie').split(';')[0],{csrf}=await login.json()
 assert.equal((await post('funnel-attention/rehearse',{scenario:'resolved'},{cookie})).status,403)
 assert.equal((await post('funnel-attention/rehearse',{scenario:'resolved'},{cookie,'x-csrf-token':csrf})).status,200)
 const r=await request('/api/growth/funnel-production/state',{headers:{cookie}});assert.equal(r.headers.get('cache-control'),'no-store');assert.equal((await r.json()).attention.total,0)
 const page=await(await request('/growth')).text();assert.ok(page.includes('/funnel-production.js'));assert.equal((await request('/funnel-production.js')).status,200)
 assert.equal(await readFile(path,'utf8'),before)
})
