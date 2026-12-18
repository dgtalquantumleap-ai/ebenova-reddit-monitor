import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import {mkdtemp,readFile,writeFile,stat} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {generateKeyPairSync,randomBytes} from 'node:crypto'
import {createProductionGrowthGateway} from '../lib/growth/production.js'
import {createBusinessApp} from '../lib/business/app.js'
import {createBusinessStore,readBusinessBackup} from '../lib/business/store.js'
import {sealGrowthBackup,openGrowthBackup,signGrowthBackupRequest} from '../lib/growth/backup.js'
const origin='https://ebenova.org',baseEnv={GROWTH_DESK_ENABLED:'true',GROWTH_DESK_OWNER:'owner@synthetic.test',APP_URL:origin,RAILWAY_VOLUME_MOUNT_PATH:'/data',RAILWAY_REPLICA_COUNT:'1'}
async function listen(t,app){const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)));return 'http://127.0.0.1:'+server.address().port}
async function gateway(t,env=baseEnv,dataPath){
 const path=dataPath||join(await mkdtemp(join(tmpdir(),'business-production-')),'growth.json')
 const g=await createProductionGrowthGateway({env,dataPath:path,secureCookies:false,authenticate:async()=>({ok:true,owner:env.GROWTH_DESK_OWNER})});assert.equal(g.available,true);t.after(()=>g.close())
 const app=express();app.use(g.handle);app.get('/legacy',(_q,r)=>r.send('unchanged'));const base=await listen(t,app)
 return {path,base,get:p=>fetch(base+p),post:(p,body)=>fetch(base+p,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)})}
}

test('production defaults closed without provisioning business data or changing the owner desk',async t=>{
 const g=await gateway(t)
 assert.equal((await g.get('/business')).status,404);assert.equal((await g.get('/api/business/me')).status,404)
 assert.equal((await g.get('/growth')).status,200);assert.equal(await(await g.get('/legacy')).text(),'unchanged')
 await assert.rejects(stat(join(g.path,'..','business-workspaces-production')),{code:'ENOENT'})
})

test('explicit closed production workspace has email off and no synthetic enrollment or mailbox',async t=>{
 const g=await gateway(t,{...baseEnv,GROWTH_BUSINESS_WORKSPACES_ENABLED:'true',GROWTH_BUSINESS_AUTH_EMAIL_ENABLED:'false'})
 const html=await(await g.get('/business')).text();assert.match(html,/Business sign-in is not open yet/);assert.match(html,/id="business-request-link" disabled/);assert.doesNotMatch(html,/protected operator test mailbox|href="\/site-preview"/)
 assert.equal((await g.post('/api/business/auth/start',{email:'owner-a@example.invalid'})).status,503)
 assert.equal((await g.get('/api/business/me')).status,401)
 // The business parser's 8KiB cap must not intercept existing owner routes.
 assert.equal((await g.post('/api/growth/login',{apiKey:'x'.repeat(9000)})).status,401)
 const login=await g.post('/api/growth/login',{apiKey:'fictional-owner-key-at-least-16'}),cookie=login.headers.get('set-cookie').split(';')[0]
 assert.equal((await fetch(g.base+'/api/growth/business-test-mailbox',{headers:{cookie}})).status,404)
 const bad=await gateway(t,{...baseEnv,GROWTH_BUSINESS_WORKSPACES_ENABLED:'true',GROWTH_BUSINESS_AUTH_EMAIL_ENABLED:'true'})
 assert.equal((await bad.get('/business')).status,503);assert.equal((await bad.get('/growth')).status,200)
})

test('production-scope two-business isolation and encrypted restore require fresh authentication',async t=>{
 const a='salon-a@synthetic.test',b='barber-b@synthetic.test',mail=[],dir=await mkdtemp(join(tmpdir(),'production-business-auth-'))
 const options={origin,secureCookies:false,mode:'production',enrolledEmails:[a,b],deliverLogin:async m=>mail.push(m)}
 const first=await createBusinessApp({...options,directory:dir});t.after(()=>first.close());const base=await listen(t,first.app)
 const post=(url,path,body,cookie='',csrf='')=>fetch(url+path,{method:'POST',headers:{origin,cookie,'x-csrf-token':csrf,'content-type':'application/json'},body:JSON.stringify(body)})
 async function login(url,email){const r=await post(url,'/api/business/auth/start',{email}),intent=r.headers.get('set-cookie').split(';')[0];assert.equal(r.status,202)
 const done=await post(url,'/api/business/auth/finish',{token:mail.at(-1).token},intent);assert.equal(done.status,200);return {cookie:done.headers.getSetCookie().find(c=>c.startsWith('insights_business=')).split(';')[0],csrf:(await done.json()).csrf}}
 const A=await login(base,a),B=await login(base,b)
 const wa=await(await post(base,'/api/business/workspaces',{requestId:'production-owner-a',name:'Fictional Salon A'},A.cookie,A.csrf)).json()
 const wb=await(await post(base,'/api/business/workspaces',{requestId:'production-owner-b',name:'Fictional Barber B'},B.cookie,B.csrf)).json()
 const path='/api/business/workspaces/'+wa.id+'/drafts',body={requestId:'production-draft-a',title:'Private A',body:'Keep exactly this private caption.',origin:'owner_note'}
 assert.equal((await post(base,path,body,A.cookie,A.csrf)).status,201);assert.equal((await post(base,path,body,B.cookie,B.csrf)).status,404)
 assert.equal((await fetch(base+'/api/business/workspaces/'+wb.id,{headers:{cookie:A.cookie}})).status,404)
 const pair=generateKeyPairSync('rsa',{modulusLength:3072}),publicKey=pair.publicKey.export({type:'spki',format:'pem'}).toString(),snapshot=await first.snapshot()
 const archive=sealGrowthBackup({schema:1,workspace:'ebenova-frontdesk',packs:{},businessWorkspacesProduction:snapshot},{publicKey,scope:'production'})
 const recovered=openGrowthBackup(archive,{privateKey:pair.privateKey,scope:'production'});assert.ok(!archive.includes(Buffer.from(body.body)))
 const restored=await createBusinessApp({...options,directory:await mkdtemp(join(tmpdir(),'production-business-restore-')),restore:recovered.businessWorkspacesProduction});t.after(()=>restored.close());const recovery=await listen(t,restored.app)
 assert.equal((await fetch(recovery+'/api/business/me',{headers:{cookie:A.cookie}})).status,401)
 const freshA=await login(recovery,a),freshB=await login(recovery,b)
 assert.equal((await(await fetch(recovery+'/api/business/workspaces/'+wa.id,{headers:{cookie:freshA.cookie}})).json()).drafts[0].body,body.body)
 assert.equal((await fetch(recovery+'/api/business/workspaces/'+wa.id,{headers:{cookie:freshB.cookie}})).status,404)
 await assert.rejects(createBusinessStore(await mkdtemp(join(tmpdir(),'wrong-business-scope-')),{restore:snapshot}),/scope mismatch/)
})

test('production backup retains business data with access switched off; corrupt or missing state fails closed',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'business-backup-gate-')),directory=join(dir,'business-workspaces-production'),store=await createBusinessStore(directory,{scope:'production'})
 const w=await store.command('owner@synthetic.test','workspace',{requestId:'backup-owner-create',name:'Fictional Backup Salon'})
 await store.command('owner@synthetic.test','draft',{requestId:'backup-owner-draft',title:'Retain through access disable',body:'Exact saved private caption',origin:'owner_note'},w.id)
 const snapshot=await store.snapshot();await store.close()
 const before=await readFile(join(directory,'ledger.json'),'utf8'),pair=generateKeyPairSync('rsa',{modulusLength:3072}),secret=randomBytes(32).toString('hex')
 const env={...baseEnv,GROWTH_BACKUP_ENABLED:'true',GROWTH_BACKUP_SECRET:secret,GROWTH_BACKUP_PUBLIC_KEY:pair.publicKey.export({type:'spki',format:'pem'}).toString()}
 const g=await gateway(t,env,join(dir,'growth.json'))
 const backup=()=>fetch(g.base+'/internal/growth-backup',{headers:signGrowthBackupRequest({secret,at:new Date().toISOString(),nonce:randomBytes(16).toString('hex')})})
 const r=await backup();assert.equal(r.status,200);const restored=openGrowthBackup(Buffer.from(await r.arrayBuffer()),{privateKey:pair.privateKey,scope:'production'})
 assert.deepEqual(restored.businessWorkspacesProduction,snapshot);assert.equal(await readFile(join(directory,'ledger.json'),'utf8'),before)
 await writeFile(join(directory,'ledger.identity'),'corrupt');assert.equal((await backup()).status,503)
 await assert.rejects(readBusinessBackup(directory),/identity mismatch/)
})
