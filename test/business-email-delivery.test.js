import test,{afterEach} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createRealSignInDelivery} from '../lib/business/email-delivery.js'
import {createBusinessApp} from '../lib/business/app.js'
const opened=[];afterEach(async()=>{for(const s of opened.splice(0))await s.close()})
const origin='https://insights-growth-staging-staging.up.railway.app',recipient='info@ebenova.net',key='re_test_only_not_a_real_provider_secret'
const message=n=>({email:recipient,token:String(n).padStart(64,'a'),url:origin+'/business#token='+String(n).padStart(64,'a')})
async function fixture(options={}){const calls=[],directory=options.directory||await mkdtemp(join(tmpdir(),'signin-delivery-'));const service=await createRealSignInDelivery({directory,origin,key,enabled:true,request:async(url,init)=>{calls.push({url,init});return new Response(JSON.stringify({id:'11111111-1111-4111-8111-111111111111'}),{status:200})},...options});opened.push(service);return {...service,calls,directory}}
test('real sign-in delivery is disabled without explicit configuration and never calls the provider',async()=>{
 const s=await fixture({enabled:false});assert.equal(s.ready,false);await assert.rejects(s.send(message(1)));assert.equal(s.calls.length,0)
 await assert.rejects(fixture({key:''}),/configuration|credential/i)
})
test('only the approved internal recipient and exact staging sign-in link can be sent',async()=>{
 const s=await fixture();assert.equal(s.ready,true)
 for(const value of [{...message(1),email:'customer@example.com'},{...message(1),url:'https://evil.invalid/business#token='+message(1).token},{...message(1),url:origin+'/business?token='+message(1).token},{...message(1),extra:'override'}])await assert.rejects(s.send(value))
 assert.equal(s.calls.length,0);await s.send(message(1));assert.equal(s.calls.length,1)
 const {url,init}=s.calls[0];assert.equal(url,'https://api.resend.com/emails');assert.equal(init.method,'POST');assert.equal(init.redirect,'error');assert.equal(init.headers.Authorization,'Bearer '+key)
 const body=JSON.parse(init.body);assert.deepEqual(body.to,[recipient]);assert.equal(body.from,'Ebenova Insights Staging <signin@ebenova.net>');assert.ok(body.text.includes(message(1).url));assert.equal(body.html,undefined);assert.ok(init.headers['Idempotency-Key']);assert.ok(init.signal)
 const snapshot=await s.snapshot();assert.equal(snapshot.attempts.length,1);assert.equal(snapshot.attempts[0].status,'accepted');assert.ok(!JSON.stringify(snapshot).includes(message(1).token));assert.ok(!JSON.stringify(snapshot).includes(key))
})
test('the durable four-send cap survives restart and retries of an accepted token do not send again',async()=>{
 const s=await fixture();await s.send(message(1));await s.send(message(1));assert.equal(s.calls.length,1)
 for(let i=2;i<=4;i++)await s.send(message(i));await s.close();const restarted=await fixture({directory:s.directory});await assert.rejects(restarted.send(message(5)),/limit|cap/i);assert.equal(restarted.calls.length,0)
})
test('ambiguous provider outcomes consume a slot and cannot automatically resend the same sign-in link',async()=>{
 let calls=0;const s=await fixture({request:async()=>{calls++;throw Error('private provider detail')}})
 await assert.rejects(s.send(message(1)),/could not|uncertain|unavailable/i);await assert.rejects(s.send(message(1)));assert.equal(calls,1);assert.equal((await s.snapshot()).attempts[0].status,'uncertain')
 await s.close();const restarted=await fixture({directory:s.directory});await assert.rejects(restarted.send(message(1)));assert.equal(restarted.calls.length,0)
})
test('internal real email sign-in retains browser binding and never grants access before token verification',async t=>{
 const sent=[],directory=await mkdtemp(join(tmpdir(),'real-business-'))
 const service=await createBusinessApp({directory,origin,secureCookies:false,allowedEmails:['owner-a@example.invalid'],realRecipient:recipient,deliverLogin:async m=>sent.push(m)})
 const server=service.app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(async()=>{await new Promise(r=>server.close(r));await service.close()})
 const base='http://127.0.0.1:'+server.address().port,post=(path,body,cookie='')=>fetch(base+path,{method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(body)})
 const pendingSample={name:'Fictional internal business',caption:'Exact caption retained across email tabs.'};const start=await post('/api/business/auth/start',{email:recipient,sample:pendingSample});assert.equal(start.status,202);assert.equal((await fetch(base+'/api/business/me')).status,401);assert.equal(sent.length,1)
 const intent=start.headers.getSetCookie().find(c=>c.startsWith('business_intent=')).split(';')[0]
 assert.equal((await post('/api/business/auth/finish',{token:sent[0].token})).status,401)
 const finish=await post('/api/business/auth/finish',{token:sent[0].token},intent);assert.equal(finish.status,200)
 assert.deepEqual((await finish.json()).sample,pendingSample)
 const cookie=finish.headers.getSetCookie().find(c=>c.startsWith('insights_business=')).split(';')[0],me=await(await fetch(base+'/api/business/me',{headers:{cookie}})).json();assert.equal(me.email,recipient);assert.deepEqual(me.workspaces,[]);assert.equal(me.publishingEnabled,false);assert.equal(me.humanApprovalRequired,true)
 // Rehearse opening the emailed link in a new tab with no sample sessionStorage.
 const again=await post('/api/business/auth/start',{email:recipient,sample:pendingSample});let browserCookie=again.headers.getSetCookie().find(c=>c.startsWith('business_intent=')).split(';')[0]
 const vm=await import('node:vm'),{randomUUID}=await import('node:crypto'),nodes=new Map(),storage=new Map(),node=id=>{if(!nodes.has(id))nodes.set(id,{value:'',checked:false,children:[],append(x){this.children.push(x)},replaceChildren(){this.children=[]}});return nodes.get(id)}
 const token=sent.at(-1).token,location={hash:'#token='+token,reload(){}},history={replaceState(_a,_b,path){location.path=path}},context={document:{getElementById:node,createElement:()=>({})},sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},location,history,crypto:{randomUUID},confirm:()=>true,fetch:async(path,options={})=>{const r=await fetch(base+path,{...options,headers:{...options.headers,origin,cookie:browserCookie}});const c=r.headers.getSetCookie().find(c=>c.startsWith('insights_business='));if(c)browserCookie=c.split(';')[0];return r}}
 await vm.runInNewContext(await readFile(new URL('../public/business.js',import.meta.url),'utf8'),context)
 assert.equal(location.path,'/business');await node('business-finish').onclick();assert.equal(node('business-create').hidden,false)
 node('business-name').value='Fictional Internal Email Test';await node('business-create-form').onsubmit({preventDefault(){}});assert.equal(node('business-sample').hidden,false);assert.equal(node('business-sample-copy').textContent,pendingSample.caption)
 node('business-sample-ack').checked=true;await node('business-import').onclick();await node('business-import').onclick();const account=await(await fetch(base+'/api/business/me',{headers:{cookie:browserCookie}})).json(),saved=await(await fetch(base+'/api/business/workspaces/'+account.workspaces[0].id,{headers:{cookie:browserCookie}})).json()
 assert.equal(saved.drafts.length,1);assert.equal(saved.drafts[0].body,pendingSample.caption);assert.equal(saved.drafts[0].status,'draft');assert.ok(!JSON.stringify([...storage.values()]).includes(token))

})
