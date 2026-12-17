import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import express from 'express'
import {createProductionGrowthGateway} from '../lib/growth/production.js'
const actor={workspace:'ebenova-frontdesk',principal:'internal-operator'}
const at=Date.parse('2026-12-17T10:00:00Z')
const keys={website:'a'.repeat(64),canada:'b'.repeat(64),us:'c'.repeat(64)}
const config={GROWTH_FUNNEL_PRODUCTION_SCOPE:'all',GROWTH_FUNNEL_PRODUCTION_INGEST_ENABLED:'true',GROWTH_FUNNEL_PRODUCTION_WEBSITE_SECRET:keys.website,GROWTH_FUNNEL_PRODUCTION_CANADA_SECRET:keys.canada,GROWTH_FUNNEL_PRODUCTION_US_SECRET:keys.us}
const event=(type='visit',overrides={})=>({schema:1,environment:'production',eventId:randomUUID(),journeyId:randomUUID(),market:'CA',businessCountry:type==='signup_created'?'US':null,type,occurredAt:new Date(at).toISOString(),reference:randomUUID().replaceAll('-','').repeat(2),...overrides})
async function library(){const mod=await import('../lib/growth/funnel-production.js').catch(()=>null);assert.ok(mod?.createProductionFunnel,'Production funnel adapter must exist');return mod}
async function fixture(t,extra={}){const mod=await library(),directory=await mkdtemp(join(tmpdir(),'funnel-production-'));await mod.provisionFunnelStorage(directory);const f=await mod.createProductionFunnel({directory,env:config,now:()=>at,...extra});t.after(()=>f.close());return {mod,directory,f}}

test('closed receiver creates no storage, accepts no events and cannot call a provider',async()=>{
 const mod=await library();let calls=0;const f=await mod.createProductionFunnel({directory:'/not-used',env:{},request:async()=>{calls++}});assert.equal(f.enabled,false);assert.equal(calls,0);await f.close()
})
test('two new workspaces in one consented journey remain two accounts and alert jobs',async t=>{
 const {f}=await fixture(t),a=event('signup_created');await f.accept('canada',a);await f.accept('canada',{...a,eventId:randomUUID(),reference:'e'.repeat(64)});const state=await f.readOwnerState(actor);assert.equal(state.accounts.US,2);assert.equal(state.email.pending,2);
})
test('strict source authority, environment and country semantics are independent',async t=>{
 const {f}=await fixture(t);const e=event('signup_created');await assert.rejects(f.accept('website',e));await assert.rejects(f.accept('constructor',e));await assert.rejects(f.accept('us',{...e,environment:'staging'}));await assert.rejects(f.accept('us',{...e,email:'private@example.test'}));await f.accept('us',e);const s=await f.readOwnerState(actor);assert.equal(s.accounts.US,1);assert.equal(s.visitorMarkets.CA,1);assert.equal(s.humanApprovalRequired,true);assert.equal(s.publishingEnabled,false);assert.equal(s.outreachPaused,true);await assert.rejects(f.readOwnerState({...actor,workspace:'other'}))
})
test('concurrent delivery reserves once, workspace uniqueness survives alternate event IDs and restart',async t=>{
 let sends=0;const env={...config,GROWTH_FUNNEL_PRODUCTION_EMAIL_ENABLED:'true',GROWTH_FUNNEL_PRODUCTION_EMAIL_KEY:'re_fictionalProviderKey',GROWTH_FUNNEL_PRODUCTION_UNSUBSCRIBE_TOKEN:'d'.repeat(64)};
 const request=async(_url,options)=>{sends++;const body=JSON.parse(options.body);assert.deepEqual(body.to,['info@ebenova.net']);assert.ok(!options.redirect||options.redirect==='error');assert.ok(!body.text.includes('example.test'));assert.match(body.text,/stop-funnel-alerts=/);return Response.json({id:randomUUID()})};
 const {mod,directory,f}=await fixture(t,{env,request}),e=event('signup_created');const replies=await Promise.all(Array.from({length:8},()=>f.accept('us',e)));assert.equal(sends,1);assert.equal(replies.filter(x=>!x.duplicate).length,1);await f.accept('us',{...e,eventId:randomUUID()});assert.equal(sends,1);await f.close();const restarted=await mod.createProductionFunnel({directory,env,request,now:()=>at});t.after(()=>restarted.close());await restarted.accept('us',e);assert.equal(sends,1);assert.equal((await restarted.readOwnerState(actor)).email.attempts,1)
})
test('unknown email outcome is held and five/day and twenty/rolling-week caps persist',async t=>{
 let now=at,sends=0;const env={...config,GROWTH_FUNNEL_PRODUCTION_EMAIL_ENABLED:'true',GROWTH_FUNNEL_PRODUCTION_EMAIL_KEY:'re_fictionalProviderKey',GROWTH_FUNNEL_PRODUCTION_UNSUBSCRIBE_TOKEN:'d'.repeat(64)},request=async()=>{sends++;throw Error('unknown private provider detail')};
 const {f}=await fixture(t,{env,now:()=>now,request});for(let day=0;day<5;day++){now=at+day*86400000;for(let n=0;n<6;n++)await f.accept('canada',event('signup_created',{occurredAt:new Date(now).toISOString()}))}assert.equal(sends,20);const state=await f.readOwnerState(actor);assert.equal(state.email.uncertain,20);assert.ok(state.email.held>=10);assert.ok(!JSON.stringify(state).includes('private provider detail'))
})
test('signed HTTP is mounted before parsers and rejects old, conflicting and spoofed input',async t=>{
 const {mod,f}=await fixture(t),app=express();app.use(f.router);app.use(express.json());const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());
 const send=async(e,source='website',secret=keys[source])=>{const body=JSON.stringify(e),timestamp=String(at/1000),signature=secret?mod.signProductionFunnel({source,secret,body,timestamp}):'f'.repeat(64);return fetch(`http://127.0.0.1:${server.address().port}/integrations/funnel/v1`,{method:'POST',headers:{'content-type':'application/json','x-funnel-source':source,'x-funnel-time':timestamp,'x-funnel-signature':signature},body})};
 const e=event();assert.equal((await send(e)).status,200);assert.equal((await send({...e,market:'US'})).status,409);assert.equal((await send(event(),'constructor',null)).status,401);assert.equal((await send(event('visit',{occurredAt:new Date(at-8*86400000).toISOString()}))).status,400);assert.equal((await send(event('signup_created'))).status,400)
})
test('missing database, corrupt storage and a second writer fail closed',async t=>{
 const {mod,directory,f}=await fixture(t);await assert.rejects(mod.createProductionFunnel({directory,env:config,now:()=>at}));await f.close();await rm(join(directory,'ledger.sqlite'));await assert.rejects(mod.createProductionFunnel({directory,env:config,now:()=>at}));assert.ok((await readFile(join(directory,'identity'),'utf8')).length>0)
})
test('expiry keeps budgets and tombstones; rejected old events cannot resurrect alerts',async t=>{
 let now=at;const {f}=await fixture(t,{now:()=>now});const e=event('signup_created');await f.accept('canada',e);now+=8*86400000;await f.expire();const s=await f.snapshot();assert.equal(s.events.length,0);assert.equal(s.dedup.length,1);await assert.rejects(f.accept('canada',e));assert.equal((await f.readOwnerState(actor)).accounts.US,1)
})
test('production gateway owns the raw endpoint, authenticates summaries and isolates telemetry failure',async t=>{
 const mod=await library(),dir=await mkdtemp(join(tmpdir(),'funnel-gateway-')),funnelDirectory=join(dir,'funnel');await mod.provisionFunnelStorage(funnelDirectory);
 const env={...config,GROWTH_DESK_ENABLED:'true',GROWTH_DESK_OWNER:'owner@example.test',APP_URL:'https://ebenova.org',RAILWAY_VOLUME_MOUNT_PATH:'/data',RAILWAY_REPLICA_COUNT:'1'};
 const gateway=await createProductionGrowthGateway({env,authenticate:async()=>({ok:true,owner:'owner@example.test'}),dataPath:join(dir,'state.json'),funnelDirectory,secureCookies:false});assert.equal(gateway.available,true);t.after(()=>gateway.close());const app=express();app.use(gateway.handle);app.use(express.json());app.get('/legacy',(_q,s)=>s.send('legacy'));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());const base='http://127.0.0.1:'+server.address().port;
 const e=event(),body=JSON.stringify(e),timestamp=String(Math.floor(Date.now()/1000)),signature=mod.signProductionFunnel({source:'website',secret:keys.website,timestamp,body});
 // Use a current occurrence as the gateway uses its real clock.
 const fresh={...e,occurredAt:new Date().toISOString()},raw=JSON.stringify(fresh),sig=mod.signProductionFunnel({source:'website',secret:keys.website,timestamp,body:raw});assert.equal((await fetch(base+'/integrations/funnel/v1',{method:'POST',headers:{'content-type':'application/json','x-funnel-source':'website','x-funnel-time':timestamp,'x-funnel-signature':sig},body:raw})).status,200);
 assert.equal((await fetch(base+'/api/growth/funnel-production/state')).status,401);assert.equal(await(await fetch(base+'/legacy')).text(),'legacy');
 const login=await fetch(base+'/api/growth/login',{method:'POST',headers:{origin:'https://ebenova.org','content-type':'application/json'},body:JSON.stringify({apiKey:'fictional-owner-key-long-enough'})});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];const state=await(await fetch(base+'/api/growth/state',{headers:{cookie}})).json();assert.equal(state.productionFunnel.visitorMarkets.CA,1);assert.ok(!JSON.stringify(state.productionFunnel).includes(fresh.eventId));
 const broken=await createProductionGrowthGateway({env:{...env,GROWTH_FUNNEL_PRODUCTION_US_SECRET:'invalid'},authenticate:async()=>({ok:false}),dataPath:join(dir,'other.json'),secureCookies:false});assert.equal(broken.available,true);await broken.close();
})
test('new IDs for an existing journey cannot bypass the daily storage admission limit',async t=>{
 const {f}=await fixture(t),e=event();await f.accept('website',e);for(let i=1;i<500;i++)await f.accept('website',{...e,eventId:randomUUID()});await assert.rejects(f.accept('website',{...e,eventId:randomUUID()}),/budget/);assert.equal((await f.snapshot()).dedup.length,500)
})
test('a native account without a selected business country remains unclassified, not guessed from IP',async t=>{
 const {f}=await fixture(t);await f.accept('canada',event('signup_created',{businessCountry:null}));const s=await f.readOwnerState(actor);assert.equal(s.accounts.unknown,1);assert.equal(s.accounts.CA,undefined)
})
