import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createReadinessSource,createReadinessClient,createReadinessExpressGateway,READINESS_URL} from '../lib/growth/weekly-readiness.js'
import express from 'express'
import {request as httpRequest} from 'node:http'
import {createHash,createHmac,randomUUID} from 'node:crypto'
const secret='a'.repeat(64),at=Date.parse('2026-12-10T12:00:00.000Z'),recipient='owner@salon.example'
const canonical=()=>({healthy:true,recoveryRequired:false,state:{scope:'ebenova-acquisition',sender:'info@ebenova.net',revision:43,rules:[],outbound:[],reviews:[]}})
function pair(extra={}){
 let reads=0,requests=0,snapshot=canonical()
 const source=createReadinessSource({enabled:true,secret,allowedRecipients:[recipient],now:()=>at,readSource:async()=>{reads++;return snapshot},...extra})
 const client=createReadinessClient({enabled:true,secret,allowedRecipients:[recipient],now:()=>at,fetcher:async(url,options)=>{requests++;assert.equal(url,READINESS_URL);assert.equal(options.redirect,'manual');return source(new Request(url,options))}})
 return {client,source,set:x=>snapshot=x,reads:()=>reads,requests:()=>requests}
}
test('signed read-only source distinguishes clear, contacted, suppressed and unknown without returning ledger data',async()=>{
 const p=pair();assert.equal(await p.client.lookup(recipient),'clear')
 let s=canonical();s.state.outbound.push({recipient,id:'private-id',provider:'hostinger',providerId:'10',messageId:'private-message-id'});p.set(s);assert.equal(await p.client.lookup(recipient),'contacted')
 s.state.rules.push({recipient,reason:'opt_out',evidenceRef:'private-reference'});p.set(s);assert.equal(await p.client.lookup(recipient),'suppressed')
 s=canonical();s.state.reviews.push({private:'do not return'});p.set(s);assert.equal(await p.client.lookup(recipient),'unknown')
 s=canonical();s.recoveryRequired=true;p.set(s);assert.equal(await p.client.lookup(recipient),'unknown')
 s=canonical();s.healthy=false;p.set(s);assert.equal(await p.client.lookup(recipient),'unknown')
})
test('disabled/unconfigured/unauthenticated/arbitrary methods and unapproved recipients cannot read the source',async()=>{
 const p=pair();assert.equal((await p.source(new Request(READINESS_URL,{method:'POST',body:'{}'}))).status,401);assert.equal(p.reads(),0)
 for(const url of [READINESS_URL+'?recipient='+recipient,READINESS_URL+'/send'])assert.equal((await p.source(new Request(url))).status,404)
 assert.equal(await p.client.lookup('other@salon.example'),'unknown');assert.equal(p.reads(),0)
 for(const config of [{enabled:false},{secret:''},{allowedRecipients:[]}]){
  const c=createReadinessClient({enabled:true,secret,allowedRecipients:[recipient],fetcher:()=>{throw Error('Must not contact source')},...config});assert.equal(await c.lookup(recipient),'unknown')
 }
})
test('response tampering, redirect, wrong request binding and expired responses always remain unknown',async()=>{
 const p=pair(),base={enabled:true,secret,allowedRecipients:[recipient],now:()=>at}
 for(const kind of ['tamper','redirect','stale','oversize']){
  const client=createReadinessClient({...base,fetcher:async(url,options)=>{
   if(kind==='redirect')return new Response('',{status:302,headers:{location:'https://evil.example/'}})
   if(kind==='oversize')return new Response('x'.repeat(10000))
   const r=await p.source(new Request(url,options)),body=await r.text()
   if(kind==='tamper')return new Response(body.replace('"clear"','"suppressed"'),{headers:r.headers})
   const data=JSON.parse(body);data.requestId='wrong-request';return new Response(JSON.stringify(data),{headers:r.headers})
  }});assert.equal(await client.lookup(recipient),'unknown')
 }
 const stale=createReadinessClient({...base,now:()=>at-120000,fetcher:(url,options)=>p.source(new Request(url,options))});assert.equal(await stale.lookup(recipient),'unknown')
})
test('source exceptions and incomplete or wrong-scope state cannot return clear',async()=>{
 for(const snapshot of [{}, {...canonical(),state:{...canonical().state,scope:'other'}},{...canonical(),state:{...canonical().state,rules:null}},{...canonical(),state:{...canonical().state,rules:[{}]}},{...canonical(),state:{...canonical().state,outbound:[{}]}}]){const p=pair();p.set(snapshot);assert.equal(await p.client.lookup(recipient),'unknown')}
 const p=pair({readSource:async()=>{throw Error('private error')}});assert.equal(await p.client.lookup(recipient),'unknown')
})
test('correctly signed mismatched request ID, recipient or checked time cannot establish readiness',async()=>{
 for(const kind of ['requestId','recipient','checkedAt']){
  const client=createReadinessClient({enabled:true,secret,allowedRecipients:[recipient],now:()=>at,fetcher:async(url,options)=>{
   const input=JSON.parse(options.body),time=new Date(at).toISOString(),data={schema:1,source:'ebenova-acquisition',requestId:input.requestId,recipient,checkedAt:time,revision:43,status:'clear'}
   data[kind]=kind==='requestId'?randomUUID():kind==='recipient'?'different@salon.example':new Date(at-1000).toISOString()
   const body=JSON.stringify(data),hash=createHash('sha256').update(options.body).digest('hex'),sig=createHmac('sha256',Buffer.from(secret,'hex')).update(['response','/integrations/acquisition/readiness',time,hash,body].join('\n')).digest('hex')
   return new Response(body,{headers:{'x-readiness-time':time,'x-readiness-signature':sig}})
  }});assert.equal(await client.lookup(recipient),'unknown')
 }
})
test('the Express deadline includes incomplete body upload and never reads the ledger',async t=>{
 let reads=0;const app=express();app.use('/integrations/acquisition',createReadinessExpressGateway({deadlineMs:50,env:{ACQUISITION_READINESS_ENABLED:'true',ACQUISITION_READINESS_SECRET:secret,ACQUISITION_READINESS_RECIPIENTS:recipient},readSource:()=>{reads++;return canonical()}}))
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)))
 let timer,request
 try{
  const result=new Promise(resolve=>{request=httpRequest({host:'127.0.0.1',port:server.address().port,path:'/integrations/acquisition/readiness',method:'POST',headers:{'content-type':'application/json','content-length':100}},r=>{r.resume();resolve(r.statusCode)});request.on('error',()=>resolve('closed'));request.write('{')})
  const status=await Promise.race([result,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('Upload deadline not enforced')),500))])
  assert.ok(status===503||status==='closed');assert.equal(reads,0)
 }finally{clearTimeout(timer);request?.destroy()}
})
test('production mount is closed by default and authenticated lookup through Express cannot mutate or expose the ledger',async t=>{
 const app=express();let reads=0
 app.use('/integrations/acquisition',createReadinessExpressGateway({env:{ACQUISITION_READINESS_ENABLED:'true',ACQUISITION_READINESS_SECRET:secret,ACQUISITION_READINESS_RECIPIENTS:recipient},readSource:async()=>{reads++;return canonical()}}))
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)))
 const base='http://127.0.0.1:'+server.address().port
 const client=createReadinessClient({enabled:true,secret,allowedRecipients:[recipient],now:Date.now,fetcher:(url,options)=>fetch(base+new URL(url).pathname,options)})
 assert.equal(await client.lookup(recipient),'clear');assert.equal(reads,1)
 const closed=createReadinessExpressGateway({env:{},readSource:()=>{throw Error('Must not read')}}),app2=express();app2.use('/integrations/acquisition',closed)
 const server2=app2.listen(0,'127.0.0.1');await new Promise(r=>server2.once('listening',r));t.after(()=>new Promise(r=>server2.close(r)))
 assert.equal((await fetch('http://127.0.0.1:'+server2.address().port+'/integrations/acquisition/readiness',{method:'POST'})).status,404)
})
