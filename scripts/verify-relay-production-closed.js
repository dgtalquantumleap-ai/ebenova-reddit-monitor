// Offline acceptance smoke: actual API entrypoint, no inherited provider keys.
import {spawn} from 'node:child_process'
import {createServer} from 'node:net'
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,dirname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const root=dirname(dirname(fileURLToPath(import.meta.url))),dir=await mkdtemp(join(tmpdir(),'closed-relay-api-'))
const guard=join(dir,'offline-guard.mjs'),trace=join(dir,'trace.jsonl')
await writeFile(guard,`import {appendFileSync} from 'node:fs';
globalThis.fetch=async(input,options={})=>{
 const url=new URL(typeof input==='string'?input:input.url||String(input));
 const body=options.body??(input instanceof Request?await input.clone().text():'');
 let command;try{command=JSON.parse(String(body))}catch{}
 const pipeline=Array.isArray(command)&&Array.isArray(command[0]);
 const commands=pipeline?command:[command];
 const ping=url.origin==='https://redis.synthetic.test'&&commands.length===1&&Array.isArray(commands[0])&&commands[0].length===1&&String(commands[0][0]).toLowerCase()==='ping';
 appendFileSync(${JSON.stringify(trace)},JSON.stringify({syntheticRedisPing:ping})+'\\n');
 if(!ping)throw Error('External transport denied in offline smoke');
 return Response.json(pipeline?[{result:'PONG'}]:{result:'PONG'});
};`)
const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r))
const env={...Object.fromEntries(['PATH','SystemRoot','TEMP','TMP','HOME','USERPROFILE'].filter(k=>process.env[k]).map(k=>[k,process.env[k]])),PORT:String(port),NODE_ENV:'test',UPSTASH_REDIS_REST_URL:'https://redis.synthetic.test',UPSTASH_REDIS_REST_TOKEN:'synthetic-test-only',RESEND_API_KEY:'re_synthetic_never_send',GROQ_API_KEY:'synthetic-test-only',GROWTH_DESK_ENABLED:'false',ACQUISITION_SUPPRESSION_ENABLED:'false',ACQUISITION_HOSTINGER_ENABLED:'false',ACQUISITION_BACKUP_ENABLED:'false',ACQUISITION_HISTORY_RECONCILED:'false'}
const child=spawn(process.execPath,['--import',pathToFileURL(guard).href,join(root,'api-server.js')],{cwd:dir,env,stdio:['ignore','pipe','pipe'],windowsHide:true})
let log='';for(const stream of [child.stdout,child.stderr])stream.on('data',x=>{log=(log+x).slice(-16000)})
const origin='http://127.0.0.1:'+port
try{
 let ready
 for(let i=0;i<100;i++){
  if(child.exitCode!==null)throw Error('API exited before readiness')
  try{ready=await fetch(origin+'/',{signal:AbortSignal.timeout(500)});await ready.arrayBuffer();if(ready.ok)break}catch{}
  await new Promise(r=>setTimeout(r,100))
 }
 assert.equal(ready?.status,200)
 const health=await fetch(origin+'/health',{signal:AbortSignal.timeout(5000)})
 assert.equal(health.status,200);assert.equal((await health.json()).redis,'connected')
 const home=await fetch(origin+'/');assert.equal(home.status,200);await home.arrayBuffer()
 const state=await fetch(origin+'/api/growth/acquisition-suppression/state');assert.equal(state.status,503);const stateBody=await state.json();assert.equal(stateBody.canSend,false)
 const readiness=await fetch(origin+'/health/acquisition-suppression');assert.equal(readiness.status,503);assert.equal((await readiness.json()).healthy,false);assert.equal(readiness.headers.get('cache-control'),'no-store')
 const notifications=await fetch(origin+'/integrations/acquisition/providers/hostinger',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({event:'message.received',data:{messageId:'<synthetic@invalid.test>'}})});assert.equal(notifications.status,503);assert.equal((await notifications.json()).canSend,false)
 const calls=(await readFile(trace,'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse)
 assert.ok(calls.length>0);assert.ok(calls.every(x=>x.syntheticRedisPing===true))
 console.log(JSON.stringify({actualEntrypoint:'api-server.js',booted:true,homepage:200,health:200,suppressionClosed:503,sourceClosed:503,booleanReadiness:503,externalNetwork:'synthetic Redis ping intercepted only',emailsSent:0,providerCredentialsInherited:false}))
}catch(error){console.error('Closed production smoke failed:',error.message);console.error(log);process.exitCode=1}
finally{
 child.kill('SIGTERM');await new Promise(r=>child.exitCode!==null?r():child.once('exit',r))
 await rm(dir,{recursive:true,force:true})
}
