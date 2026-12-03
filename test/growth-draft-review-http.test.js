import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createProductionGrowthGateway} from '../lib/growth/production.js'
import express from 'express'
const config={GROWTH_DESK_ENABLED:'true',GROWTH_DRAFT_CHECK_ENABLED:'true',GROWTH_DESK_OWNER:'owner@example.test',APP_URL:'https://ebenova.org',RAILWAY_VOLUME_MOUNT_PATH:'/data',GROQ_API_KEY:'synthetic-groq-not-a-key',DEEPSEEK_API_KEY:'synthetic-deepseek-not-a-key'}
async function fixture(t,override={}){
 let calls=0;const dir=await mkdtemp(join(tmpdir(),'growth-ai-http-')),path=join(dir,'state.json')
 const gateway=await createProductionGrowthGateway({env:{...config,...override},dataPath:path,secureCookies:false,authenticate:async r=>r.headers.authorization==='Bearer owner-fixture-key-0001'?{ok:true,owner:config.GROWTH_DESK_OWNER}:{ok:true,owner:'another@example.test'},generateCopy:async a=>{calls++;return {ok:true,text:JSON.stringify(a.task==='growth_draft_copy'?{body:'Keep your hours and timezone clear. Ebenova Front Desk answers business questions. Try the demo: https://ebenova.net/#demo',evidenceIds:JSON.parse(a.prompt).evidence.map(e=>e.id),reason:'A practical first step for owners.'}:{verdict:'no_material_issues',issues:[]})}}})
 const app=express();app.get('/legacy',(q,r)=>r.json({legacy:true}));app.use(gateway.handle);app.use(express.static(new URL('../public',import.meta.url).pathname.replace(/^\/(\w:)/,'$1')));const http=app.listen(0,'127.0.0.1');await new Promise(r=>http.once('listening',r));t.after(()=>new Promise(r=>http.close(r)))
 const base='http://127.0.0.1:'+http.address().port,origin='https://ebenova.org',headers={origin,'content-type':'application/json'}
 const request=(p,o={})=>fetch(base+p,o),post=(p,b,extra={})=>request('/api/growth/'+p,{method:'POST',headers:{...headers,...extra},body:JSON.stringify(b)})
 const login=await post('login',{apiKey:'owner-fixture-key-0001'}),cookie=login.headers.get('set-cookie').split(';')[0],{csrf}=await login.json()
 return {path,request,post:(p,b,extra={})=>post(p,b,{cookie,'x-csrf-token':csrf,...extra}),state:()=>request('/api/growth/state',{headers:{cookie}}).then(r=>r.json()),calls:()=>calls}
}
test('owner can draft/check a separate copy and explicitly review it; publishing and old generation remain off',async t=>{
 const s=await fixture(t),before=await s.state();assert.equal(before.draftReview.enabled,true);assert.equal(before.aiEnabled,false);assert.equal(before.scheduling.publishingEnabled,false)
 const pack=Object.values(before.packs).find(p=>p.editorial.day===1),input={requestId:'http-request-0001',packId:pack.id,index:1,version:pack.version}
 const r=await s.post('draft-reviews/start',input);assert.equal(r.status,200);const run=await r.json();assert.equal(s.calls(),2);assert.equal(run.humanStatus,'draft');assert.equal(run.check.humanApprovalRequired,true)
 assert.equal((await s.post('draft-reviews/review',{id:run.id,version:1,status:'reviewed',acknowledge:false,notes:'Review attempted.'})).status,400)
 assert.equal((await s.post('draft-reviews/review',{id:run.id,version:1,status:'reviewed',acknowledge:true,notes:'Checked the exact text and sources.'})).status,200)
 const after=await s.state();assert.deepEqual(after.packs,before.packs);assert.equal(after.draftReview.runs[0].humanStatus,'reviewed');assert.equal(after.draftReview.publishingEnabled,false)
 assert.equal((await s.post('generate',{})).status,503);assert.equal((await s.post('facebook/publish',{})).status,404)
 const js=await (await s.request('/growth.js')).text();assert.match(js,/Draft and check a copy/);assert.match(js,/draft-reviews\/start/);assert.match(js,/humanApprovalRequired/)
})
test('new endpoints reject absent session, bad CSRF, foreign origin and query/model overrides before providers',async t=>{
 const s=await fixture(t)
 assert.equal((await s.post('draft-reviews/start',{}, {cookie:''})).status,401)
 assert.equal((await s.post('draft-reviews/start',{}, {'x-csrf-token':''})).status,403)
 assert.equal((await s.post('draft-reviews/start',{}, {origin:'https://evil.test'})).status,403)
 assert.equal((await s.post('draft-reviews/start?model=other',{})).status,400)
 assert.equal((await s.post('draft-reviews/start',{model:'other'})).status,400);assert.equal(s.calls(),0)
 assert.equal((await s.post('login',{apiKey:'other-fixture-key-0001'})).status,401)
})
test('disabled flag, absent provider keys and unpriced models keep new generation off without affecting the desk',async t=>{
 for(const override of [{GROWTH_DRAFT_CHECK_ENABLED:'false'},{GROQ_API_KEY:''},{DEEPSEEK_API_KEY:''},{DEEPSEEK_MODEL:'unpriced'},{GROQ_FAST_MODEL:'other'}]){
  const s=await fixture(t,override),state=await s.state();assert.equal(Object.keys(state.packs).length,7);assert.equal(state.draftReview.enabled,false);assert.equal((await s.post('draft-reviews/start',{})).status,503);assert.equal(s.calls(),0);assert.equal((await s.request('/legacy')).status,200)
 }
})
