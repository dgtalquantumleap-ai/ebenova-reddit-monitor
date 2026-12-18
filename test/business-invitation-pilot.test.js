import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,unlink} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {randomUUID,generateKeyPairSync} from 'node:crypto'
import {createInvitationPolicy} from '../lib/business/invitations.js'
import {createPilotMail,readPilotMailBackup,restorePilotMailBackup} from '../lib/business/pilot-mail.js'
import {createBusinessApp} from '../lib/business/app.js'
import {sealGrowthBackup,openGrowthBackup} from '../lib/growth/backup.js'
const origin='https://insights-growth-staging-staging.up.railway.app',key='re_fictional_test_key_not_real',email='info@ebenova.net'
const directory=()=>mkdtemp(join(tmpdir(),'insights-invite-pilot-'))
const message=(n=1)=>({email,token:n.toString(16).padStart(64,'0'),url:origin+'/business#token='+n.toString(16).padStart(64,'0')})
const accepted=async()=>({ok:true,json:async()=>({id:randomUUID()})})

test('invitation list is empty by default, bounded, explicit and expiring',()=>{
 let at=Date.parse('2026-12-18T12:00:00Z');const now=()=>at
 assert.equal(createInvitationPolicy([],{now})(email),false)
 const policy=createInvitationPolicy([{email:' INFO@ebenova.net ',expiresAt:new Date(at+1000).toISOString()}],{scope:'staging',now})
 assert.equal(policy(email),true);at+=1000;assert.equal(policy(email),false)
 assert.throws(()=>createInvitationPolicy([{email,expiresAt:new Date(at+31*86400000).toISOString()}],{now}),/thirty days/)
 assert.throws(()=>createInvitationPolicy(Array(2).fill({email,expiresAt:new Date(at+1000).toISOString()}),{now}),/Invalid/)
 assert.throws(()=>createInvitationPolicy([{email:'other@business.ca',expiresAt:new Date(at+1000).toISOString()}],{scope:'staging',now}),/not approved/)
})

test('disabled transactional transport creates no budget and cannot send',async()=>{
 const dir=await directory(),mail=await createPilotMail({directory:dir,enabled:false})
 assert.equal(mail.ready,false);assert.equal(await mail.snapshot(),null)
 await assert.rejects(mail.send(message()),/disabled/)
 await assert.rejects(readFile(join(dir,'pilot-signin.json')),{code:'ENOENT'})
})

test('fixed auth-only email, two-send staging cap, duplicate prevention and restart durability',async()=>{
 const dir=await directory(),requests=[],options={directory:dir,origin,key,enabled:true,isEnrolled:()=>true,request:async(...args)=>{requests.push(args);return accepted()}}
 let mail=await createPilotMail(options)
 await Promise.all([mail.send(message()),mail.send(message())]);assert.equal(requests.length,1)
 const [url,req]=requests[0],body=JSON.parse(req.body)
 assert.equal(url,'https://api.resend.com/emails');assert.equal(req.redirect,'error');assert.deepEqual(body.to,[email]);assert.match(body.text,/requested access/);assert.doesNotMatch(body.text,/demo|offer|unsubscribe/i)
 await assert.rejects(mail.send({...message(2),email:'unapproved@salon.ca'}),/not enrolled/)
 await assert.rejects(mail.send({...message(2),subject:'Marketing'}))
 await mail.close();mail=await createPilotMail(options)
 await mail.send(message());assert.equal(requests.length,1);await mail.send(message(2));await assert.rejects(mail.send(message(3)),/limit/)
 const raw=await readFile(join(dir,'pilot-signin.json'),'utf8');assert.ok(!raw.includes(email)&&!raw.includes(message().token)&&!raw.includes(key))
 await mail.close()
})

test('ambiguous provider outcome consumes a reservation and never retries automatically',async()=>{
 const dir=await directory();let calls=0
 const options={directory:dir,origin,key,enabled:true,isEnrolled:()=>true,request:async()=>{calls++;throw Error('Timeout with private provider information')}}
 let mail=await createPilotMail(options);await assert.rejects(mail.send(message()),/not confirmed/);await mail.close()
 mail=await createPilotMail(options);await assert.rejects(mail.send(message()),/No automatic resend/);assert.equal(calls,1);assert.equal((await mail.snapshot()).attempts[0].status,'uncertain');await mail.close()
})

test('production daily recipient cap persists and clock rollback fails closed',async()=>{
 let at=Date.parse('2026-12-18T12:00:00Z');const options={directory:await directory(),origin:'https://ebenova.org',scope:'production',key,enabled:true,isEnrolled:()=>true,now:()=>at,request:accepted}
 const mail=await createPilotMail(options),msg=n=>({...message(n),url:'https://ebenova.org/business#token='+message(n).token})
 for(let i=1;i<=3;i++)await mail.send(msg(i))
 await assert.rejects(mail.send(msg(4)),/limit/);at-=1000;await assert.rejects(mail.send(msg(5)),/limit/);at+=86401000;await mail.send(msg(6));await mail.close()
})

test('encrypted budget recovery preserves attempts, forbids automatic delivery and detects missing ledger',async()=>{
 const dir=await directory(),mail=await createPilotMail({directory:dir,origin,key,enabled:true,isEnrolled:()=>true,request:accepted})
 await mail.send(message());const snapshot=await mail.snapshot();await mail.close()
 const pair=generateKeyPairSync('rsa',{modulusLength:3072}),archive=sealGrowthBackup({schema:1,workspace:'ebenova-frontdesk',packs:{},businessPilotMail:snapshot},{publicKey:pair.publicKey.export({type:'spki',format:'pem'}).toString(),scope:'staging'})
 const restored=openGrowthBackup(archive,{privateKey:pair.privateKey,scope:'staging'}),target=await directory()
 await restorePilotMailBackup(target,restored.businessPilotMail,{scope:'staging'})
 assert.deepEqual((await readPilotMailBackup(target,{scope:'staging'})).attempts,snapshot.attempts)
 await assert.rejects(createPilotMail({directory:target,origin,key,enabled:true,isEnrolled:()=>true}),/reconciliation/)
 await assert.rejects(restorePilotMailBackup(target,snapshot,{scope:'staging'}),{code:'EEXIST'})
 await unlink(join(dir,'pilot-signin.json'));await assert.rejects(readPilotMailBackup(dir,{scope:'staging'}),/Missing/)
})

test('expired or revoked enrollment blocks link redemption and existing sessions',async t=>{
 let at=Date.parse('2026-12-18T12:00:00Z');const now=()=>at,mail=[]
 const policy=createInvitationPolicy([{email,expiresAt:new Date(at+60000).toISOString()}],{scope:'staging',now})
 const business=await createBusinessApp({directory:await directory(),origin,secureCookies:false,isEnrolled:policy,deliverLogin:async m=>mail.push(m),now})
 t.after(()=>business.close());const server=business.app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)));const base='http://127.0.0.1:'+server.address().port
 const post=(path,body,cookie='')=>fetch(base+path,{method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(body)})
 assert.equal((await post('/api/business/auth/start',{email:'unknown@business.ca'})).status,202);assert.equal(mail.length,0)
 const start=await post('/api/business/auth/start',{email}),intent=start.headers.get('set-cookie').split(';')[0]
 const finish=await post('/api/business/auth/finish',{token:mail[0].token},intent);assert.equal(finish.status,200)
 const session=finish.headers.getSetCookie().find(x=>x.startsWith('insights_business=')).split(';')[0]
 assert.equal((await fetch(base+'/api/business/me',{headers:{cookie:session}})).status,200)
 const second=await post('/api/business/auth/start',{email}),secondIntent=second.headers.get('set-cookie').split(';')[0];at+=60000
 assert.equal((await post('/api/business/auth/finish',{token:mail[1].token},secondIntent)).status,401)
 assert.equal((await fetch(base+'/api/business/me',{headers:{cookie:session}})).status,401)
})
