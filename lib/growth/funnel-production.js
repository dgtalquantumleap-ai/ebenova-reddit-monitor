import express from 'express'
import {z} from 'zod'
import {createHmac,timingSafeEqual} from 'node:crypto'
import {authorize} from './domain.js'
import {openFunnelStorage,provisionFunnelStorage,DAY} from './funnel-production-store.js'
import {productionFunnelEmail} from './funnel-production-email.js'
export {provisionFunnelStorage}
export const FUNNEL_PATH='/integrations/funnel/v1'
const sources=['website','canada','us'],native=['signup_started','validation_failed','signup_created','internal_validation'],web=['visit','signup_clicked'];
const Event=z.object({schema:z.literal(1),environment:z.literal('production'),eventId:z.string().uuid(),journeyId:z.string().uuid(),market:z.enum(['CA','US','unknown']),businessCountry:z.enum(['CA','US']).nullable(),type:z.enum([...web,...native]),occurredAt:z.string().datetime(),reference:z.string().regex(/^[a-f0-9]{64}$/)}).strict()
export function signProductionFunnel({source,secret,timestamp,body}){if(!sources.includes(source)||!/^[a-f0-9]{64}$/.test(secret||'')||!/^\d{10}$/.test(timestamp))throw Error('Funnel signing scope invalid');return createHmac('sha256',Buffer.from(secret,'hex')).update(`ebenova-funnel-v1\nproduction\n${source}\n${timestamp}\n${body}`).digest('hex')}
export async function createProductionFunnel({env,directory,now=Date.now,request=fetch,onAttentionVerification=r=>console.info('[funnel] Attention verification',JSON.stringify(r))}){
 const router=express.Router();if(env.GROWTH_FUNNEL_PRODUCTION_INGEST_ENABLED!=='true'){router.all(FUNNEL_PATH,(_req,res)=>res.sendStatus(404));return {enabled:false,router,close(){}}}
 const scope=z.enum(['internal','all']).parse(env.GROWTH_FUNNEL_PRODUCTION_SCOPE)
 const enrollments=scope==='internal'?z.array(z.object({source:z.enum(['canada','us']),reference:z.string().regex(/^[a-f0-9]{64}$/)}).strict()).min(1).max(2).parse(JSON.parse(env.GROWTH_FUNNEL_PRODUCTION_INTERNAL_ENROLLMENTS||'null')):null
 const allowed=enrollments?new Set(enrollments.map(e=>e.source+':'+e.reference)):null;if(allowed&&allowed.size!==enrollments.length)throw Error('Duplicate internal enrollment')
 const activeSources=enrollments?[...new Set(enrollments.map(e=>e.source))]:sources
 const keys=Object.fromEntries(activeSources.map(s=>[s,env['GROWTH_FUNNEL_PRODUCTION_'+s.toUpperCase()+'_SECRET']]));if(Object.values(keys).some(k=>!/^[a-f0-9]{64}$/.test(k||''))||new Set(Object.values(keys)).size!==activeSources.length)throw Error('Separate production source credentials required');
 const send=productionFunnelEmail(env,request),storage=await openFunnelStorage(directory);let closed=false,timer;const active=new Set();
 const verifyAfter=env.GROWTH_FUNNEL_ATTENTION_ENABLED==='true'&&scope==='all'?env.GROWTH_FUNNEL_ATTENTION_VERIFY_AFTER:null
 const verification=()=>{try{return storage.verifyAttention(verifyAfter,now())}catch{return {status:'unavailable'}}}
 let verificationReported=verifyAfter?['verified','linkage_limited','expired','recovery_limited'].includes(verification().status):true
 const observe=()=>{if(verificationReported||!verifyAfter)return;try{const receipt=verification();if(['verified','linkage_limited'].includes(receipt.status)){verificationReported=true;onAttentionVerification(receipt)}}catch{console.error('[funnel] Attention verification unavailable')}}
 const dispatch=async id=>{if(!send||!id)return;const job=storage.reserve(id,now());if(!job)return;let receipt=null;try{receipt=await send(job)}catch{console.error('[funnel] Signup alert outcome uncertain; held for review')}storage.finish(id,receipt)};
 const accept=async(source,input)=>{if(closed)throw Error('Funnel unavailable');const e=Event.parse(input),age=now()-Date.parse(e.occurredAt);if(!sources.includes(source)||!(source==='website'?web:native).includes(e.type)||source==='website'&&e.businessCountry!==null||age>7*DAY||age< -60000||scope==='all'&&e.type==='internal_validation'||allowed&&(!allowed.has(source+':'+e.reference)||e.type!=='internal_validation'))throw Error('Funnel event rejected');const result=storage.accept(source,e,now());if(!result.duplicate&&e.type==='signup_created')observe();const delivery=dispatch(result.job);active.add(delivery);try{await delivery}finally{active.delete(delivery)}return {accepted:true,eventId:e.eventId,environment:'production',duplicate:result.duplicate}};
 router.post(FUNNEL_PATH,express.raw({type:'application/json',limit:'2kb',inflate:false}),async(req,res)=>{
  const source=req.get('x-funnel-source')||'',timestamp=req.get('x-funnel-time')||'',signature=req.get('x-funnel-signature')||'';const age=now()-Number(timestamp)*1000;
  if(!sources.includes(source)||!keys[source]||!/^\d{10}$/.test(timestamp)||!Number.isFinite(age)||Math.abs(age)>300000||!/^[a-f0-9]{64}$/.test(signature)||!Buffer.isBuffer(req.body)||!Buffer.from(req.body.toString('utf8')).equals(req.body))return res.sendStatus(401);
  const expected=signProductionFunnel({source,timestamp,body:req.body.toString('utf8'),secret:keys[source]});if(!timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(signature,'hex')))return res.sendStatus(401);
  if(Object.keys(req.query).length)return res.sendStatus(400);try{res.json(await accept(source,JSON.parse(req.body.toString('utf8'))))}catch(e){res.status(/conflict/.test(e.message)?409:/budget/.test(e.message)?429:400).json({error:'Funnel event rejected'})}
 });router.use((err,req,res,next)=>req.path===FUNNEL_PATH?res.status(400).json({error:'Funnel event rejected'}):next(err));
 const expire=async()=>storage.expire(now());const maintain=()=>{if(closed)return;const delay=DAY-now()%DAY;timer=setTimeout(()=>{try{storage.expire(now())}catch{console.error('[funnel] Retention unavailable')}maintain()},delay);timer.unref()};
 try{await expire();maintain()}catch(e){storage.close();throw e}
 return {enabled:true,router,accept,expire,health(){const s=storage.summary();return {healthy:!closed&&!s.recoveryHold&&!s.email.uncertain&&!s.email.held}},readOwnerState:async actor=>{
  authorize(actor);let attention
  if(env.GROWTH_FUNNEL_ATTENTION_ENABLED==='true'&&scope==='all'){
   try{attention=storage.attention(now())}catch{attention={status:'unavailable',items:[],total:null,inProgress:null}}
  }
  return {...storage.summary(),trackingScope:scope,emailDispatchEnabled:!!send,...(attention?{attention}:{}),...(verifyAfter?{attentionVerification:verification()}:{}),humanApprovalRequired:true,publishingEnabled:false,outreachPaused:true}
 },pause:async(actor,token)=>{authorize(actor);const expected=env.GROWTH_FUNNEL_PRODUCTION_UNSUBSCRIBE_TOKEN;if(!/^[a-f0-9]{64}$/.test(token||'')||!/^[a-f0-9]{64}$/.test(expected||'')||!timingSafeEqual(Buffer.from(token,'hex'),Buffer.from(expected,'hex')))throw Error('Funnel stop confirmation invalid');storage.pause();return {paused:true}},snapshot:async()=>storage.snapshot(),async close(){if(!closed){closed=true;clearTimeout(timer);await Promise.allSettled([...active]);storage.close()}}}
}

