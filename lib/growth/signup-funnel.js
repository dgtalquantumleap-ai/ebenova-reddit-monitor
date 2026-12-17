import {z} from 'zod'
import {createHash,createHmac,randomUUID,timingSafeEqual} from 'node:crypto'
import express from 'express'
import {authorize} from './domain.js'
import {createFunnelSources} from './signup-funnel-sources.js'
const PATH='/integrations/signup-funnel/staging'
const sources={visit:'browser_fixture',signup_clicked:'browser_fixture',signup_started:'browser_fixture',signup_created:'account_fixture',payment_succeeded:'stripe_fixture',activation_completed:'provisioner_fixture',validation_failed:'account_fixture',checkout_failed:'stripe_fixture',activation_failed:'provisioner_fixture'}
const stages={visit:'visits',signup_clicked:'signupClicks',signup_started:'signupStarts',signup_created:'accounts',payment_succeeded:'payments',activation_completed:'activations'}
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const Event=z.object({schema:z.literal(1),eventId:z.string().uuid(),journeyId:z.string().uuid(),market:z.enum(['CA','US']),mode:z.literal('synthetic'),type:z.enum(Object.keys(sources)),source:z.enum([...new Set(Object.values(sources))]),reference:z.string().uuid(),occurredAt:z.string().datetime()}).strict().refine(e=>sources[e.type]===e.source,'Source cannot assert this stage')
const Command=z.object({requestId:z.string().uuid(),market:z.enum(['CA','US']),scenario:z.enum(['success','validation_failure','checkout_failure','activation_failure','abandoned']),acknowledge:z.literal(true)}).strict()
const Receipt=z.object({event:Event,receivedAt:z.string().datetime()}).strict()
const Request=z.object({input:Command,journeyId:z.string().uuid(),eventIds:z.array(z.string().uuid()).min(1).max(7)}).strict()
const Ledger=z.object({events:z.array(Receipt).max(500),requests:z.record(z.string().uuid(),Request)}).strict()
const Audit=z.object({type:z.enum(['signup_funnel.accepted','signup_funnel.rehearsed']),id:z.string().uuid(),at:z.string().datetime(),digest:z.string().regex(/^[a-f0-9]{64}$/)}).strict()
const alertKind=type=>({signup_created:'signup',payment_succeeded:'paid',activation_completed:'activated',validation_failed:'blocked',checkout_failed:'blocked',activation_failed:'blocked'})[type]
function alerts(ledger){
 const unique=new Map()
 for(const {event:e,receivedAt} of ledger.events){const kind=alertKind(e.type),id=hash([e.journeyId,e.type]);if(kind&&!unique.has(id))unique.set(id,{id,market:e.market,kind,stage:e.type,status:'simulated',at:receivedAt})}
 return [...unique.values()]
}
export function validateSignupFunnel(state){
 const audits=state.audit.filter(a=>a.type?.startsWith('signup_funnel.'))
 if(state.signupFunnel===undefined){if(audits.length)throw Error('Invalid signup funnel: missing ledger');return}
 try{
  const ledger=Ledger.parse(state.signupFunnel),ids=new Set(),markets=new Map()
  if(JSON.stringify(ledger)!==JSON.stringify(state.signupFunnel)||Object.keys(ledger.requests).length>20||audits.length!==ledger.events.length+Object.keys(ledger.requests).length)throw Error('shape')
  const matches=(type,id,value,at)=>{const found=audits.filter(a=>a.type===type&&a.id===id);if(found.length!==1)throw Error('audit');const a=Audit.parse(found[0]);if(a.digest!==hash(value)||a.at!==at)throw Error('integrity')}
  for(const receipt of ledger.events){const e=receipt.event;if(ids.has(e.eventId)||Date.parse(e.occurredAt)>Date.parse(receipt.receivedAt)+60000||markets.has(e.journeyId)&&markets.get(e.journeyId)!==e.market)throw Error('binding');ids.add(e.eventId);markets.set(e.journeyId,e.market);matches('signup_funnel.accepted',e.eventId,receipt,receipt.receivedAt)}
  for(const [id,r] of Object.entries(ledger.requests)){if(id!==r.input.requestId||new Set(r.eventIds).size!==r.eventIds.length||r.eventIds.some(eid=>!ledger.events.some(r2=>r2.event.eventId===eid&&r2.event.journeyId===r.journeyId&&r2.event.market===r.input.market)))throw Error('request');matches('signup_funnel.rehearsed',id,r,ledger.events.find(e=>e.event.eventId===r.eventIds.at(-1)).receivedAt)}
 }catch{throw Error('Invalid signup funnel: restore canonical ledger and audit')}
}
function append(state,event,at){
 event=Event.parse(event)
 state.signupFunnel??={events:[],requests:{}}
 const ledger=state.signupFunnel,prior=ledger.events.find(r=>r.event.eventId===event.eventId)
 if(prior){if(JSON.stringify(prior.event)!==JSON.stringify(event))throw Error('Funnel event conflict');return {duplicate:true}}
 if(ledger.events.length>=500)throw Error('Funnel capacity reached')
 if(ledger.events.some(r=>r.event.journeyId===event.journeyId&&r.event.market!==event.market))throw Error('Funnel journey market conflict')
 const receipt={event,receivedAt:at};ledger.events.push(receipt);state.audit.push({type:'signup_funnel.accepted',id:event.eventId,at,digest:hash(receipt)})
 return {duplicate:false}
}
export async function createSignupFunnel({store,now=()=>new Date().toISOString()}){
 validateSignupFunnel(await store.read())
 return {
  async accept(input){const event=Event.parse(input),at=z.string().datetime().parse(now());if(Date.parse(event.occurredAt)>Date.parse(at)+60000)throw Error('Invalid funnel time');return store.transact(state=>{validateSignupFunnel(state);return append(state,event,at)})},
  async rehearse(actor,input){authorize(actor);const command=Command.parse(input),at=z.string().datetime().parse(now())
   return store.transact(async state=>{
    validateSignupFunnel(state);state.signupFunnel??={events:[],requests:{}};const ledger=state.signupFunnel,prior=ledger.requests[command.requestId]
    if(prior){if(JSON.stringify(prior.input)!==JSON.stringify(command))throw Error('Funnel rehearsal conflict');return {journeyId:prior.journeyId,duplicate:true}}
    if(Object.keys(ledger.requests).length>=20)throw Error('Funnel rehearsal capacity reached')
    const sequence=['visit'],journeyId=randomUUID(),eventIds=[]
    if(command.scenario!=='abandoned')sequence.push('signup_clicked','signup_started',command.scenario==='validation_failure'?'validation_failed':'signup_created')
    if(['success','checkout_failure','activation_failure'].includes(command.scenario))sequence.push(command.scenario==='checkout_failure'?'checkout_failed':'payment_succeeded')
    if(['success','activation_failure'].includes(command.scenario))sequence.push(command.scenario==='activation_failure'?'activation_failed':'activation_completed')
    for(const type of sequence){
     const identity={eventId:randomUUID(),journeyId,market:command.market,reference:randomUUID()},record={id:identity.reference,journeyId,market:command.market,mode:'test',observedAt:at,verified:true,status:type==='payment_succeeded'?'paid':'active',numbers:[{id:randomUUID(),active:true}],receptionistActive:true},reader={read:async()=>record}
     const adapters=createFunnelSources({accounts:reader,stripe:reader,provisioning:reader,now:()=>at,emit:async e=>{append(state,e,at);eventIds.push(e.eventId)}})
     if(['visit','signup_clicked','signup_started'].includes(type))await adapters.browser({...identity,type,consent:true})
     else if(type==='signup_created')await adapters.account(identity)
     else if(type==='payment_succeeded')await adapters.payment(identity)
     else if(type==='activation_completed')await adapters.activation(identity)
     else{append(state,{schema:1,...identity,mode:'synthetic',type,source:sources[type],occurredAt:at},at);eventIds.push(identity.eventId)}
    }
    const request={input:command,journeyId,eventIds};ledger.requests[command.requestId]=request;state.audit.push({type:'signup_funnel.rehearsed',id:command.requestId,at,digest:hash(request)})
    return {journeyId,duplicate:false}
   })
  },
  async list(actor){authorize(actor);const state=await store.read();validateSignupFunnel(state);const ledger=state.signupFunnel||{events:[],requests:{}},markets={},dropoff={}
   for(const market of ['CA','US']){const rows=ledger.events.filter(r=>r.event.market===market),sets={};for(const [type,label]of Object.entries(stages))sets[label]=new Set(rows.filter(r=>r.event.type===type).map(r=>r.event.journeyId));markets[market]=Object.fromEntries(Object.entries(sets).map(([k,v])=>[k,v.size]));markets[market].errors=new Set(rows.filter(r=>r.event.type.endsWith('_failed')).map(r=>r.event.journeyId)).size;dropoff[market]={notStarted:[...sets.visits].filter(id=>!sets.signupStarts.has(id)).length,notPaid:[...sets.accounts].filter(id=>!sets.payments.has(id)).length,notActivated:[...sets.payments].filter(id=>!sets.activations.has(id)).length}}
   return {mode:'synthetic_only',markets,dropoff,alerts:alerts(ledger),live:{connected:false,visitors:null,signups:null,payments:null,activations:null},emailDelivery:'disconnected',humanApprovalRequired:true,publishingEnabled:false,outreachPaused:true,remainingRehearsals:20-Object.keys(ledger.requests).length}
  }
 }
}
export function signFunnelEvent({secret,body,timestamp}){if(!/^[a-f0-9]{64}$/.test(secret||'')||!/^\d{10}$/.test(timestamp)||typeof body!=='string')throw Error('Invalid funnel signature input');return createHmac('sha256',Buffer.from(secret,'hex')).update(`${PATH}\n${timestamp}\n${body}`).digest('hex')}
export function createFunnelReceiver({funnel,secret,now=()=>new Date().toISOString()}){
 if(!funnel||!/^[a-f0-9]{64}$/.test(secret||''))throw Error('Funnel receiver requires dedicated staging authentication')
 const router=express.Router();router.post(PATH,express.raw({type:'application/json',limit:'4kb',inflate:false}),async(req,res)=>{
  const timestamp=req.get('x-funnel-time')||'',signature=req.get('x-funnel-signature')||'',age=Date.parse(now())-Number(timestamp)*1000
  if(!Buffer.isBuffer(req.body)||!Buffer.from(req.body.toString('utf8')).equals(req.body)||!/^\d{10}$/.test(timestamp)||!/^[a-f0-9]{64}$/.test(signature)||!Number.isFinite(age)||Math.abs(age)>300000)return res.status(401).json({error:'Funnel authentication required'})
  if(!timingSafeEqual(Buffer.from(signature,'hex'),Buffer.from(signFunnelEvent({secret,body:req.body.toString('utf8'),timestamp}),'hex')))return res.status(401).json({error:'Funnel authentication required'})
  if(Object.keys(req.query).length)return res.status(400).json({error:'Funnel query overrides rejected'})
  try{res.json(await funnel.accept(JSON.parse(req.body.toString('utf8'))))}catch{res.status(400).json({error:'Funnel event rejected'})}
 });router.use((error,req,res,next)=>res.status(400).json({error:'Invalid funnel request'}));return router
}
