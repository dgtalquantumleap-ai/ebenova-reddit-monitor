import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter, once} from 'node:events'
import {createServer} from 'node:http'
import {mkdtemp, rm, access} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {registerGracefulShutdown} from '../lib/growth/shutdown.js'
import {createBusinessStore} from '../lib/business/store.js'
import {createPilotMail} from '../lib/business/pilot-mail.js'

test('shutdown drains HTTP and durable writes, removes owned locks, and reopens exact state', async t => {
 const directory=await mkdtemp(join(tmpdir(),'insights-shutdown-'))
 t.after(()=>rm(directory,{recursive:true,force:true}))
 const store=await createBusinessStore(directory,{scope:'production'})
 let calls=0
 const mailOptions={directory,scope:'production',origin:'https://ebenova.org',enabled:true,key:'re_synthetic_shutdown_only',isEnrolled:async()=>true,request:async()=>{calls++;return {ok:true,json:async()=>({id:'11111111-1111-4111-8111-111111111111'})}}}
 const mail=await createPilotMail(mailOptions)
 const message={email:'owner@example.invalid',token:'a'.repeat(64),url:'https://ebenova.org/business#token='+'a'.repeat(64)}
 await mail.send(message)
 const mailBefore=await mail.snapshot()
 const workspace=await store.command('owner@example.invalid','workspace',{requestId:'workspace-1',name:'Synthetic restart test'})
 let release
 const gate=new Promise(resolve=>{release=resolve})
 const server=createServer(async(req,res)=>{await gate;await store.command('owner@example.invalid','draft',{requestId:'draft-1',title:'Synthetic',body:'Review this fictional draft.',origin:'owner_note'},workspace.id);res.end('saved')})
 server.listen(0,'127.0.0.1');await once(server,'listening')
 t.after(()=>{release();server.closeAllConnections();server.close()})
 const signals=new EventEmitter(),exits=[],logs=[]
 let closed=0
 const shutdown=registerGracefulShutdown({server,signals,exit:code=>exits.push(code),log:message=>logs.push(message),closeState:async()=>{closed++;await store.close();await mail.close()}})
 const received=once(server,'request')
 const response=fetch('http://127.0.0.1:'+server.address().port)
 await received
 signals.emit('SIGTERM');signals.emit('SIGINT')
 assert.equal(closed,0,'in-flight HTTP must finish before the store closes')
 release();assert.equal(await (await response).text(),'saved')
 assert.equal(await shutdown(),0)
 assert.equal(closed,1);assert.deepEqual(exits,[0]);assert.deepEqual(logs,[])
 assert.equal(server.listening,false)
 for(const name of ['writer.lock','pilot-signin.lock'])await assert.rejects(access(join(directory,name)),{code:'ENOENT'})
 const reopened=await createBusinessStore(directory,{scope:'production'})
 const reopenedMail=await createPilotMail(mailOptions)
 try{
  const saved=await reopened.workspace('owner@example.invalid',workspace.id)
  assert.equal(saved.drafts.length,1);assert.equal(saved.drafts[0].body,'Review this fictional draft.')
  assert.equal(saved.humanApprovalRequired,true);assert.equal(saved.publishingEnabled,false)
  assert.deepEqual(await reopenedMail.snapshot(),mailBefore)
  await reopenedMail.send(message);assert.equal(calls,1,'restart must not duplicate the prior accepted delivery')
 }finally{await reopened.close();await reopenedMail.close()}
})

test('cleanup failure is bounded, logged without sensitive details and exits unsuccessfully',async()=>{
 const signals=new EventEmitter(),exits=[],logs=[]
 const shutdown=registerGracefulShutdown({signals,server:{close:callback=>callback()},closeState:async()=>{throw Error('private detail')},exit:code=>exits.push(code),log:message=>logs.push(message)})
 assert.equal(await shutdown(),1);assert.deepEqual(exits,[1]);assert.equal(logs.length,1);assert.ok(!logs[0].includes('private detail'))
})

test('a blocked drain times out without calling state cleanup or pretending to unlock stores',async()=>{
 let cleanup=0
 const exits=[]
 const shutdown=registerGracefulShutdown({signals:new EventEmitter(),server:{close:()=>{}},closeState:async()=>{cleanup++},timeoutMs:20,exit:code=>exits.push(code),log:()=>{}})
 assert.equal(await shutdown(),1);assert.equal(cleanup,0);assert.deepEqual(exits,[1])
})
