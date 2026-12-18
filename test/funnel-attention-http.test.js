import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import express from 'express'
import {createProductionGrowthGateway} from '../lib/growth/production.js'
import {provisionFunnelStorage,openFunnelStorage,restoreFunnelSnapshot} from '../lib/growth/funnel-production-store.js'
import {signProductionFunnel} from '../lib/growth/funnel-production.js'

test('actual signed input reaches owner-only attention, preserves packs, resolves completion and sends no email',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'attention-http-')),funnelDirectory=join(dir,'ledger');await provisionFunnelStorage(funnelDirectory)
 const env={GROWTH_DESK_ENABLED:'true',GROWTH_DESK_OWNER:'owner@example.test',APP_URL:'https://ebenova.org',RAILWAY_VOLUME_MOUNT_PATH:'/data',GROWTH_FUNNEL_PRODUCTION_SCOPE:'all',GROWTH_FUNNEL_PRODUCTION_INGEST_ENABLED:'true',GROWTH_FUNNEL_ATTENTION_ENABLED:'true',GROWTH_FUNNEL_ATTENTION_VERIFY_AFTER:new Date(Date.now()-41*60000).toISOString(),GROWTH_FUNNEL_PRODUCTION_EMAIL_ENABLED:'false',GROWTH_FUNNEL_PRODUCTION_WEBSITE_SECRET:'a'.repeat(64),GROWTH_FUNNEL_PRODUCTION_CANADA_SECRET:'b'.repeat(64),GROWTH_FUNNEL_PRODUCTION_US_SECRET:'c'.repeat(64)}
 const gateway=await createProductionGrowthGateway({env,dataPath:join(dir,'state.json'),funnelDirectory,secureCookies:false,authenticate:async r=>r.headers.authorization==='Bearer synthetic-owner-key-0001'?{ok:true,owner:env.GROWTH_DESK_OWNER}:{ok:false}});assert.equal(gateway.available,true);t.after(()=>gateway.close())
 const app=express();app.use(gateway.handle);const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());const base='http://127.0.0.1:'+server.address().port,req=(p,o)=>fetch(base+p,o)
 assert.equal((await req('/api/growth/funnel-production/state')).status,401)
 assert.equal((await req('/api/growth/funnel-production/state?workspace=other')).status,400)
 const login=await req('/api/growth/login',{method:'POST',headers:{origin:env.APP_URL,'content-type':'application/json'},body:JSON.stringify({apiKey:'synthetic-owner-key-0001'})});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0]
 const read=async()=>{const r=await req('/api/growth/state',{headers:{cookie}});assert.equal(r.headers.get('cache-control'),'no-store');return r.json()},before=await read(),journeyId=randomUUID(),eventId=randomUUID(),reference='e'.repeat(64)
 const occurredAt=new Date(Date.now()-40*60000).toISOString(),usEventId=randomUUID()
 const send=async(type,source='canada')=>{const body=JSON.stringify({schema:1,environment:'production',eventId:type==='validation_failed'?(source==='us'?usEventId:eventId):randomUUID(),journeyId,market:'CA',businessCountry:type==='signup_created'?(source==='us'?'US':'CA'):null,type,occurredAt,reference}),timestamp=String(Math.floor(Date.now()/1000));return req('/integrations/funnel/v1',{method:'POST',headers:{'content-type':'application/json','x-funnel-source':source,'x-funnel-time':timestamp,'x-funnel-signature':signProductionFunnel({source,secret:(source==='us'?'c':'b').repeat(64),body,timestamp})},body})}
 assert.equal((await send('validation_failed')).status,200);const view=await read();assert.equal(view.productionFunnel.attention.total,1);assert.equal(view.productionFunnel.emailDispatchEnabled,false);assert.equal(view.productionFunnel.email.attempts,0);assert.deepEqual(view.packs,before.packs)
 const serialized=JSON.stringify(view.productionFunnel);for(const value of [journeyId,eventId,reference])assert.ok(!serialized.includes(value))
 assert.equal((await(await send('validation_failed')).json()).duplicate,true);assert.equal((await read()).productionFunnel.attention.total,1)
 assert.equal((await send('validation_failed','us')).status,200);assert.equal((await read()).productionFunnel.attention.total,2)
 assert.equal((await send('signup_created')).status,200);const partial=await read();assert.equal(partial.productionFunnel.attention.total,1);assert.equal(partial.productionFunnel.attention.items[0].source,'us');assert.equal(partial.productionFunnel.attentionVerification.status,'verified');assert.equal(partial.productionFunnel.attentionVerification.source,'canada')
 assert.equal((await send('signup_created','us')).status,200);const after=await read();assert.equal(after.productionFunnel.attention.total,0);assert.equal(after.productionFunnel.email.attempts,0);assert.equal(after.productionFunnel.humanApprovalRequired,true);assert.equal(after.productionFunnel.publishingEnabled,false);assert.equal(after.productionFunnel.outreachPaused,true);assert.deepEqual(after.packs,before.packs)
})

test('sanitized isolated recovery and retention do not fabricate empty healthy histories',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'attention-restore-'));await provisionFunnelStorage(dir);const store=await openFunnelStorage(dir);t.after(()=>store.close());const now=Date.now(),e={schema:1,environment:'production',eventId:randomUUID(),journeyId:randomUUID(),market:'US',businessCountry:null,type:'validation_failed',occurredAt:new Date(now-60000).toISOString(),reference:'f'.repeat(64)}
 store.accept('us',e,now);assert.equal(store.attention(now).total,1);assert.equal(store.verifyAttention(new Date(now-120000).toISOString(),now).status,'waiting')
 const before=store.snapshot(),target=join(dir,'restore');await restoreFunnelSnapshot({...before,events:[]},{directory:target,at:now});const recovered=await openFunnelStorage(target);t.after(()=>recovered.close());assert.equal(recovered.attention(now).status,'recovery_limited');assert.equal(recovered.attention(now).total,null);assert.equal(recovered.verifyAttention(new Date(now-120000).toISOString(),now).status,'recovery_limited')
 store.expire(now+8*86400000);assert.equal(store.attention(now+8*86400000).total,0);assert.equal(store.snapshot().events.length,0)
})
