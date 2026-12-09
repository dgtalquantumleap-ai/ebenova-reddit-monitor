import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createSuppressionStore} from '../lib/growth/email-suppression-store.js'
import {createEmailSuppression} from '../lib/growth/email-suppression.js'
import {createGrowthStore} from '../lib/growth/store.js'
import {createGrowthWorkflow} from '../lib/growth/workflow.js'
import {createGrowthApp} from '../lib/growth/server.js'

const origin='http://localhost:3034',password='synthetic-staging-only-password-000000'
async function setup(t,{connected=true}={}){
 const dir=await mkdtemp(join(tmpdir(),'suppression-http-'))
 const growthPath=join(dir,'growth.json'),growth=await createGrowthStore(growthPath)
 const before=await readFile(growthPath,'utf8')
 const flow=createEmailSuppression({store:await createSuppressionStore(join(dir,'suppression.json')),secret:password,outreachPaused:true})
 const app=createGrowthApp({workflow:createGrowthWorkflow({store:growth}),emailSuppression:connected?flow:undefined,password,origin,secureCookies:false})
 const http=app.listen(0,'127.0.0.1');await new Promise(resolve=>http.once('listening',resolve))
 t.after(()=>new Promise(resolve=>http.close(resolve)))
 const url='http://127.0.0.1:'+http.address().port
 const request=(path,options={})=>fetch(url+path,options)
 const login=await request('/api/growth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({password})})
 const cookie=login.headers.get('set-cookie').split(';')[0],{csrf}=await login.json()
 const post=(path,body,headers={})=>request('/api/growth/email-suppression/'+path,{method:'POST',headers:{origin,cookie,'x-csrf-token':csrf,'content-type':'application/json',...headers},body:JSON.stringify(body)})
 return {request,post,cookie,before,growthPath}
}

test('suppression HTTP requires existing staff session, CSRF and same origin; no live send routes',async t=>{
 const s=await setup(t),path='/api/growth/email-suppression/state'
 assert.equal((await s.request(path)).status,401)
 const state=await (await s.request(path,{headers:{cookie:s.cookie}})).json()
 assert.equal(state.safety.sendingEnabled,false);assert.equal(state.safety.outreachPaused,true)
 assert.equal((await s.post('record',{}, {'x-csrf-token':''})).status,403)
 assert.equal((await s.post('record',{}, {origin:'https://evil.test'})).status,403)
 for(const route of ['send','publish','resend-webhook','hostinger-webhook'])assert.equal((await s.post(route,{})).status,404)
 assert.equal((await s.post('record',{recipient:'client@real.example.com',reason:'opt_out',evidenceRef:'manual-fixture-001'})).status,400)
 assert.equal(await readFile(s.growthPath,'utf8'),s.before)
})

test('protected rehearsal saves synthetic opt-out and rechecks at dispatch without touching drafts',async t=>{
 const s=await setup(t)
 const prepared=await s.post('prepare',{recipient:'owner@example.test',purpose:'marketing',approved:true,approvalRef:'approval-fixture-001',contactBasisRef:'basis-fixture-001',approvalExpiresAt:new Date(Date.now()+3600000).toISOString()})
 assert.equal(prepared.status,200);const job=await prepared.json()
 assert.equal((await s.post('record',{recipient:job.recipient,reason:'opt_out',evidenceRef:'manual-fixture-001'})).status,200)
 const dispatch=await s.post('simulateDispatch',{id:job.id,version:1});assert.equal(dispatch.status,200)
 const result=await dispatch.json();assert.equal(result.status,'blocked');assert.equal(result.actualEmailsSent,0)
 const rejected=await s.post('ingest',{body:'{}',timestamp:String(Math.floor(Date.now()/1000)),signature:'0'.repeat(64)})
 assert.equal(rejected.status,400)
 assert.equal(await readFile(s.growthPath,'utf8'),s.before)
})

test('unconfigured apps do not expose a connected suppression ledger',async t=>{
 const s=await setup(t,{connected:false})
 assert.equal((await s.request('/api/growth/email-suppression/state',{headers:{cookie:s.cookie}})).status,503)
})
