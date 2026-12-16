import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync} from 'node:crypto'
import {join} from 'node:path'
import {readFile} from 'node:fs/promises'
import {fixture} from './helpers/suppression-fixture.js'
import {createBackupRuntime} from '../lib/email-suppression/backup-runtime.js'
import {createArchiveStorage} from '../lib/email-suppression/archive-storage.js'
import worker from '../workers/acquisition-archives.js'
import {restoreCheckpoint,encryptCheckpoint} from '../lib/email-suppression/recovery.js'
import {createHash} from 'node:crypto'
import {createSuppressionRuntime} from '../lib/email-suppression/runtime.js'
import {provisionSuppression} from '../lib/email-suppression/production.js'
const pair=generateKeyPairSync('rsa',{modulusLength:3072}),publicKey=pair.publicKey.export({type:'spki',format:'pem'}).toString(),secret='b'.repeat(64)
function r2(){const objects=new Map();return {objects,async get(k){const b=objects.get(k);return b?{size:b.length,arrayBuffer:async()=>b}:null},async put(k,b){if(objects.has(k))return null;objects.set(k,Buffer.from(b));return {etag:'synthetic'}}}}
test('signed encrypted archive transport reads back one immutable object and restores separately; restarts and failed runs are unhealthy',async t=>{
 const {w,path,actor}=await fixture(t),bucket=r2();let fail=false
 await w.command(actor,{type:'stop',id:'stop-one',recipient:'buyer@synthetic.test',reason:'opt_out',evidenceRef:'owned-record'})
 const storage=createArchiveStorage({url:'https://acquisition-archives.example.workers.dev',secret,fetcher:async(url,options)=>fail?new Response('failure',{status:503}):worker.fetch(new Request(url,options),{ARCHIVES:bucket,ARCHIVE_SECRET:secret})})
 const env={ACQUISITION_BACKUP_ENABLED:'true',ACQUISITION_BACKUP_PUBLIC_KEY:publicKey}
 const runtime=await createBackupRuntime({env,workflow:w,directory:join(path,'ledger'),storage})
 assert.equal((await runtime.health()).healthy,false)
 const receipt=await runtime.run();assert.equal(receipt.verified,true);assert.equal((await runtime.health()).healthy,true);assert.equal(bucket.objects.size,1)
 const bytes=await storage.get(receipt.key);assert.ok(!bytes.includes(Buffer.from('buyer@synthetic.test')))
 const restored=await restoreCheckpoint(bytes,{directory:join(path,'restored'),privateKey:pair.privateKey,scope:'acquisition-production',owner:actor.principal,sender:'info@synthetic.test'})
 assert.equal((await restored.state(actor)).rules.length,1);assert.equal(await restored.store.recoveryRequired(),true)
 const restart=await createBackupRuntime({env,workflow:w,directory:join(path,'ledger'),storage});assert.equal((await restart.health()).healthy,false)
 fail=true;assert.equal((await runtime.run()).verified,false);assert.equal((await runtime.health()).healthy,false)
 const status=await readFile(join(path,'ledger.backup-status.json'),'utf8');assert.ok(!status.includes('buyer@'))
})
test('archive worker rejects wrong authentication, altered ciphertext, wrong paths and plaintext without touching R2',async()=>{
 const bucket=r2(),env={ARCHIVES:bucket,ARCHIVE_SECRET:secret}
 for(const [url,method,body]of [['https://worker.test/archive?key=x','PUT','plain'],['https://worker.test/','DELETE',null]]){
  const r=await worker.fetch(new Request(url,{method,...(body?{body}:{})}),env);assert.ok(r.status>=400)
 }
 assert.equal(bucket.objects.size,0)
 assert.throws(()=>createArchiveStorage({url:'http://localhost:3000',secret}),/configuration/)
})
test('a modified signed archive request cannot store data and an immutable retry creates only one archive',async t=>{
 const {w}=await fixture(t),bucket=r2(),env={ARCHIVES:bucket,ARCHIVE_SECRET:secret}
 const bytes=encryptCheckpoint(await w.store.export(),{publicKey,scope:'acquisition-production'}),value=JSON.parse(bytes),key='acquisition-production/'+value.header.at.replace(/[:.]/g,'-')+'-'+createHash('sha256').update(bytes).digest('hex')+'.json.enc'
 for(const mutate of [o=>({...o,body:Buffer.concat([o.body,Buffer.from('x')])}),o=>({...o,headers:{...o.headers,'x-archive-signature':'0'.repeat(64)}}),o=>({...o,headers:{...o.headers,'x-archive-time':'2020-01-01T00:00:00.000Z'}})]){
  const storage=createArchiveStorage({url:'https://archives.example.workers.dev',secret,fetcher:(url,options)=>worker.fetch(new Request(url,mutate(options)),env)})
  await assert.rejects(storage.put(key,bytes));assert.equal(bucket.objects.size,0)
 }
 const storage=createArchiveStorage({url:'https://archives.example.workers.dev',secret,fetcher:(url,options)=>worker.fetch(new Request(url,options),env)})
 await storage.put(key,bytes);await storage.put(key,bytes);assert.equal(bucket.objects.size,1);assert.deepEqual(await storage.get(key),bytes)
})
test('operational health refuses a recovery hold despite a fresh verified archive',async t=>{
 const {path,owner}=await fixture(t),directory=join(path,'production'),objects=new Map()
 await provisionSuppression({directory,owner})
 const env={GROWTH_DESK_OWNER:owner,ACQUISITION_SUPPRESSION_ENABLED:'true',ACQUISITION_HOSTINGER_ENABLED:'true',ACQUISITION_HOSTINGER_CONTRACT:'canonical-locator-v1',ACQUISITION_HOSTINGER_WEBHOOK_SECRET:'s'.repeat(64),ACQUISITION_HISTORY_RECONCILED:'true',ACQUISITION_BACKUP_ENABLED:'true',ACQUISITION_BACKUP_PUBLIC_KEY:publicKey}
 const runtime=await createSuppressionRuntime({env,directory,ports:{mailboxReader:async()=>{throw Error('unused')},backup:{storage:{put:async(k,b)=>objects.set(k,b),get:async k=>objects.get(k)}}}})
 // Windows cannot confirm directory fsync. Model the already separately tested
 // POSIX durability capability so this test isolates the recovery-hold decision.
 if(process.platform==='win32')runtime.facade.workflow.store.durability=()=>({directorySynced:true})
 runtime.stop();t.after(()=>runtime.stop());assert.equal((await runtime.backup.run()).verified,true)
 assert.equal((await runtime.health()).healthy,true)
 await runtime.facade.workflow.store.markRecoveryRequired({reconciled:false,reason:'post-checkpoint stops unverified'})
 assert.equal((await runtime.health()).healthy,false)
})
