import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID,generateKeyPairSync} from 'node:crypto'
import {createGrowthStore} from '../lib/growth/store.js'
import {createSignupFunnel,createFunnelReceiver,signFunnelEvent} from '../lib/growth/signup-funnel.js'
import {createGrowthApp} from '../lib/growth/server.js'
import {createGrowthWorkflow} from '../lib/growth/workflow.js'
import {sealGrowthBackup,openGrowthBackup} from '../lib/growth/backup.js'
import express from 'express'
const actor={workspace:'ebenova-frontdesk',principal:'internal-operator'},at='2026-12-16T23:00:00.000Z',now=()=>at,secret='a'.repeat(64)
async function setup(){const path=join(await mkdtemp(join(tmpdir(),'signup-funnel-')),'state.json'),store=await createGrowthStore(path);return {path,store,funnel:await createSignupFunnel({store,now})}}
const scenario=(market='CA',scenario='success',id=randomUUID())=>({requestId:id,market,scenario,acknowledge:true})

test('two isolated synthetic markets reach activation once; retries preserve counts and event-driven alerts',async()=>{
 const {funnel,store,path}=await setup(),before=await store.read(),a=scenario(),b=scenario('US')
 await Promise.all(Array.from({length:6},()=>funnel.rehearse(actor,a)));await funnel.rehearse(actor,b)
 const result=await funnel.list(actor)
 for(const market of ['CA','US'])assert.deepEqual(result.markets[market],{visits:1,signupClicks:1,signupStarts:1,accounts:1,payments:1,activations:1,errors:0})
 assert.equal(result.alerts.length,6);assert.ok(result.alerts.every(a=>a.status==='simulated'))
 assert.equal(result.live.connected,false);assert.equal(result.live.visitors,null);assert.equal(result.humanApprovalRequired,true);assert.equal(result.publishingEnabled,false)
 const reopened=await createSignupFunnel({store:await createGrowthStore(path),now});await reopened.rehearse(actor,a);assert.deepEqual(await reopened.list(actor),result)
 const after=await store.read();for(const key of Object.keys(before).filter(k=>k!=='audit'))assert.deepEqual(after[key],before[key])
 await assert.rejects(funnel.rehearse({...actor,workspace:'other'},scenario()),/Unauthorized/)
})

test('validation, checkout and provisioning failures stop the correct stage; abandoned visits do not fabricate completion',async()=>{
 const {funnel}=await setup()
 for(const name of ['validation_failure','checkout_failure','activation_failure','abandoned'])await funnel.rehearse(actor,scenario('CA',name))
 const r=await funnel.list(actor);assert.deepEqual(r.markets.CA,{visits:4,signupClicks:3,signupStarts:3,accounts:2,payments:1,activations:0,errors:3})
 assert.equal(r.alerts.filter(a=>a.kind==='blocked').length,3);assert.equal(r.alerts.filter(a=>a.kind==='activated').length,0)
 assert.equal(r.dropoff.CA.notStarted,1);assert.equal(r.dropoff.CA.notActivated,1)
 await assert.rejects(funnel.rehearse(actor,{...scenario(),email:'private@example.com'}));await assert.rejects(funnel.rehearse(actor,{...scenario(),market:'IE'}))
})

test('signed staging receiver rejects forged sources, customer data and conflicting retries; payment cannot fabricate prior signup',async t=>{
 const {funnel,store}=await setup(),router=express();router.use(createFunnelReceiver({funnel,secret,now}));const server=router.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close())
 const url=`http://127.0.0.1:${server.address().port}/integrations/signup-funnel/staging`,event={schema:1,eventId:randomUUID(),journeyId:randomUUID(),market:'US',mode:'synthetic',type:'payment_succeeded',source:'stripe_fixture',reference:randomUUID(),occurredAt:at}
 const send=async e=>{const body=JSON.stringify(e),timestamp=String(Date.parse(at)/1000);return fetch(url,{method:'POST',headers:{'content-type':'application/json','x-funnel-time':timestamp,'x-funnel-signature':signFunnelEvent({secret,body,timestamp})},body})}
 assert.equal((await send(event)).status,200);assert.equal((await send(event)).status,200)
 const before=await store.read();for(const e of [{...event,source:'browser'},{...event,email:'private@example.com'},{...event,market:'CA'},{...event,mode:'live'}])assert.equal((await send(e)).status,400)
 assert.equal((await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(event)})).status,401)
 assert.deepEqual(await store.read(),before);const r=await funnel.list(actor);assert.equal(r.markets.US.payments,1);assert.equal(r.markets.US.accounts,0);assert.equal(r.markets.US.activations,0)
})

test('encrypted recovery retains alert receipts and missing or corrupted funnel ledger fails closed',async()=>{
 const {funnel,store,path}=await setup();await funnel.rehearse(actor,scenario())
 const pair=generateKeyPairSync('rsa',{modulusLength:3072}),state=await store.read(),backup=sealGrowthBackup(state,{publicKey:pair.publicKey.export({type:'spki',format:'pem'}).toString(),scope:'staging'}),restored=openGrowthBackup(backup,{privateKey:pair.privateKey,scope:'staging'})
 const recovered=join(await mkdtemp(join(tmpdir(),'funnel-restore-')),'state.json');await writeFile(recovered,JSON.stringify(restored));assert.deepEqual(await(await createSignupFunnel({store:await createGrowthStore(recovered),now})).list(actor),await funnel.list(actor))
 const missing=structuredClone(state);delete missing.signupFunnel;await writeFile(path,JSON.stringify(missing));await assert.rejects(createGrowthStore(path),/funnel/i)
 const corrupt=JSON.parse(await readFile(recovered,'utf8'));corrupt.signupFunnel.events[0].event.market='US';await writeFile(recovered,JSON.stringify(corrupt));await assert.rejects(createGrowthStore(recovered),/funnel/i)
})

test('Insights exposes only protected aggregate funnel state and same-origin CSRF rehearsal, never raw receipts',async t=>{
 const {funnel,store}=await setup(),password='synthetic-password-at-least-32-characters',origin='http://localhost'
 const app=createGrowthApp({workflow:createGrowthWorkflow({store}),signupFunnel:funnel,password,origin,secureCookies:false}),server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());const base=`http://127.0.0.1:${server.address().port}`
 assert.equal((await fetch(base+'/api/growth/signup-funnel/state')).status,401)
 const auth=await fetch(base+'/api/growth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({password})}),cookie=auth.headers.getSetCookie()[0].split(';')[0],{csrf}=await auth.json(),body=JSON.stringify(scenario())
 const post=headers=>fetch(base+'/api/growth/signup-funnel/rehearse',{method:'POST',headers:{cookie,origin,'content-type':'application/json',...headers},body})
 assert.equal((await post({})).status,403);assert.equal((await post({'x-csrf-token':csrf,origin:'https://evil.example'})).status,403);assert.equal((await post({'x-csrf-token':csrf})).status,200)
 const response=await fetch(base+'/api/growth/state',{headers:{cookie}}),data=await response.json();assert.equal(data.signupFunnel.markets.CA.activations,1);assert.equal(data.signupFunnel.events,undefined);assert.equal(data.signupFunnel.requests,undefined)
 assert.equal((await fetch(base+'/api/growth/signup-funnel/send',{method:'POST',headers:{cookie,origin,'x-csrf-token':csrf}})).status,404)
})

test('actual funnel UI retains its request after lost ACK and renders one journey after retry',async t=>{
 const {funnel,store}=await setup(),origin='http://localhost',password='synthetic-password-at-least-32-characters',server=createGrowthApp({workflow:createGrowthWorkflow({store}),signupFunnel:funnel,password,origin,secureCookies:false}).listen(0,'127.0.0.1')
 await new Promise(r=>server.once('listening',r));t.after(()=>server.close());const base=`http://127.0.0.1:${server.address().port}`
 const login=await fetch(base+'/api/growth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({password})}),cookie=login.headers.getSetCookie()[0].split(';')[0],{csrf}=await login.json(),nodes=new Map(),listeners=new Map()
 const element=()=>({value:'',textContent:'',checked:false,hidden:true,children:[],handlers:{},append(...items){this.children.push(...items)},replaceChildren(...items){this.children=items},addEventListener(name,fn){this.handlers[name]=fn}})
 const node=id=>{if(!nodes.has(id))nodes.set(id,element());return nodes.get(id)}
 const document={getElementById:node,createElement:element,addEventListener:(name,fn)=>listeners.set(name,fn)}
 let lose=true
 const browserFetch=async(path,options={})=>{const r=await fetch(base+path,{...options,headers:{...options.headers,origin,cookie}});if(options.method==='POST'&&lose){lose=false;assert.equal(r.status,200);throw Error('Simulated lost acknowledgment')}return r}
 const {runInNewContext}=await import('node:vm');runInNewContext(await readFile(new URL('../public/signup-funnel.js',import.meta.url),'utf8'),{document,fetch:browserFetch,crypto:{randomUUID}})
 listeners.get('growth-state-loaded')({detail:{csrf,signupFunnelEnabled:true}})
 node('funnel-market').value='US';node('funnel-scenario').value='success';const submit=()=>node('funnel-form').onsubmit({preventDefault(){}})
 await submit();assert.match(node('funnel-message').textContent,/Confirm/);assert.equal((await funnel.list(actor)).markets.US.visits,0)
 node('funnel-ack').checked=true;await submit();assert.match(node('funnel-message').textContent,/Retry/);await submit()
 assert.equal((await funnel.list(actor)).markets.US.activations,1);assert.equal((await funnel.list(actor)).alerts.length,3)
 const text=n=>n.textContent+' '+n.children.map(text).join(' ');assert.match(text(node('funnel-content')),/United States/);assert.match(text(node('funnel-content')),/no email sent/)
 node('logout').handlers.click();assert.equal(node('signup-funnel').hidden,true);assert.equal(node('funnel-content').children.length,0)
})
