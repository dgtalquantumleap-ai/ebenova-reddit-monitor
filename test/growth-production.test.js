import {test} from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import {mkdtemp} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createProductionGrowthGateway} from '../lib/growth/production.js'
import {signFrontDeskResult} from '../lib/growth/frontdesk-results.js'
import {createHash,randomBytes} from 'node:crypto'
import {generateKeyPairSync} from 'node:crypto'
import {openGrowthBackup,signGrowthBackupRequest} from '../lib/growth/backup.js'
const owner='owner@example.test'
const config={GROWTH_DESK_ENABLED:'true',GROWTH_DESK_OWNER:owner,APP_URL:'https://ebenova.org',RAILWAY_VOLUME_MOUNT_PATH:'/data',RAILWAY_REPLICA_COUNT:'1'}

test('production sample is anonymous while saved campaigns stay owner-only, unchanged and distribution-disabled',async t=>{
 const s=await fixture(t),headers={origin:'https://ebenova.org','content-type':'application/json'}
 assert.equal((await s.request('/api/growth/state')).status,401)
 const login=await s.request('/api/growth/login',{method:'POST',headers,body:JSON.stringify({apiKey:'owner-test-key-00000000'})})
 const cookie=login.headers.get('set-cookie').split(';')[0]
 const before=await (await s.request('/api/growth/state',{headers:{cookie}})).json()
 const sample=await s.request('/growth/sample');assert.equal(sample.status,200);assert.match(await sample.text(),/Fictional example/)
 const html=await (await s.request('/growth')).text();assert.match(html,/data-login-mode="insights"/);assert.match(html,/growth-usability.js/);assert.doesNotMatch(html,/growth-weekly/)
 const after=await (await s.request('/api/growth/state',{headers:{cookie}})).json()
 assert.deepEqual(after.packs,before.packs);assert.equal(Object.keys(after.packs).length,7)
 assert.equal(after.distributionEnabled,false);assert.equal(after.scheduling.publishingEnabled,false)
 assert.ok(Object.values(after.packs).every(p=>p.drafts.every(d=>d.status==='draft')))
 assert.equal((await s.request('/api/growth/facebook/publish',{method:'POST',headers:{...headers,cookie,'x-csrf-token':after.csrf},body:'{}'})).status,404)
})
test('production signed signup endpoint is explicit internal-only; owner reads aggregates without raw identifiers',async t=>{
 const workspaceId='86fefa18-cb54-4ca7-85ed-2215267afcc1',secret='c'.repeat(64),env={...config,GROWTH_FRONTDESK_LIVE_ENABLED:'true',GROWTH_FRONTDESK_LIVE_WORKSPACE:workspaceId,GROWTH_FRONTDESK_LIVE_SECRET:secret};
 const s=await fixture(t,{env}),observedAt=new Date().toISOString(),body=JSON.stringify({schema:2,eventId:'fd-'+createHash('sha256').update(JSON.stringify([workspaceId,'signup_observed','live'])).digest('hex'),workspaceId,environment:'live',type:'signup_observed',basis:'existing_workspace',registeredAt:null,observedAt}),timestamp=String(Math.floor(Date.now()/1000));
 const headers={'content-type':'application/json','x-ebenova-timestamp':timestamp,'x-ebenova-signature':signFrontDeskResult({body,timestamp,secret})};
 const first=await s.request('/integrations/frontdesk/results',{method:'POST',headers,body});assert.equal(first.status,200);assert.equal((await first.json()).duplicate,false);assert.equal((await (await s.request('/integrations/frontdesk/results',{method:'POST',headers,body})).json()).duplicate,true);
 assert.equal((await s.request('/api/growth/frontdesk-results/state')).status,401);
 const login=await s.request('/api/growth/login',{method:'POST',headers:{origin:'https://ebenova.org','content-type':'application/json'},body:JSON.stringify({apiKey:'owner-test-key-00000000'})}),cookie=login.headers.get('set-cookie').split(';')[0];
 for(const path of ['/api/growth/state','/api/growth/frontdesk-results/state']){const r=await s.request(path,{headers:{cookie}}),text=await r.text();assert.equal(r.status,200);assert.ok(!text.includes(workspaceId));assert.ok(!text.includes(secret));const state=JSON.parse(text),view=state.frontDeskResults||state;assert.equal(view.funnel.signupsObserved,1);assert.equal(view.funnel.firstPaymentsVerified,0);assert.equal(view.publishingEnabled,false);assert.equal(view.humanApprovalRequired,true)}
 const restored=await fixture(t,{env,dataPath:s.path});assert.equal(restored.gateway.available,true);
 const closed=await fixture(t);assert.equal((await closed.request('/integrations/frontdesk/results',{method:'POST',headers,body})).status,404);
 const wrong=await fixture(t,{env:{...env,GROWTH_FRONTDESK_LIVE_WORKSPACE:'11111111-1111-4111-8111-111111111111'}});assert.equal(wrong.gateway.available,false);assert.equal((await wrong.request('/legacy')).status,200);
})
async function fixture(t,{env=config,authenticate=async req=>req.headers.authorization==='Bearer owner-test-key-00000000'?{ok:true,owner}:{ok:false},dataPath}={}){
 const path=dataPath||join(await mkdtemp(join(tmpdir(),'growth-prod-')),'state.json')
 const gateway=await createProductionGrowthGateway({env,authenticate,dataPath:path,secureCookies:false})
 const app=express();app.get('/legacy',(req,res)=>res.json({legacy:true}));app.use(gateway.handle)
 const http=app.listen(0,'127.0.0.1');await new Promise(resolve=>http.once('listening',resolve));t.after(()=>new Promise(resolve=>http.close(resolve)))
 const base=`http://127.0.0.1:${http.address().port}`
 return {gateway,path,request:(path,options={})=>fetch(base+path,options)}
}
test('production backup is independently signed, encrypted only and defaults off without breaking the desk',async t=>{
 const off=await fixture(t);assert.equal((await off.request('/internal/growth-backup')).status,503)
 const pair=generateKeyPairSync('rsa',{modulusLength:3072}),publicKey=pair.publicKey.export({format:'pem',type:'spki'}).toString(),secret='b'.repeat(64)
 const s=await fixture(t,{env:{...config,GROWTH_BACKUP_ENABLED:'true',GROWTH_BACKUP_SECRET:secret,GROWTH_BACKUP_PUBLIC_KEY:publicKey}})
 assert.equal((await s.request('/internal/growth-backup')).status,401)
 const r=await s.request('/internal/growth-backup',{headers:signGrowthBackupRequest({secret,at:new Date().toISOString(),nonce:'d'.repeat(32)})});assert.equal(r.status,200)
 const state=openGrowthBackup(Buffer.from(await r.arrayBuffer()),{privateKey:pair.privateKey,scope:'production'});assert.equal(Object.keys(state.packs).length,7);assert.ok(Object.values(state.packs).every(p=>p.drafts.every(d=>d.status==='draft')));assert.equal((await s.request('/legacy')).status,200)
})
test('disabled or unavailable growth cannot break existing routes or grant access',async t=>{
 for(const env of [{...config,GROWTH_DESK_ENABLED:'false'},{...config,RAILWAY_VOLUME_MOUNT_PATH:''},{...config,RAILWAY_REPLICA_COUNT:'2'},{...config,APP_URL:'http://unsafe.test'}]){
  const s=await fixture(t,{env});assert.equal((await s.request('/legacy')).status,200);assert.equal(s.gateway.available,false);assert.equal(s.gateway.isOwner(owner),false)
  assert.ok([404,503].includes((await s.request('/growth')).status))
 }
})
test('maintenance backup covers the internal ledger with tracking off and fails closed if it is missing',async t=>{
 const {provisionFunnelStorage}=await import('../lib/growth/funnel-production-store.js');
 const root=await mkdtemp(join(tmpdir(),'growth-maintenance-')),dataPath=join(root,'state.json'),directory=join(root,'funnel-production-internal');
 const pair=generateKeyPairSync('rsa',{modulusLength:3072}),secret='b'.repeat(64),env={...config,GROWTH_BACKUP_ENABLED:'true',GROWTH_BACKUP_SECRET:secret,GROWTH_BACKUP_PUBLIC_KEY:pair.publicKey.export({format:'pem',type:'spki'}).toString(),GROWTH_FUNNEL_PRODUCTION_SCOPE:'internal',GROWTH_FUNNEL_PRODUCTION_BACKUP_ENABLED:'true',GROWTH_FUNNEL_PRODUCTION_INGEST_ENABLED:'false',GROWTH_FUNNEL_PRODUCTION_EMAIL_ENABLED:'false'};
 const s=await fixture(t,{env,dataPath});t.after(()=>s.gateway.close());
 const read=()=>s.request('/internal/growth-backup',{headers:signGrowthBackupRequest({secret,at:new Date().toISOString(),nonce:randomBytes(16).toString('hex')})});
 assert.equal((await read()).status,503);await provisionFunnelStorage(directory);
 const response=await read();assert.equal(response.status,200);const state=openGrowthBackup(Buffer.from(await response.arrayBuffer()),{privateKey:pair.privateKey,scope:'production'});
 assert.equal(state.funnelProduction.version,1);assert.deepEqual(state.funnelProduction.events,[]);
 assert.equal((await s.request('/integrations/funnel/v1',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status,404);
})
test('existing owner key creates a guarded session; other owners cannot access imported draft packs',async t=>{
 const s=await fixture(t),headers={origin:'https://ebenova.org','content-type':'application/json'}
 assert.equal(s.gateway.isOwner(owner),true);assert.equal(s.gateway.isOwner('other@example.test'),false)
 const html=await (await s.request('/growth')).text();assert.ok(html.includes('data-login-mode="insights"'));assert.ok(!html.includes('Staging access password'));assert.ok(html.includes('class="brand" href="/dashboard"'))
 assert.equal((await s.request('/api/growth/state')).status,401)
 const post=(body,extra={})=>s.request('/api/growth/login',{method:'POST',headers:{...headers,...extra},body:JSON.stringify(body)})
 assert.equal((await post({apiKey:'owner-test-key-00000000'},{origin:'https://evil.test'})).status,403)
 assert.equal((await post({password:'owner-test-key-00000000'})).status,401)
 assert.equal((await post({apiKey:'wrong-test-key-00000000'})).status,401)
 const login=await post({apiKey:'owner-test-key-00000000'});assert.equal(login.status,200)
 const cookie=login.headers.get('set-cookie').split(';')[0],{csrf}=await login.json()
 const state=await (await s.request('/api/growth/state',{headers:{cookie}})).json()
 assert.equal(Object.keys(state.packs).length,7);assert.ok(Object.values(state.packs).every(p=>p.drafts.every(d=>d.status==='draft')))
 assert.equal(state.aiEnabled,false);assert.equal(state.imageEnabled,false);assert.equal(state.distributionEnabled,false);assert.equal(state.scheduling.publishingEnabled,false)
 const mutation=(path)=>s.request('/api/growth/'+path,{method:'POST',headers:{...headers,cookie,'x-csrf-token':csrf},body:'{}'})
 assert.equal((await mutation('generate')).status,503);assert.equal((await mutation('images/generate')).status,503);assert.equal((await mutation('facebook/connection/check')).status,503)
 assert.equal((await mutation('facebook/publish')).status,404)
 const restored=await fixture(t,{dataPath:s.path});assert.equal(restored.gateway.available,true)
})
test('a valid Insights key for another owner is rejected and provider errors remain private',async t=>{
 for(const authenticate of [async()=>({ok:true,owner:'other@example.test'}),async()=>{throw Error('private provider error')}]){
  const s=await fixture(t,{authenticate}),r=await s.request('/api/growth/login',{method:'POST',headers:{origin:'https://ebenova.org','content-type':'application/json'},body:JSON.stringify({apiKey:'other-test-key-00000000'})})
  assert.equal(r.status,401);assert.ok(!(await r.text()).includes('private'))
 }
})
