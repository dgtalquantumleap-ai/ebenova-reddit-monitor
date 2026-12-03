import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createFacebookConnection} from '../lib/growth/facebook-connection.js'
const key='synthetic-meta-token-do-not-use'
const id='1535057569681552',name='Ebenova Front Desk'
const response=(body,status=200)=>new Response(JSON.stringify(body),{status})

test('disconnected connector performs no request and never implies publishing readiness',async()=>{
 let calls=0
 const c=createFacebookConnection({fetchImpl:()=>{calls++}})
 assert.deepEqual(c.status(),{configured:false,identityVerified:false,publishingEnabled:false})
 await assert.rejects(c.check(),/not configured/);assert.equal(calls,0)
})
test('token is sent only to fixed Meta HTTPS endpoint in header and exact identity is verified',async()=>{
 let calls=0
 const c=createFacebookConnection({token:key,fetchImpl:async(url,options)=>{
  calls++;assert.equal(url,'https://graph.facebook.com/v27.0/me?fields=id%2Cname')
  assert.equal(options.method,'GET');assert.equal(options.redirect,'error')
  assert.equal(options.headers.Authorization,'Bearer '+key);assert.ok(options.signal)
  return response({id,name})
 }})
 assert.equal(c.status().identityVerified,false)
 assert.deepEqual(await c.check(),{configured:true,identityVerified:true,publishingEnabled:false,page:{id,name}})
 assert.equal(calls,1);assert.ok(!JSON.stringify(c.status()).includes(key))
})
test('wrong Page ID or name fails closed without alternate Page requests',async()=>{
 for(const page of [{id:'1182972921567439',name},{id,name:'Ebenova Solutions'},{id:Number(id),name}]){
  let calls=0;const c=createFacebookConnection({token:key,fetchImpl:async()=>{calls++;return response(page)}})
  await assert.rejects(c.check(),/Page identity/);assert.equal(calls,1);assert.equal(c.status().identityVerified,false)
 }
})
test('provider and network errors cannot leak a token and invalidate a prior identity check',async()=>{
 let count=0
 const c=createFacebookConnection({token:key,fetchImpl:async()=>++count===1?response({id,name}):response({error:{message:key}},401)})
 await c.check();await assert.rejects(c.check(),e=>e.message==='Facebook connection check failed; review the private Meta grant')
 assert.equal(c.status().identityVerified,false)
 const broken=createFacebookConnection({token:key,fetchImpl:async()=>{throw Error(key)}})
 await assert.rejects(broken.check(),e=>!e.message.includes(key))
})
test('oversized response and concurrent checks fail closed',async()=>{
 const c=createFacebookConnection({token:key,fetchImpl:async()=>new Response('x'.repeat(17000))})
 await assert.rejects(c.check(),/connection check failed/)
 let resolve
 const pending=createFacebookConnection({token:key,fetchImpl:()=>new Promise(r=>resolve=r)})
 const first=pending.check();await assert.rejects(pending.check(),/in progress/)
 resolve(response({id,name}));await first
})
