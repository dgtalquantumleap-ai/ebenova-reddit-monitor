// No provider credentials inherited; only synthetic envelopes and loopback HTTP.
import {spawn} from 'node:child_process'
import {createServer} from 'node:net'
import {mkdtemp,readFile,rm,mkdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomBytes} from 'node:crypto'
import {Webhook} from 'svix'
import assert from 'node:assert/strict'
import {createSuppressionWorkflow,contentHash} from '../lib/email-suppression/workflow.js'
import {createResendAdapter} from '../lib/email-suppression/adapters.js'
import {createSvixVerifier} from '../lib/email-suppression/svix.js'
const root=dirname(dirname(fileURLToPath(import.meta.url))),directory=await mkdtemp(join(tmpdir(),'suppression-hardening-boot-'))
const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r))
const password=randomBytes(32).toString('hex'),origin=`http://127.0.0.1:${port}`,env={...Object.fromEntries(['PATH','SystemRoot','TEMP','TMP','HOME','USERPROFILE'].filter(k=>process.env[k]).map(k=>[k,process.env[k]])),GROWTH_STAGE_MODE:'staging',GROWTH_LOCAL_HTTP:'true',GROWTH_BIND:'127.0.0.1',GROWTH_ORIGIN:origin,GROWTH_ACCESS_PASSWORD:password,GROWTH_DATA_PATH:join(directory,'growth.json'),GROWTH_LIVE_AI_ENABLED:'false',GROWTH_IMAGES_ENABLED:'false',PORT:String(port)}
const broken=process.argv.includes('--broken-ledger')
if(broken){await createSuppressionWorkflow({directory:join(directory,'acquisition-suppression'),owner:'owner@synthetic.test',sender:'info@synthetic.test',storeOptions:{provision:true}});await mkdir(join(directory,'acquisition-suppression.lock'))}
const child=spawn(process.execPath,['growth-staging.js'],{cwd:root,env,stdio:['ignore','pipe','pipe'],windowsHide:true});let stderr='';child.stderr.on('data',d=>stderr+=d)
try{
 await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Boot timeout')),15000);child.once('error',reject);child.once('exit',code=>{clearTimeout(timer);reject(Error('Boot failed '+code+': '+stderr.slice(-1000)))});child.stdout.on('data',d=>{if(d.toString().includes('Draft-only staging ready')){clearTimeout(timer);resolve()}})})
 const before=await readFile(join(directory,'growth.json'),'utf8'),base=origin+'/api/growth/acquisition-suppression/'
 assert.equal((await fetch(base+'state')).status,401)
 const login=await fetch(origin+'/api/growth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({password})}),cookie=login.headers.get('set-cookie').split(';')[0],{csrf}=await login.json()
 const post=async(action,body)=>{const r=await fetch(base+action,{method:'POST',headers:{origin,cookie,'x-csrf-token':csrf,'content-type':'application/json'},body:JSON.stringify(body)});assert.equal(r.status,200);return r.json()}
 if(broken){
  assert.equal((await fetch(base+'state',{headers:{cookie}})).status,503)
  assert.equal((await fetch(origin+'/api/growth/state',{headers:{cookie}})).status,200)
  assert.equal(await readFile(join(directory,'growth.json'),'utf8'),before)
  console.log(JSON.stringify({boot:'actual_staging_entrypoint',brokenSuppressionIsolated:true,existingGrowthReadable:true,originalGrowthStateUnchanged:true,actualEmailsSent:0}))
 }else{
 const expiresAt=new Date(Date.now()+3600000).toISOString(),recipient='buyer@synthetic.test'
 await post('command',{type:'basis',id:'boot-basis',recipient,kind:'express',evidenceRef:'synthetic-permission',expiresAt})
 await post('command',{type:'approval',id:'boot-approval',recipient,basisId:'boot-basis',bodyHash:contentHash('Synthetic body'),subjectHash:contentHash('Synthetic subject'),expiresAt})
 await post('command',{type:'outbound',id:'boot-outbound',recipient,provider:'resend',providerId:'boot-email',messageId:'<boot@synthetic.test>',evidenceRef:'synthetic-prior-outbound'})
 const request={recipient,approvalId:'boot-approval',bodyHash:contentHash('Synthetic body'),subjectHash:contentHash('Synthetic subject')};assert.ok((await post('check',request)).reasons.includes('backup_readiness_unverified'))
 const workflow=await createSuppressionWorkflow({directory:join(directory,'acquisition-suppression'),owner:'owner@synthetic.test',sender:'info@synthetic.test'}),secret='whsec_'+randomBytes(32).toString('base64'),signer=new Webhook(secret),raw=Buffer.from(JSON.stringify({type:'email.bounced',data:{from:'info@synthetic.test',to:[recipient],email_id:'boot-email'}})),stamp=new Date(),headers={id:'msg_boot_1',timestamp:String(Math.floor(stamp.getTime()/1000)),signature:signer.sign('msg_boot_1',stamp,raw)},adapter=createResendAdapter({workflow,verify:createSvixVerifier({secrets:[secret]})})
 await adapter.receive(raw,headers);await adapter.receive(raw,headers)
 const result=await post('check',request),state=await workflow.state({principal:'owner@synthetic.test'})
 assert.equal(result.eligible,false);assert.equal(result.canSend,false);assert.equal(state.receipts.length,1);assert.equal(state.rules.length,1);assert.equal(await readFile(join(directory,'growth.json'),'utf8'),before)
 if(process.platform==='linux')assert.equal(workflow.store.durability().directorySynced,true)
 console.log(JSON.stringify({boot:'actual_staging_entrypoint',signedProviderEnvelopeVerified:true,deduplicated:true,manualCheckBlocked:true,actualEmailsSent:0,originalGrowthStateUnchanged:true,outreachPaused:true,directorySynced:workflow.store.durability().directorySynced}))
 }
}finally{child.kill();if(child.exitCode===null)await new Promise(r=>child.once('exit',r));await rm(directory,{recursive:true,force:true})}
