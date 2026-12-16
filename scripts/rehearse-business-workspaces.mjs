// Isolated synthetic rehearsal of the actual staging entry point. No provider calls.
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,unlink} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {generateKeyPairSync,randomBytes,createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {signGrowthBackupRequest,openGrowthBackup} from '../lib/growth/backup.js'
import {createBusinessApp} from '../lib/business/app.js'
if(process.env.RAILWAY_ENVIRONMENT_NAME&&process.env.RAILWAY_ENVIRONMENT_NAME!=='staging')throw Error('Synthetic rehearsal requires staging or local execution')
const directory=await mkdtemp(join(tmpdir(),'business-full-rehearsal-')),origin='http://127.0.0.1:19041',password='synthetic-owner-password-at-least-32',pair=generateKeyPairSync('rsa',{modulusLength:3072}),secret=randomBytes(32).toString('hex')
Object.assign(process.env,{GROWTH_BUSINESS_REAL_SIGNIN_ENABLED:'false',GROWTH_STAGE_MODE:'staging',GROWTH_LOCAL_HTTP:'true',GROWTH_BIND:'127.0.0.1',GROWTH_ORIGIN:origin,GROWTH_ACCESS_PASSWORD:password,GROWTH_DATA_PATH:join(directory,'growth.json'),PORT:'19041',GROWTH_BACKUP_ENABLED:'true',GROWTH_BACKUP_SECRET:secret,GROWTH_BACKUP_PUBLIC_KEY:pair.publicKey.export({type:'spki',format:'pem'}).toString(),GROWTH_LIVE_AI_ENABLED:'false',GROWTH_IMAGES_ENABLED:'false',GROWTH_DRAFT_CHECK_ENABLED:'false',GROWTH_FRONTDESK_LIVE_ENABLED:'false',GROWTH_FRONTDESK_SANDBOX_ENABLED:'false',GROWTH_WEEKLY_REVIEW_ENABLED:'false',GROWTH_WEEKLY_REAL_INTAKE_ENABLED:'false',GROWTH_WEEKLY_READINESS_ENABLED:'false'})
// This rehearsal must never be directed at the deployment volume.
delete process.env.RAILWAY_PROJECT_ID;delete process.env.RAILWAY_ENVIRONMENT_NAME;delete process.env.RAILWAY_VOLUME_MOUNT_PATH
const request=(path,{body,cookie='',csrf=''}={})=>fetch(origin+path,{method:body===undefined?'GET':'POST',headers:{origin,cookie,'content-type':'application/json','x-csrf-token':csrf},...(body===undefined?{}:{body:JSON.stringify(body)})})
await import('../growth-staging.js')
try{
 assert.equal((await request('/health')).status,200);assert.equal((await request('/business')).status,200)
 assert.equal((await request('/api/growth/business-test-mailbox')).status,401)
 const login=await request('/api/growth/login',{body:{password}});assert.equal(login.status,200);const operator=login.headers.getSetCookie().find(c=>c.startsWith('growth_session=')).split(';')[0]
 const baseline=await(await request('/api/growth/state',{cookie:operator})).json(),baseHash=createHash('sha256').update(JSON.stringify(baseline.packs)).digest('hex')
 async function signIn(email){const start=await request('/api/business/auth/start',{body:{email}});assert.equal(start.status,202);const intent=start.headers.getSetCookie().find(c=>c.startsWith('business_intent=')).split(';')[0],mailbox=await(await request('/api/growth/business-test-mailbox',{cookie:operator})).json(),token=mailbox.messages.find(m=>m.email===email).token
 const end=await request('/api/business/auth/finish',{cookie:intent,body:{token}});assert.equal(end.status,200);return {cookie:end.headers.getSetCookie().find(c=>c.startsWith('insights_business=')).split(';')[0],csrf:(await end.json()).csrf}}
 const A=await signIn('owner-a@example.invalid'),B=await signIn('owner-b@example.invalid')
 const create=async(auth,name)=>{const r=await request('/api/business/workspaces',{...auth,body:{requestId:'rehearsal-create',name}});assert.equal(r.status,201);return r.json()}
 const wa=await create(A,'Fictional Rehearsal Salon'),wb=await create(B,'Fictional Rehearsal Barbers')
 const body={requestId:'rehearsal-sample',title:'Imported sample',body:'Exact synthetic sample caption',origin:'fictional_sample'},path='/api/business/workspaces/'+wa.id+'/drafts'
 const draft=await(await request(path,{...A,body})).json();assert.equal(draft.status,'draft');assert.equal((await(await request(path,{...A,body})).json()).id,draft.id)
 assert.equal((await request('/api/business/workspaces/'+wa.id,B)).status,404);assert.equal((await request('/api/business/workspaces/'+wb.id+'/drafts',{...B,body:{requestId:'rehearsal-b-save',title:'Private B draft',body:'Only the fictional barbershop owns this caption.',origin:'owner_note'}})).status,201);assert.equal((await(await request('/api/business/workspaces/'+wb.id,B)).json()).drafts[0].body,'Only the fictional barbershop owns this caption.')
 const after=await(await request('/api/growth/state',{cookie:operator})).json();assert.equal(createHash('sha256').update(JSON.stringify(after.packs)).digest('hex'),baseHash)
 const response=await fetch(origin+'/internal/growth-backup',{headers:signGrowthBackupRequest({secret,at:new Date().toISOString(),nonce:randomBytes(16).toString('hex')})});assert.equal(response.status,200);const bytes=Buffer.from(await response.arrayBuffer()),snapshot=openGrowthBackup(bytes,{privateKey:pair.privateKey,scope:'staging'});assert.equal(snapshot.businessWorkspaces.events.length,4)
 const archive=join(directory,'recovery.enc'),keyFile=join(directory,'temporary-private-key.pem'),target=join(directory,'separate-recovered-businesses');await writeFile(archive,bytes,{mode:0o600});await writeFile(keyFile,pair.privateKey.export({type:'pkcs8',format:'pem'}),{mode:0o600})
 try{execFileSync(process.execPath,['scripts/restore-business-workspaces.mjs',archive,keyFile,target],{stdio:'pipe'})}finally{await unlink(keyFile)}
 const recovered=await createBusinessApp({directory:target,origin,allowedEmails:['owner-a@example.invalid','owner-b@example.invalid']});try{assert.deepEqual(await recovered.snapshot(),snapshot.businessWorkspaces)}finally{await recovered.close()}
 assert.equal((await request('/api/business/publish',{...A,body:{}})).status,404)
 console.log('PASS: actual staging boot; two synthetic sign-ins; workspace isolation; exact sample deduplication; unchanged original packs; signed encrypted endpoint; separate CLI recovery; publishing closed.')
 process.emit('SIGTERM')
}catch(e){console.error('Synthetic business rehearsal failed:',e.message);process.exit(1)}
