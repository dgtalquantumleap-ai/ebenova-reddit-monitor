import {z} from 'zod'
import {createHash,createHmac,timingSafeEqual} from 'node:crypto'
import express from 'express'
import {authorize} from './domain.js'

const PATH='/integrations/frontdesk/results',MAX_EVENTS=500
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const workspace=z.string().uuid(),environmentSchema=z.enum(['sandbox','live']),checkout=z.string().regex(/^cs_(?:test|live)_[a-zA-Z0-9]{6,200}$/)
const identity=(workspaceId,checkoutId,environment)=>'fd-'+digest([workspaceId,checkoutId,'checkout_paid',environment])
const Payment=z.object({schema:z.literal(1),eventId:z.string().regex(/^fd-[a-f0-9]{64}$/),workspaceId:workspace,environment:environmentSchema,type:z.literal('checkout_paid'),checkoutId:checkout,observedAt:z.string().datetime()}).strict().superRefine((e,ctx)=>{if(e.eventId!==identity(e.workspaceId,e.checkoutId,e.environment)||!e.checkoutId.startsWith(e.environment==='live'?'cs_live_':'cs_test_'))ctx.addIssue({code:'custom',message:'Invalid result identity or environment'})})
const Signup=z.object({schema:z.literal(2),eventId:z.string().regex(/^fd-[a-f0-9]{64}$/),workspaceId:workspace,environment:z.literal('live'),type:z.literal('signup_observed'),basis:z.literal('existing_workspace'),registeredAt:z.null(),observedAt:z.string().datetime()}).strict().superRefine((e,ctx)=>{if(e.eventId!=='fd-'+digest([e.workspaceId,'signup_observed','live']))ctx.addIssue({code:'custom',message:'Invalid signup identity'})})
const Event=z.union([Payment,Signup])
const Probe=z.object({kind:z.literal('connection_probe'),workspaceId:workspace,environment:environmentSchema,nonce:z.string().uuid()}).strict()
const Receipt=z.object({event:Event,receivedAt:z.string().datetime(),source:z.enum(['frontdesk_signed_sandbox','frontdesk_signed_live'])}).strict()
const Ledger=z.object({workspaceId:workspace,events:z.record(Receipt)}).strict()
const Audit=z.object({type:z.literal('frontdesk.result.accepted'),eventId:z.string(),at:z.string().datetime(),receiptHash:z.string().regex(/^[a-f0-9]{64}$/)}).strict()
const credential=secret=>typeof secret==='string'&&/^[a-f0-9]{64}$/.test(secret)

// This adapter must run beside the authoritative Front Desk Stripe adapter, not on user input.
// It has no provider credential and makes no payment, booking or messaging writes.
export async function checkoutResult({stripe,workspaceId,checkoutId,now=()=>new Date().toISOString()}){
 workspace.parse(workspaceId)
 if(!checkout.safeParse(checkoutId).success||!checkoutId.startsWith('cs_test_'))throw Error('Only sandbox checkout results are supported')
 const paid=await stripe.paidCheckout(checkoutId)
 if(!paid||paid.id!==checkoutId||paid.workspace!==workspaceId||paid.status!=='active')return null
 return Event.parse({schema:1,eventId:identity(workspaceId,checkoutId,'sandbox'),workspaceId,environment:'sandbox',type:'checkout_paid',checkoutId,observedAt:now()})
}

export function validateFrontDeskResults(state){
 const audits=state.audit.filter(a=>a.type==='frontdesk.result.accepted')
 if(state.frontDeskResults===undefined){if(audits.length)throw Error('Invalid Front Desk results: missing ledger');return}
 try{
  const ledger=Ledger.parse(state.frontDeskResults),entries=Object.entries(ledger.events)
  if(JSON.stringify(ledger)!==JSON.stringify(state.frontDeskResults)||entries.length>MAX_EVENTS||audits.length!==entries.length)throw Error('ledger')
  for(const [id,receipt] of entries){
   if(id!==receipt.event.eventId||receipt.event.workspaceId!==ledger.workspaceId||receipt.source!=='frontdesk_signed_'+receipt.event.environment||Date.parse(receipt.event.observedAt)>Date.parse(receipt.receivedAt)+60000)throw Error('receipt')
   const matches=audits.filter(a=>a.eventId===id)
   if(matches.length!==1)throw Error('audit')
   const audit=Audit.parse(matches[0])
   if(audit.at!==receipt.receivedAt||audit.receiptHash!==digest(receipt))throw Error('hash')
  }
 }catch{throw Error('Invalid Front Desk results: restore the canonical ledger and audit')}
}

export async function createFrontDeskResults({store,workspaceId,environment='sandbox',now=()=>new Date().toISOString()}){
 workspace.parse(workspaceId);environmentSchema.parse(environment)
 function checked(state){validateFrontDeskResults(state);if(state.frontDeskResults&&state.frontDeskResults.workspaceId!==workspaceId)throw Error('Front Desk result workspace mismatch');if(Object.values(state.frontDeskResults?.events||{}).some(r=>r.event.environment!==environment))throw Error('Front Desk result environment mismatch')}
 checked(await store.read())
 return {
  async probe(input){const p=Probe.parse(input);if(p.workspaceId!==workspaceId||p.environment!==environment)throw Error('Front Desk probe scope invalid');return {accepted:true,kind:p.kind,environment,nonce:p.nonce}},
  async accept(input){
   const event=Event.parse(input),at=z.string().datetime().parse(now())
   if(event.workspaceId!==workspaceId||event.environment!==environment||Date.parse(event.observedAt)>Date.parse(at)+60000)throw Error('Front Desk result scope or time invalid')
   return store.transact(state=>{
    checked(state)
    state.frontDeskResults??={workspaceId,events:{}}
    const events=state.frontDeskResults.events,previous=events[event.eventId]
    // Retry the saved envelope, not a newly generated observation of the same checkout.
    if(previous){if(JSON.stringify(previous.event)!==JSON.stringify(event))throw Error('Front Desk result content conflict');return {accepted:true,duplicate:true,environment,eventId:event.eventId}}
    if(Object.keys(events).length>=MAX_EVENTS)throw Error('Front Desk result capacity reached')
    const receipt={event,receivedAt:at,source:'frontdesk_signed_'+environment}
    events[event.eventId]=receipt
    state.audit.push({type:'frontdesk.result.accepted',eventId:event.eventId,at,receiptHash:digest(receipt)})
    return {accepted:true,duplicate:false,environment,eventId:event.eventId}
   })
  },
  async list(actor){
   authorize(actor);const state=await store.read();checked(state)
   const events=Object.values(state.frontDeskResults?.events||{})
   const payments=events.filter(r=>r.event.type==='checkout_paid'),signup=events.find(r=>r.event.type==='signup_observed'),paid=payments.some(r=>r.event.environment==='live')
   return {mode:environment==='live'?'internal_live_results':'sandbox_only',sandbox:{checkoutsPaid:payments.filter(r=>r.event.environment==='sandbox').length},live:{connection:environment==='live'?'configured':'not_connected',payments:environment==='live'?payments.filter(r=>r.event.environment==='live').length:null},funnel:{signupsObserved:signup?1:0,firstPaymentsVerified:paid?1:0,status:paid?'first_payment_verified':signup?'awaiting_first_payment':'awaiting_signup_observation',originalSignupAt:null,signupObservedAt:signup?.event.observedAt??null,basis:signup?'existing_workspace':null},revenue:null,attribution:'unattributed',humanApprovalRequired:true,publishingEnabled:false}
  }
 }
}

export function signFrontDeskResult({body,timestamp,secret}){
 if(!credential(secret))throw Error('Invalid Front Desk signing credential')
 if(typeof body!=='string'||!/^\d{10}$/.test(timestamp))throw Error('Invalid signed request')
 return createHmac('sha256',Buffer.from(secret,'hex')).update(`${PATH}\n${timestamp}\n`).update(body).digest('hex')
}

export function createFrontDeskResultHandler({results,enabled=false,secret,now=()=>new Date().toISOString()}){
 if(enabled&&(!credential(secret)||!results))throw Error('Invalid Front Desk receiver credential or results')
 const router=express.Router()
 router.post(PATH,(req,res,next)=>{
  if(!enabled)return res.status(404).json({error:'Not found'})
  if(Object.keys(req.query).length||!req.is('application/json'))return res.status(400).json({error:'Invalid result request'})
  next()
 },express.raw({type:'application/json',limit:'4kb',inflate:false}),async(req,res)=>{
  const timestamp=req.get('x-ebenova-timestamp')||'',signature=req.get('x-ebenova-signature')||''
  const age=Date.parse(now())-Number(timestamp)*1000
  if(!Buffer.isBuffer(req.body)||!Buffer.from(req.body.toString('utf8')).equals(req.body)||!/^\d{10}$/.test(timestamp)||!/^[a-f0-9]{64}$/.test(signature)||!Number.isFinite(age)||Math.abs(age)>300000)return res.status(401).json({error:'Result authentication failed'})
  const expected=signFrontDeskResult({body:req.body.toString('utf8'),timestamp,secret})
  if(!timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(signature,'hex')))return res.status(401).json({error:'Result authentication failed'})
  try{const input=JSON.parse(req.body.toString('utf8'));res.json(await (input?.kind==='connection_probe'?results.probe(input):results.accept(input)))}catch{res.status(400).json({error:'Result rejected'})}
 })
 router.use((error,req,res,next)=>res.status(400).json({error:'Invalid result request'}))
 return router
}
