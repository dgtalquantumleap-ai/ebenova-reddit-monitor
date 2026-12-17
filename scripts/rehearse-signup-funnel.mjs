// Actual staging entrypoint, disposable state and provider-free synthetic adapters.
import assert from 'node:assert/strict'
import {mkdtemp,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {generateKeyPairSync,randomBytes,randomUUID,createHash} from 'node:crypto'
import {signGrowthBackupRequest,openGrowthBackup} from '../lib/growth/backup.js'
import {createGrowthStore} from '../lib/growth/store.js'
import {createSignupFunnel} from '../lib/growth/signup-funnel.js'
if(process.env.RAILWAY_ENVIRONMENT_NAME&&process.env.RAILWAY_ENVIRONMENT_NAME!=='staging')throw Error('Funnel rehearsal cannot run in production')
const directory=await mkdtemp(join(tmpdir(),'funnel-entrypoint-')),origin='http://127.0.0.1:19042',password='synthetic-funnel-owner-password-at-least-32',pair=generateKeyPairSync('rsa',{modulusLength:3072}),secret=randomBytes(32).toString('hex')
Object.assign(process.env,{GROWTH_STAGE_MODE:'staging',GROWTH_LOCAL_HTTP:'true',GROWTH_BIND:'127.0.0.1',GROWTH_ORIGIN:origin,GROWTH_ACCESS_PASSWORD:password,GROWTH_DATA_PATH:join(directory,'state.json'),PORT:'19042',GROWTH_BACKUP_ENABLED:'true',GROWTH_BACKUP_SECRET:secret,GROWTH_BACKUP_PUBLIC_KEY:pair.publicKey.export({type:'spki',format:'pem'}).toString(),GROWTH_BUSINESS_REAL_SIGNIN_ENABLED:'false',GROWTH_LIVE_AI_ENABLED:'false',GROWTH_IMAGES_ENABLED:'false',GROWTH_DRAFT_CHECK_ENABLED:'false',GROWTH_FRONTDESK_LIVE_ENABLED:'false',GROWTH_FRONTDESK_SANDBOX_ENABLED:'false',GROWTH_WEEKLY_REVIEW_ENABLED:'false',GROWTH_WEEKLY_REAL_INTAKE_ENABLED:'false',GROWTH_WEEKLY_READINESS_ENABLED:'false'})
delete process.env.RAILWAY_PROJECT_ID;delete process.env.RAILWAY_ENVIRONMENT_NAME;delete process.env.RAILWAY_VOLUME_MOUNT_PATH
const request=(path,{body,cookie='',csrf=''}={})=>fetch(origin+path,{method:body?'POST':'GET',headers:{origin,cookie,'content-type':'application/json','x-csrf-token':csrf},...(body?{body:JSON.stringify(body)}:{})})
await import('../growth-staging.js')
try{
 assert.equal((await request('/health')).status,200);assert.equal((await request('/api/growth/signup-funnel/state')).status,401)
 const login=await request('/api/growth/login',{body:{password}}),cookie=login.headers.getSetCookie()[0].split(';')[0],{csrf}=await login.json(),auth={cookie,csrf}
 const before=await(await request('/api/growth/state',auth)).json(),fingerprint=s=>createHash('sha256').update(JSON.stringify(s.packs)).digest('hex')
 const ca={requestId:randomUUID(),market:'CA',scenario:'success',acknowledge:true},us={...ca,requestId:randomUUID(),market:'US'}
 for(const body of [ca,ca,us,{...ca,requestId:randomUUID(),scenario:'activation_failure'}])assert.equal((await request('/api/growth/signup-funnel/rehearse',{...auth,body})).status,200)
 const after=await(await request('/api/growth/state',auth)).json(),f=after.signupFunnel
 assert.equal(f.markets.CA.activations,1);assert.equal(f.markets.US.activations,1);assert.equal(f.markets.CA.errors,1);assert.equal(f.alerts.length,9);assert.equal(f.emailDelivery,'disconnected');assert.equal(f.live.visitors,null);assert.equal(f.publishingEnabled,false);assert.equal(f.outreachPaused,true);assert.equal(fingerprint(before),fingerprint(after));assert.equal(f.events,undefined)
 const response=await fetch(origin+'/internal/growth-backup',{headers:signGrowthBackupRequest({secret,at:new Date().toISOString(),nonce:randomBytes(16).toString('hex')})});assert.equal(response.status,200)
 const snapshot=openGrowthBackup(Buffer.from(await response.arrayBuffer()),{privateKey:pair.privateKey,scope:'staging'}),recovery=join(directory,'separate-recovered.json');await writeFile(recovery,JSON.stringify(snapshot))
 const restored=await createSignupFunnel({store:await createGrowthStore(recovery)});assert.deepEqual(await restored.list({workspace:'ebenova-frontdesk',principal:'internal-operator'}),f)
 assert.equal((await request('/integrations/signup-funnel/staging',{body:{}})).status,404)
 console.log('PASS: actual staging entrypoint; CA + US funnel, retry deduplication, blocked activation alert; original packs unchanged; signed encrypted backup and separate restore; live sources/email/publishing disconnected; no provider call, charge, number or booking.')
 process.emit('SIGTERM')
}catch(error){console.error('Funnel staging rehearsal failed:',error.message);process.exit(1)}
