import {z} from 'zod'
import {createHash,createHmac,timingSafeEqual} from 'node:crypto'
import express from 'express'
import {authorize} from './domain.js'
const PATH='/integrations/funnel/observed',hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const Event=z.object({schema:z.literal(1),eventId:z.string().uuid(),journeyId:z.string().uuid(),market:z.enum(['CA','US','unknown']),type:z.enum(['visit','signup_clicked','signup_started','signup_created','validation_failed']),occurredAt:z.string().datetime(),reference:z.string().regex(/^[a-f0-9]{64}$/)}).strict()
const Receipt=z.object({source:z.enum(['website','signup']),event:Event,receivedAt:z.string().datetime()}).strict()
const Alert=z.object({id:z.string().regex(/^[a-f0-9]{64}$/),journeyId:z.string().uuid(),market:z.enum(['CA','US','unknown']),status:z.enum(['pending','reserved','accepted','uncertain','budget_hold']),attempt:z.number().int().min(0).max(1),receipt:z.string().uuid().nullable()}).strict()
const Ledger=z.object({events:z.array(Receipt).max(200),alerts:z.record(z.string(),Alert),attempts:z.number().int().min(0).max(4),alertsPaused:z.boolean()}).strict()
export function validateObservedFunnel(state){
 const audits=state.audit.filter(a=>a.type==='funnel.observed')
 if(state.observedFunnel===undefined){if(audits.length)throw Error('Observed funnel ledger missing');return}
 try{
  const ledger=Ledger.parse(state.observedFunnel),ids=new Set(),markets=new Map();if(JSON.stringify(ledger)!==JSON.stringify(state.observedFunnel)||!audits.length)throw Error('shape')
  audits.forEach((a,i)=>{z.object({type:z.literal('funnel.observed'),revision:z.literal(i+1),at:z.string().datetime(),digest:z.string().regex(/^[a-f0-9]{64}$/)}).strict().parse(a)})
  if(audits.at(-1).digest!==hash(ledger)||Object.values(ledger.alerts).reduce((n,a)=>n+a.attempt,0)!==ledger.attempts)throw Error('digest')
  for(const r of ledger.events){const e=r.event;if(ids.has(e.eventId)||r.source==='website'&&!['visit','signup_clicked'].includes(e.type)||Date.parse(e.occurredAt)>Date.parse(r.receivedAt)+60000||markets.has(e.journeyId)&&markets.get(e.journeyId)!==e.market)throw Error('binding');ids.add(e.eventId);markets.set(e.journeyId,e.market)}
  const expected=new Set(ledger.events.filter(r=>r.event.type==='signup_created').map(r=>hash([r.event.journeyId,'signup_created'])))
  if(expected.size!==Object.keys(ledger.alerts).length)throw Error('alerts')
  for(const [id,a] of Object.entries(ledger.alerts))if(!expected.has(id)||id!==a.id||id!==hash([a.journeyId,'signup_created'])||markets.get(a.journeyId)!==a.market||a.attempt!==Number(['reserved','accepted','uncertain'].includes(a.status))||Boolean(a.receipt)!==(a.status==='accepted'))throw Error('alert')
 }catch{throw Error('Observed funnel integrity failure')}
}
function commit(state,at){state.audit.push({type:'funnel.observed',revision:state.audit.filter(a=>a.type==='funnel.observed').length+1,at,digest:hash(state.observedFunnel)})}
export async function createObservedFunnel({store,now=()=>new Date().toISOString(),send,unsubscribeToken}){
 validateObservedFunnel(await store.read())
 async function dispatch(id){
  if(!send)return
  const job=await store.transact(state=>{validateObservedFunnel(state);const ledger=state.observedFunnel,a=ledger?.alerts[id];if(!a||a.status!=='pending'||ledger.alertsPaused)return null;if(ledger.attempts>=4){a.status='budget_hold';commit(state,now());return null}ledger.attempts++;a.attempt=1;a.status='reserved';commit(state,now());return structuredClone(a)})
  if(!job)return
  let receipt=null;try{receipt=z.string().uuid().parse((await send({id:job.id,market:job.market,kind:'signup'}))?.id)}catch{}
  await store.transact(state=>{validateObservedFunnel(state);const a=state.observedFunnel.alerts[id];if(a.status!=='reserved')throw Error('Alert reservation conflict');a.status=receipt?'accepted':'uncertain';a.receipt=receipt;commit(state,now())})
 }
 return {
  async accept(source,input){const event=Event.parse(input),at=z.string().datetime().parse(now());if(!['website','signup'].includes(source)||source==='website'&&!['visit','signup_clicked'].includes(event.type)||Date.parse(event.occurredAt)>Date.parse(at)+60000)throw Error('Observed source scope invalid')
   const result=await store.transact(state=>{validateObservedFunnel(state);state.observedFunnel??={events:[],alerts:{},attempts:0,alertsPaused:false};const ledger=state.observedFunnel,prior=ledger.events.find(r=>r.event.eventId===event.eventId)
    if(prior){if(prior.source!==source||JSON.stringify(prior.event)!==JSON.stringify(event))throw Error('Observed event conflict');return {duplicate:true}}
    if(ledger.events.length>=200)throw Error('Observed staging capacity reached');if(ledger.events.some(r=>r.event.journeyId===event.journeyId&&r.event.market!==event.market))throw Error('Observed market conflict')
    ledger.events.push({source,event,receivedAt:at});if(event.type==='signup_created'){const id=hash([event.journeyId,event.type]);ledger.alerts[id]??={id,journeyId:event.journeyId,market:event.market,status:'pending',attempt:0,receipt:null}}commit(state,at);return {duplicate:false}
   });if(event.type==='signup_created')await dispatch(hash([event.journeyId,event.type]));return {accepted:true,eventId:event.eventId,environment:'staging',...result}
  },
  async pause(actor,input){authorize(actor);const {token}=z.object({token:z.string().regex(/^[a-f0-9]{64}$/)}).strict().parse(input);if(!/^[a-f0-9]{64}$/.test(unsubscribeToken||'')||!timingSafeEqual(Buffer.from(token,'hex'),Buffer.from(unsubscribeToken,'hex')))throw Error('Alert unsubscribe confirmation invalid');await store.transact(state=>{validateObservedFunnel(state);state.observedFunnel??={events:[],alerts:{},attempts:0,alertsPaused:false};state.observedFunnel.alertsPaused=true;commit(state,now())});return {alertsPaused:true}},
  async flush(){const state=await store.read();validateObservedFunnel(state);for(const a of Object.values(state.observedFunnel?.alerts||{}))if(a.status==='pending')await dispatch(a.id)},
  async list(actor){authorize(actor);const state=await store.read();validateObservedFunnel(state);const events=state.observedFunnel?.events||[],staging={};for(const m of ['CA','US','unknown']){const rows=events.filter(r=>r.event.market===m);staging[m]=Object.fromEntries(Object.entries({visit:'visits',signup_clicked:'signupClicks',signup_started:'signupStarts',signup_created:'accounts',validation_failed:'validationErrors'}).map(([type,label])=>[label,new Set(rows.filter(r=>r.event.type===type).map(r=>r.event.journeyId)).size]))}return {staging,alertsPaused:state.observedFunnel?.alertsPaused||false,alerts:Object.values(state.observedFunnel?.alerts||{}).map(({journeyId,...a})=>a),emailDelivery:send?'configured':'disconnected',live:{connected:false},publishingEnabled:false,humanApprovalRequired:true,outreachPaused:true}}
 }
}
export function signObserved({body,timestamp,source,secret}){if(!/^[a-f0-9]{64}$/.test(secret||'')||!/^\d{10}$/.test(timestamp)||!['website','signup'].includes(source))throw Error('Invalid observed signing scope');return createHmac('sha256',Buffer.from(secret,'hex')).update(`${PATH}\n${source}\n${timestamp}\n${body}`).digest('hex')}
export function observedReceiver({funnel,keys,now=()=>new Date().toISOString()}){
 for(const source of ['website','signup'])if(!/^[a-f0-9]{64}$/.test(keys?.[source]||''))throw Error('Observed credentials missing');if(keys.website===keys.signup)throw Error('Separate source credentials required')
 const router=express.Router();router.post(PATH,express.raw({type:'application/json',limit:'2kb',inflate:false}),async(req,res)=>{const source=req.get('x-funnel-source')||'',timestamp=req.get('x-funnel-time')||'',signature=req.get('x-funnel-signature')||'',age=Date.parse(now())-Number(timestamp)*1000
  if(!['website','signup'].includes(source)||!keys[source]||!/^\d{10}$/.test(timestamp)||!/^[a-f0-9]{64}$/.test(signature)||!Number.isFinite(age)||Math.abs(age)>300000||!Buffer.isBuffer(req.body)||!Buffer.from(req.body.toString('utf8')).equals(req.body))return res.status(401).json({error:'Observed authentication required'})
  const expected=signObserved({source,timestamp,secret:keys[source],body:req.body.toString('utf8')});if(!timingSafeEqual(Buffer.from(signature,'hex'),Buffer.from(expected,'hex')))return res.status(401).json({error:'Observed authentication required'})
  if(Object.keys(req.query).length)return res.status(400).json({error:'Observed request rejected'})
  try{res.json(await funnel.accept(source,JSON.parse(req.body.toString('utf8'))))}catch{res.status(400).json({error:'Observed event rejected'})}
 });router.use((err,req,res,next)=>res.status(400).json({error:'Observed request rejected'}));return router
}
