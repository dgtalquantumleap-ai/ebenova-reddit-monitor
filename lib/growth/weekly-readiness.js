// Disconnected read-only bridge. No mailbox/provider credential, sender or writer.
import {createHash,createHmac,randomUUID,timingSafeEqual} from 'node:crypto'
import {z} from 'zod'
import express from 'express'
export const READINESS_URL='https://ebenova.org/integrations/acquisition/readiness'
const PATH='/integrations/acquisition/readiness',email=z.string().email().max(254).transform(v=>v.toLowerCase())
const RequestData=z.object({schema:z.literal(1),requestId:z.string().uuid(),recipient:email}).strict()
const Result=z.object({schema:z.literal(1),source:z.literal('ebenova-acquisition'),requestId:z.string().uuid(),recipient:email,checkedAt:z.string().datetime(),revision:z.number().int().nonnegative(),status:z.enum(['clear','suppressed','contacted','unknown'])}).strict()
const validSecret=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
const digest=value=>createHash('sha256').update(value).digest('hex')
const signature=(secret,kind,time,requestHash,body)=>createHmac('sha256',Buffer.from(secret,'hex')).update([kind,PATH,time,requestHash,body].join('\n')).digest('hex')
const equal=(a,b)=>typeof a==='string'&&/^[a-f0-9]{64}$/.test(a)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'))
function allowlist(values){try{if(!Array.isArray(values)||values.length<1||values.length>25)return null;return new Set(values.map(value=>email.parse(value)))}catch{return null}}
function wait(promise,signal){
 return new Promise((resolve,reject)=>{
  const abort=()=>reject(Error('Readiness deadline'));if(signal.aborted)return abort()
  signal.addEventListener('abort',abort,{once:true});Promise.resolve(promise).then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort))
 })
}
async function readBounded(response,signal){
 if(!response.body)throw Error('Missing readiness body')
 const reader=response.body.getReader(),parts=[];let size=0
 try{for(;;){const r=await wait(reader.read(),signal);if(r.done)break;size+=r.value.length;if(size>2048)throw Error('Readiness response limit');parts.push(Buffer.from(r.value))}return Buffer.concat(parts).toString('utf8')}
 finally{reader.cancel().catch(()=>{})}
}
const fail=status=>Response.json({error:'Readiness unavailable'},{status,headers:{'cache-control':'no-store'}})
function statusFor(snapshot,recipient){
 const s=snapshot?.state
 if(s?.scope!=='ebenova-acquisition'||s.sender!=='info@ebenova.net'||!Number.isSafeInteger(s.revision)||s.revision<0||!Array.isArray(s.rules)||!Array.isArray(s.outbound)||!Array.isArray(s.reviews))return {status:'unknown',revision:0}
 const reasons=['opt_out','complaint','permanent','temporary','ambiguous','provider_suppressed']
 if(s.rules.some(r=>!email.safeParse(r?.recipient).success||!reasons.includes(r.reason))||s.outbound.some(r=>!email.safeParse(r?.recipient).success||typeof r.id!=='string'||typeof r.providerId!=='string'||typeof r.messageId!=='string'||!['hostinger','resend'].includes(r.provider)))return {status:'unknown',revision:0}
 const revision=s.revision
 if(s.rules.some(r=>r.recipient?.toLowerCase()===recipient))return {status:'suppressed',revision}
 if(snapshot.healthy!==true||snapshot.recoveryRequired!==false||s.reviews.length)return {status:'unknown',revision}
 if(s.outbound.some(r=>r.recipient?.toLowerCase()===recipient))return {status:'contacted',revision}
 return {status:'clear',revision}
}
export function createReadinessSource({enabled=false,secret,allowedRecipients=[],readSource,now=Date.now}){
 const allowed=allowlist(allowedRecipients),ready=enabled&&validSecret(secret)&&!!allowed&&typeof readSource==='function'
 let window=0,count=0
 return async request=>{
  const url=new URL(request.url)
  if(url.pathname!==PATH||url.search||request.method!=='POST')return fail(404)
  if(!ready)return fail(503)
  const time=request.headers.get('x-readiness-time')||'',sig=request.headers.get('x-readiness-signature')||''
  if(!Number.isFinite(Date.parse(time))||Math.abs(now()-Date.parse(time))>60000||!/^[a-f0-9]{64}$/.test(sig))return fail(401)
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return fail(400)
  const deadline=AbortSignal.any([request.signal,AbortSignal.timeout(5000)])
  try{
   const body=await readBounded(request,deadline),hash=digest(body)
   if(!equal(sig,signature(secret,'request',time,hash,body)))return fail(401)
   if(Math.abs(now()-Date.parse(time))>60000)return fail(401)
   const input=RequestData.parse(JSON.parse(body));if(!allowed.has(input.recipient))return fail(403)
   if(now()-window>60000){window=now();count=0}if(++count>30)return fail(429)
   const snapshot=await wait(readSource(),deadline),result=Result.parse({schema:1,source:'ebenova-acquisition',requestId:input.requestId,recipient:input.recipient,checkedAt:new Date(now()).toISOString(),...statusFor(snapshot,input.recipient)})
   const raw=JSON.stringify(result),at=result.checkedAt
   return new Response(raw,{headers:{'content-type':'application/json','cache-control':'no-store','x-readiness-time':at,'x-readiness-signature':signature(secret,'response',at,hash,raw)}})
  }catch{return fail(503)}
 }
}
export function createReadinessClient({enabled=false,secret,allowedRecipients=[],fetcher=fetch,now=Date.now}){
 const allowed=allowlist(allowedRecipients),ready=enabled&&validSecret(secret)&&!!allowed
 return {configured:!!ready,async lookup(value){
  let recipient;try{recipient=email.parse(value)}catch{return 'unknown'}
  if(!ready||!allowed.has(recipient))return 'unknown'
  const input={schema:1,requestId:randomUUID(),recipient},body=JSON.stringify(input),hash=digest(body),time=new Date(now()).toISOString(),deadline=AbortSignal.timeout(5000)
  try{
   const response=await wait(fetcher(READINESS_URL,{method:'POST',headers:{'content-type':'application/json','x-readiness-time':time,'x-readiness-signature':signature(secret,'request',time,hash,body)},body,redirect:'manual',signal:deadline}),deadline)
   if(response.status!==200){response.body?.cancel().catch(()=>{});return 'unknown'}
   const raw=await readBounded(response,deadline),at=response.headers.get('x-readiness-time')||''
   if(!Number.isFinite(Date.parse(at))||Math.abs(now()-Date.parse(at))>60000||!equal(response.headers.get('x-readiness-signature'),signature(secret,'response',at,hash,raw)))return 'unknown'
   const result=Result.parse(JSON.parse(raw))
   if(result.recipient!==recipient||result.requestId!==input.requestId||result.checkedAt!==at)return 'unknown'
   return result.status
  }catch{return 'unknown'}
 }}
}

// Mount only inside the existing production acquisition router after approval.
// With its flag absent/off, it adds no usable read access.
export function createReadinessExpressGateway({env,readSource,deadlineMs=5000}){
 if(!Number.isInteger(deadlineMs)||deadlineMs<1||deadlineMs>5000)throw Error('Readiness deadline configuration')
 const router=express.Router(),enabled=env.ACQUISITION_READINESS_ENABLED==='true'
 const source=createReadinessSource({enabled,secret:env.ACQUISITION_READINESS_SECRET,allowedRecipients:(env.ACQUISITION_READINESS_RECIPIENTS||'').split(',').map(x=>x.trim()).filter(Boolean),readSource})
 router.all('/readiness',(req,res,next)=>{
  if(!enabled)return res.status(404).set('Cache-Control','no-store').json({error:'Readiness unavailable'})
  const controller=new AbortController(),abort=()=>controller.abort()
  const timer=setTimeout(()=>{abort();if(!res.headersSent)res.status(503).set('Cache-Control','no-store').json({error:'Readiness unavailable'});else res.destroy()},deadlineMs)
  const cleanup=()=>{clearTimeout(timer);abort();req.removeListener('aborted',abort);res.removeListener('finish',cleanup);res.removeListener('close',cleanup);if(!req.complete)req.destroy()}
  req.once('aborted',abort);res.once('finish',cleanup);res.once('close',cleanup);res.locals.weeklyReadinessSignal=controller.signal;next()
 },express.raw({type:'application/json',limit:'2kb',inflate:false}),async(req,res)=>{
  if(res.writableEnded)return
  try{
   const request=new Request('https://ebenova.org'+req.originalUrl,{method:req.method,signal:res.locals.weeklyReadinessSignal,headers:{'content-type':req.get('content-type')||'','x-readiness-time':req.get('x-readiness-time')||'','x-readiness-signature':req.get('x-readiness-signature')||''},...(req.method==='POST'&&Buffer.isBuffer(req.body)?{body:req.body}:{})})
   const response=await source(request);if(res.writableEnded)return;res.status(response.status)
   for(const name of ['content-type','cache-control','x-readiness-time','x-readiness-signature'])if(response.headers.has(name))res.set(name,response.headers.get(name))
   res.send(await response.text())
  }catch{if(!res.headersSent)res.status(503).set('Cache-Control','no-store').json({error:'Readiness unavailable'})}
 })
 router.use((error,req,res,next)=>{if(!res.headersSent)res.status(400).set('Cache-Control','no-store').json({error:'Readiness unavailable'})})
 return router
}
