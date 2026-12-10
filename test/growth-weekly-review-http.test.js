import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createGrowthStore} from '../lib/growth/store.js'
import {createGrowthWorkflow} from '../lib/growth/workflow.js'
import {createGrowthApp} from '../lib/growth/server.js'
import {createWeeklyReview} from '../lib/growth/weekly-review.js'
const actor={workspace:'ebenova-frontdesk',principal:'internal-operator'},origin='http://localhost:3034',password='synthetic-weekly-access-password-000000'
async function setup(t,enabled=true,intake=false){
 const store=await createGrowthStore(join(await mkdtemp(join(tmpdir(),'weekly-http-')),'state.json')),weeklyReview=createWeeklyReview({store,suppressionCheck:async()=> 'clear'})
 await weeklyReview.curate(actor,{id:'synthetic-salon',business:'Synthetic salon example',market:'Calgary, Canada',sourceUrl:'https://salon.example/about',observedAt:new Date().toISOString(),fit:'Synthetic example of answering hours and callback questions.',contactStatus:'new',draft:'Synthetic invitation proposal for human review only.',synthetic:true})
 let ai=0;const app=createGrowthApp({workflow:createGrowthWorkflow({store,generate:()=>{ai++;throw Error('no provider allowed')}}),password,origin,secureCookies:false,weeklyIntakeEnabled:intake,...(enabled?{weeklyReview}:{})})
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)))
 const url='http://127.0.0.1:'+server.address().port,request=(path,options)=>fetch(url+path,options)
 const auth=await request('/api/growth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({password})}),cookie=auth.headers.get('set-cookie').split(';')[0],{csrf}=await auth.json()
 const post=(body,headers={})=>request('/api/growth/weekly-review/decision',{method:'POST',headers:{origin,cookie,'x-csrf-token':csrf,'content-type':'application/json',...headers},body:JSON.stringify(body)})
 return {request,cookie,post,store,ai:()=>ai}
}
test('weekly review is owner-session protected, default off, no-store and cannot send or publish',async t=>{
 const s=await setup(t),path='/api/growth/weekly-review'
 assert.equal((await s.request(path)).status,401)
 const response=await s.request(path,{headers:{cookie:s.cookie}});assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store')
 const state=await response.json();assert.equal(state.prospects.length,1);assert.equal(state.sendingEnabled,false);assert.equal(state.publishingEnabled,false)
 const original=await (await s.request('/api/growth/state',{headers:{cookie:s.cookie}})).json();assert.equal(original.weeklyReviewEnabled,true)
 for(const action of ['send','publish','clear-suppression'])assert.equal((await s.request(path+'/'+action,{method:'POST',headers:{cookie:s.cookie,origin}})).status,403)
 const disabled=await setup(t,false);assert.equal((await disabled.request(path,{headers:{cookie:disabled.cookie}})).status,404)
 const old=await (await disabled.request('/api/growth/state',{headers:{cookie:disabled.cookie}})).json();assert.equal(old.weeklyReviewEnabled,false)
 assert.equal(s.ai(),0)
})
test('real intake is separately enabled and session/CSRF protected, cannot forge status or duplicate a recipient',async t=>{
 const s=await setup(t,true,true),path='/api/growth/weekly-review/intake',at=new Date().toISOString(),body={business:'Test business only',market:'Calgary, Canada',sourceUrl:'https://salon.example/about',observedAt:at,fit:'Synthetic HTTP fixture for public business intake.',contactEmail:'owner@salon.example',contactEvidence:{url:'https://salon.example/about',observedAt:at,basis:'published_business_contact',role:'business_operations',noUnsolicitedStatementObserved:true},draft:'Synthetic invitation draft for test review only.'}
 const login=await s.request('/api/growth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({password})}),cookie=login.headers.get('set-cookie').split(';')[0],{csrf}=await login.json()
 const post=(value,extra={})=>s.request(path,{method:'POST',headers:{cookie,origin,'x-csrf-token':csrf,'content-type':'application/json',...extra},body:JSON.stringify(value)})
 assert.equal((await post(body,{cookie:''})).status,401);assert.equal((await post(body,{'x-csrf-token':''})).status,403)
 assert.equal((await post({...body,contactStatus:'sent'})).status,400)
 const first=await post(body);assert.equal(first.status,201);const record=await first.json();assert.equal(record.synthetic,false)
 assert.equal((await post(body)).status,201);assert.equal(Object.keys((await s.store.read()).weeklyReview.prospects).length,2);assert.equal(s.ai(),0)
 const closed=await setup(t,true,false);assert.equal((await closed.request(path,{method:'POST',headers:{origin,cookie:closed.cookie,'content-type':'application/json','x-csrf-token':'incorrect'},body:'{}'})).status,403)
 const html=await(await s.request('/growth')).text();assert.match(html,/weekly-intake-form/)
})
test('weekly decisions require origin, CSRF and exact schema; retry commits once and version conflicts stay visible',async t=>{
 const s=await setup(t),command={requestId:'weekly-http-0001',id:'synthetic-salon',version:1,action:'reviewed'}
 assert.equal((await s.post(command,{'x-csrf-token':''})).status,403);assert.equal((await s.post(command,{origin:'https://evil.test'})).status,403)
 assert.equal((await s.post({...command,workspace:'other'})).status,400);assert.equal((await s.post({...command,action:'sent'})).status,400)
 const response=await s.post(command);assert.equal(response.status,200);const result=await response.json();assert.equal(result.version,2)
 assert.deepEqual(await (await s.post(command)).json(),result);assert.equal((await s.post({...command,requestId:'weekly-http-0002'})).status,409)
 const stored=await s.store.read();assert.equal(stored.audit.filter(e=>e.type==='weekly.decided').length,1);assert.equal(s.ai(),0)
})
test('weekly assets and panel are served without embedded contacts or an enabled distribution control',async t=>{
 const s=await setup(t)
 const html=await (await s.request('/growth')).text();assert.match(html,/id="weekly-review"/);assert.match(html,/growth-weekly.js/)
 for(const asset of ['growth-weekly.js','growth-weekly.css'])assert.equal((await s.request('/'+asset)).status,200)
 assert.ok(!html.includes('Synthetic salon example'))
 const source=await readFile(new URL('../public/growth-weekly.js',import.meta.url),'utf8');assert.ok(!source.includes('innerHTML'));assert.ok(!/facebook-simulation\/dispatch|\/send|\/publish/.test(source))
})
