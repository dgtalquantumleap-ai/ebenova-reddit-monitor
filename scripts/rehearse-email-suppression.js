// Boots the actual staging entry point with disposable synthetic state. This
// script has no provider credentials and sends HTTP only to its loopback child.
import {spawn} from 'node:child_process'
import {createServer} from 'node:net'
import {mkdtemp,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomBytes} from 'node:crypto'
import assert from 'node:assert/strict'

const root=dirname(dirname(fileURLToPath(import.meta.url)))
const directory=await mkdtemp(join(tmpdir(),'suppression-boot-'))
const probe=createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));const port=probe.address().port;await new Promise(resolve=>probe.close(resolve))
const password=randomBytes(32).toString('hex'),origin=`http://127.0.0.1:${port}`
const env={...Object.fromEntries(['PATH','SystemRoot','TEMP','TMP','HOME','USERPROFILE'].filter(k=>process.env[k]).map(k=>[k,process.env[k]])),GROWTH_STAGE_MODE:'staging',GROWTH_LOCAL_HTTP:'true',GROWTH_BIND:'127.0.0.1',GROWTH_ORIGIN:origin,GROWTH_ACCESS_PASSWORD:password,GROWTH_DATA_PATH:join(directory,'growth.json'),GROWTH_LIVE_AI_ENABLED:'false',GROWTH_IMAGES_ENABLED:'false',PORT:String(port)}
const child=spawn(process.execPath,['growth-staging.js'],{cwd:root,env,stdio:['ignore','pipe','pipe'],windowsHide:true})
try{
 await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Staging boot timed out')),15000)
  child.once('error',reject);child.once('exit',code=>{clearTimeout(timer);reject(Error('Staging exited before ready: '+code))})
  child.stdout.on('data',chunk=>{if(chunk.toString().includes('Draft-only staging ready')){clearTimeout(timer);resolve()}})
 })
 const health=await (await fetch(origin+'/health')).json();assert.equal(health.distributionEnabled,false)
 const login=await fetch(origin+'/api/growth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({password})});assert.equal(login.status,200)
 const cookie=login.headers.get('set-cookie').split(';')[0],{csrf}=await login.json()
 const request=async(action,body)=>{const response=await fetch(origin+'/api/growth/email-suppression/'+action,{method:'POST',headers:{origin,cookie,'x-csrf-token':csrf,'content-type':'application/json'},body:JSON.stringify(body)});assert.equal(response.status,200);return response.json()}
 const read=async()=>{const r=await fetch(origin+'/api/growth/email-suppression/state',{headers:{cookie}});assert.equal(r.status,200);return r.json()}
 const original=await readFile(join(directory,'growth.json'),'utf8')
 const job=await request('prepare',{recipient:'rehearsal@example.test',purpose:'marketing',approved:true,approvalRef:'approval-boot-001',contactBasisRef:'basis-boot-001',approvalExpiresAt:new Date(Date.now()+3600000).toISOString()})
 await request('record',{recipient:job.recipient,reason:'opt_out',evidenceRef:'manual-boot-optout'})
 const blocked=await request('simulateDispatch',{id:job.id,version:1});assert.equal(blocked.status,'blocked');assert.equal(blocked.actualEmailsSent,0)
 const state=await read();assert.equal(state.safety.sendingEnabled,false);assert.equal(state.safety.outreachPaused,true);assert.equal(state.acceptances.length,0)
 assert.equal(await readFile(join(directory,'growth.json'),'utf8'),original)
 console.log(JSON.stringify({boot:'actual_staging_entrypoint',authenticated:true,syntheticRules:state.rules.length,blocked:blocked.status,actualEmailsSent:0,sendingEnabled:false,outreachPaused:true,originalGrowthStateUnchanged:true}))
}finally{child.kill();await new Promise(resolve=>{if(child.exitCode!==null)return resolve();child.once('exit',resolve)})}
