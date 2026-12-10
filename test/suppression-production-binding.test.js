import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import {mkdtemp,rm,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createProductionGrowthGateway} from '../lib/growth/production.js'
import {provisionSuppression} from '../lib/email-suppression/production.js'
import {createMailboxRelay} from '../lib/email-suppression/mailbox-relay.js'
import {createReadinessClient} from '../lib/growth/weekly-readiness.js'
const owner='owner@synthetic.test',origin='https://ebenova.org'
const env={GROWTH_DESK_ENABLED:'true',GROWTH_DESK_OWNER:owner,APP_URL:origin,RAILWAY_VOLUME_MOUNT_PATH:'/data',RAILWAY_REPLICA_COUNT:'1',ACQUISITION_SUPPRESSION_ENABLED:'true'}
async function fixture(t,{provision=true,config=env,ports}={}){
 const dir=await mkdtemp(join(tmpdir(),'suppression-prod-'));t.after(()=>rm(dir,{force:true,recursive:true}))
 const directory=join(dir,'acquisition-suppression','ledger')
 if(provision)await provisionSuppression({directory,owner})
 const gateway=await createProductionGrowthGateway({env:config,authenticate:async req=>({ok:true,owner:req.headers.authorization==='Bearer owner-test-key-0000'?owner:'other@synthetic.test'}),dataPath:join(dir,'growth','state.json'),suppressionDirectory:directory,suppressionPorts:ports,secureCookies:false})
 t.after(()=>gateway.close?.())
 const app=express();app.use(gateway.handle);app.get('/legacy',(req,res)=>res.json({legacy:true}))
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)))
 const request=(path,options={})=>fetch(`http://127.0.0.1:${server.address().port}`+path,options)
 const login=await request('/api/growth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({apiKey:'owner-test-key-0000'})})
 assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0],{csrf}=await login.json()
 return {dir,directory,gateway,request,cookie,post:(path,body,headers={})=>request(path,{method:'POST',headers:{origin,'content-type':'application/json',cookie,'x-csrf-token':csrf,...headers},body:JSON.stringify(body)})}
}

test('readiness source is closed by default; scoped signed reads preserve canonical head and never clear unhealthy state',async t=>{
 const closed=await fixture(t)
 assert.equal((await closed.request('/integrations/acquisition/readiness',{method:'POST'})).status,404)
 const secret='a'.repeat(64),recipient='buyer@synthetic.test'
 const s=await fixture(t,{config:{...env,ACQUISITION_READINESS_ENABLED:'true',ACQUISITION_READINESS_SECRET:secret,ACQUISITION_READINESS_RECIPIENTS:recipient}})
 const client=createReadinessClient({enabled:true,secret,allowedRecipients:[recipient],fetcher:(url,options)=>s.request(new URL(url).pathname,options)})
 const head=()=>readFile(join(s.directory,'head.json'),'utf8'),before=await head()
 assert.equal(await client.lookup(recipient),'unknown')
 assert.equal(await head(),before)
 assert.equal((await s.request('/integrations/acquisition/readiness',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status,401)
 assert.equal(await head(),before)
 await s.post('/api/growth/acquisition-suppression/command',{type:'stop',id:'readiness-stop',recipient,reason:'opt_out',evidenceRef:'synthetic-owner-stop'})
 const stopped=await head()
 assert.equal(await client.lookup(recipient),'suppressed')
 assert.equal(await client.lookup('not-allowed@synthetic.test'),'unknown')
 assert.equal(await head(),stopped)
 assert.equal((await s.request('/legacy')).status,200)
})
test('production owner session binds suppression owner and sender; customer keys and input overrides fail closed',async t=>{
 const s=await fixture(t),path='/api/growth/acquisition-suppression'
 const denied=await s.request(path+'/state');assert.equal(denied.status,401);assert.equal((await denied.json()).canSend,false)
 const wrong=await s.post('/api/growth/login',{apiKey:'other-test-key-0000'});assert.equal(wrong.status,401)
 const state=await (await s.request(path+'/state',{headers:{cookie:s.cookie}})).json()
 assert.equal(state.owner,owner);assert.equal(state.sender,'info@ebenova.net');assert.equal(state.canSend,false)
 const command={type:'stop',id:'stop-1',recipient:'buyer@synthetic.test',reason:'opt_out',evidenceRef:'owner-confirmation'}
 assert.equal((await s.post(path+'/command',{...command,owner:'attacker@synthetic.test'})).status,400)
 assert.equal((await s.post(path+'/command',command,{'x-csrf-token':'wrong'})).status,403)
 assert.equal((await s.post(path+'/command',command,{origin:'https://evil.test'})).status,403)
 assert.equal((await s.post(path+'/command',command)).status,200)
 const saved=await (await s.request(path+'/state',{headers:{cookie:s.cookie}})).json();assert.equal(saved.rules.length,1)
 const invalid=await s.post(path+'/check',{recipient:'buyer@synthetic.test',approved:true});assert.equal(invalid.status,400);assert.equal((await invalid.json()).canSend,false)
 assert.equal((await s.request('/legacy')).status,200)
 assert.equal((await s.request('/api/growth/state',{headers:{cookie:s.cookie}})).status,200)
})
test('missing ledger and disabled feature never provision or break existing Growth; source and health stay closed',async t=>{
 for(const config of [env,{...env,ACQUISITION_SUPPRESSION_ENABLED:'false'}]){
  const s=await fixture(t,{provision:false,config})
  const r=await s.request('/api/growth/acquisition-suppression/state',{headers:{cookie:s.cookie}});assert.equal(r.status,503);assert.equal((await r.json()).canSend,false)
  await assert.rejects(readFile(join(s.directory,'.initialized')))
  assert.equal((await s.request('/api/growth/state',{headers:{cookie:s.cookie}})).status,200)
  assert.equal((await s.request('/integrations/acquisition/providers/hostinger',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status,404)
  const health=await s.request('/health/acquisition-suppression');assert.equal(health.status,503);assert.equal(health.headers.get('cache-control'),'no-store')
 }
})
test('explicit provision refuses a second initialization and wrong owner while opening preserves original head',async t=>{
 const s=await fixture(t),head=await readFile(join(s.directory,'head.json'),'utf8')
 await assert.rejects(provisionSuppression({directory:s.directory,owner}))
 await assert.rejects(provisionSuppression({directory:s.directory,owner:'other@synthetic.test'}))
 assert.equal(await readFile(join(s.directory,'head.json'),'utf8'),head)
})
test('source notification uses trusted canonical reader, rejects unauthorized payloads and preserves one stop through replay',async t=>{
 let reads=0;const config={...env,ACQUISITION_HOSTINGER_ENABLED:'true',ACQUISITION_HOSTINGER_CONTRACT:'canonical-locator-v1',ACQUISITION_HOSTINGER_WEBHOOK_SECRET:'c'.repeat(64)}
 const s=await fixture(t,{config,ports:{mailboxReader:async m=>{reads++;return {...m,signal:undefined,from:'buyer@synthetic.test',inReplyTo:'<sent-1@synthetic.test>',text:'stop'}}}})
 await s.post('/api/growth/acquisition-suppression/command',{type:'outbound',id:'historic',recipient:'buyer@synthetic.test',provider:'hostinger',providerId:'sent-1',messageId:'<sent-1@synthetic.test>',evidenceRef:'reviewed-historical'})
 const path='/integrations/acquisition/providers/hostinger',body=JSON.stringify({mailbox:'info@ebenova.net',uid:'55',folder:'INBOX',text:'untrusted message'})
 const notify=headers=>s.request(path,{method:'POST',headers:{'content-type':'application/json',...headers},body})
 const unauthorized=await notify({});assert.equal(unauthorized.status,403);assert.equal((await unauthorized.json()).canSend,false);assert.equal(reads,0)
 const headers={authorization:'Bearer '+config.ACQUISITION_HOSTINGER_WEBHOOK_SECRET}
 assert.equal((await notify(headers)).status,202);assert.equal((await notify(headers)).status,202)
 const saved=await (await s.request('/api/growth/acquisition-suppression/state',{headers:{cookie:s.cookie}})).json();assert.equal(saved.receipts.length,1);assert.equal(saved.rules.length,1)
 const malformed=await s.request(path,{method:'POST',headers:{...headers,'content-type':'application/json'},body:'{bad'});assert.equal(malformed.status,400);assert.equal((await malformed.json()).canSend,false)
 // Native webhook field layout has not been observed: reject it, never use its body as canonical mail.
 assert.equal((await s.request(path,{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({event:'message.received',data:{from:'buyer@synthetic.test',text:'stop'}})})).status,503)
 assert.equal((await s.request('/health/acquisition-suppression')).status,503)
})

test('native staging contract is explicitly selected and requires verified Message-ID readback',async t=>{
 const expectedMessageId='<native-reply@synthetic.test>';let lookups=0
 const config={...env,ACQUISITION_HOSTINGER_ENABLED:'true',ACQUISITION_HOSTINGER_CONTRACT:'hostinger-message-id-v1',ACQUISITION_HOSTINGER_WEBHOOK_SECRET:'n'.repeat(64)}
 const s=await fixture(t,{config,ports:{mailboxLookup:async()=>{lookups++;return {mailbox:'info@ebenova.net',folder:'INBOX',uid:'77',expectedMessageId}},mailboxReader:async m=>({...m,signal:undefined,messageId:expectedMessageId,from:'buyer@synthetic.test',inReplyTo:'<native-out@synthetic.test>',text:'stop'})}})
 await s.post('/api/growth/acquisition-suppression/command',{type:'outbound',id:'native-historical',recipient:'buyer@synthetic.test',provider:'hostinger',providerId:'native-sent',messageId:'<native-out@synthetic.test>',evidenceRef:'synthetic-only'})
 const notify=token=>s.request('/integrations/acquisition/providers/hostinger',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({event:'message.received',data:{messageId:expectedMessageId}})})
 assert.equal((await notify('wrong')).status,403);assert.equal(lookups,0)
 for(let i=0;i<2;i++)assert.equal((await notify(config.ACQUISITION_HOSTINGER_WEBHOOK_SECRET)).status,202)
 const state=await (await s.request('/api/growth/acquisition-suppression/state',{headers:{cookie:s.cookie}})).json();assert.equal(state.receipts.length,1);assert.equal(state.rules.length,1);assert.equal(state.canSend,false)
 assert.equal((await s.request('/health/acquisition-suppression')).status,503)
})

test('prepared relay contract composes native lookup without a provider token on the Insights runtime',async t=>{
 const secret='synthetic-staging-relay-'.repeat(3),messageId='<relay-reply@synthetic.test>';let providerReads=0
 const relay=createMailboxRelay({enabled:true,token:'synthetic-provider-only-'.repeat(3),secret,fetcher:async(url,options)=>{
  providerReads++;assert.ok(url.startsWith('https://api.mail.hostinger.com/api/v1/mailboxes/AC5ed02b232e8efca3454a285c9e86/folders/INBOX/messages/'))
  const meta={uid:88,path:'INBOX',messageId,from:{address:'buyer@synthetic.test'},inReplyTo:'<relay-out@synthetic.test>'}
  if(url.includes('/search?')){assert.equal(options.method,'POST');return Response.json({data:[meta],pagination:{page:1,perPage:2,total:1,totalPages:1}})}
  assert.equal(options.method,'GET');return Response.json({data:url.endsWith('/text')?{text:'stop',truncated:false}:meta})
 }})
 const config={...env,ACQUISITION_HOSTINGER_ENABLED:'true',ACQUISITION_HOSTINGER_CONTRACT:'hostinger-relay-v1',ACQUISITION_MAILBOX_RELAY_URL:'https://ebenova-acquisition-mail-reader.utsutc.workers.dev',ACQUISITION_MAILBOX_RELAY_SECRET:secret,ACQUISITION_HOSTINGER_WEBHOOK_SECRET:'h'.repeat(64)}
 const s=await fixture(t,{config,ports:{relayFetch:async(url,options)=>relay(new Request(url,options))}})
 await s.post('/api/growth/acquisition-suppression/command',{type:'outbound',id:'relay-historical',recipient:'buyer@synthetic.test',provider:'hostinger',providerId:'relay-sent',messageId:'<relay-out@synthetic.test>',evidenceRef:'synthetic-only'})
 const notify=()=>s.request('/integrations/acquisition/providers/hostinger',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+config.ACQUISITION_HOSTINGER_WEBHOOK_SECRET},body:JSON.stringify({event:'message.received',data:{messageId}})})
 for(let i=0;i<2;i++)assert.equal((await notify()).status,202)
 const state=await (await s.request('/api/growth/acquisition-suppression/state',{headers:{cookie:s.cookie}})).json();assert.equal(state.receipts.length,1);assert.equal(state.rules.length,1);assert.equal(state.canSend,false);assert.ok(providerReads>0)
 assert.ok(!JSON.stringify(config).includes('synthetic-provider-only'))
})
