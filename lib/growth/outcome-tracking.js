import {z} from 'zod'
import {createHash,randomUUID} from 'node:crypto'
import approval from '../../docs/approvals/2026-12-03-pilot-drafts.json' with {type:'json'}
import {authorize} from './domain.js'
import {campaignProfileSnapshot} from './campaign-profiles.js'

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const requestId=z.string().regex(/^[a-zA-Z0-9-]{8,80}$/),syntheticId=z.string().regex(/^syn-[a-z0-9-]{4,75}$/)
const sourceHash=z.string().regex(/^[a-f0-9]{64}$/)
const Create=z.object({requestId,profileId:z.literal('ebenova'),proposalIndex:z.number().int().min(0).max(2),sourceHash,acknowledge:z.literal(true)}).strict()
const Snapshot=z.object({index:z.number().int().min(0).max(2),title:z.string().min(8).max(160),caption:z.string().min(8).max(1800),visualBrief:z.string().min(8).max(300),altText:z.string().min(8).max(300),sourceHash}).strict()
const Campaign=z.object({id:z.string().uuid(),requestId,profileId:z.literal('ebenova'),proposalIndex:z.number().int().min(0).max(2),profileVersion:z.number().int().min(0),snapshot:Snapshot,createdAt:z.string().datetime(),principal:z.literal('internal-operator'),mode:z.literal('synthetic_only')}).strict()
export const OUTCOME_TYPES=['interest_reported','enquiry_received','demo_requested','signup_created','payment_succeeded','activation_completed','appointment_confirmed','work_completed']
const Event=z.object({schema:z.literal(1),eventId:syntheticId,campaignId:z.string().uuid(),journeyId:syntheticId,subjectId:syntheticId,type:z.enum(OUTCOME_TYPES),occurredAt:z.string().datetime(),amountMinor:z.number().int().positive().max(10000000).optional(),currency:z.enum(['CAD','USD']).optional()}).strict().superRefine((e,ctx)=>{
 if(e.type==='payment_succeeded'?(e.amountMinor===undefined||e.currency===undefined):(e.amountMinor!==undefined||e.currency!==undefined))ctx.addIssue({code:'custom',message:'Monetary fields belong only to payment_succeeded'})
})
const Receipt=z.object({event:Event,receivedAt:z.string().datetime(),principal:z.literal('internal-operator'),source:z.literal('synthetic_fixture')}).strict()
const Alias=z.object({canonicalEventId:syntheticId,eventHash:sourceHash,receivedAt:z.string().datetime(),principal:z.literal('internal-operator'),source:z.literal('synthetic_fixture')}).strict()
const Command=z.object({id:z.string().uuid(),acknowledge:z.literal(true)}).strict()
function approvedProposal(index){
 if(approval.schema!==1||approval.publishingApproved!==false||approval.productionReleaseApproved!==false||approval.editsInvalidateApproval!==true)throw Error('Tracking approval unavailable')
 const profile=approval.profiles.find(p=>p.id==='ebenova'),proposal=profile?.proposals.find(p=>p.index===index)
 if(!proposal)throw Error('Tracking approved snapshot unavailable')
 return {version:profile.version,snapshot:Snapshot.parse(proposal)}
}
function ensure(state){state.outcomeTracking??={campaigns:{},events:{},aliases:{}};return state.outcomeTracking}
const semantic=e=>{const {eventId,...rest}=e;return JSON.stringify(rest)}
function addFixture(state,value,principal,at){
 const ledger=ensure(state),event=Event.parse(value),campaign=ledger.campaigns[event.campaignId]
 if(!campaign)throw Error('Tracking campaign unavailable')
 const old=Object.hasOwn(ledger.events,event.eventId)?ledger.events[event.eventId]:null
 if(old){if(JSON.stringify(old.event)!==JSON.stringify(event))throw Error('Tracking event conflict');return}
 const alias=Object.hasOwn(ledger.aliases,event.eventId)?ledger.aliases[event.eventId]:null
 if(alias){if(alias.eventHash!==hash(event))throw Error('Tracking delivery conflict');return}
 if(Date.parse(at)<Date.parse(campaign.createdAt)||Date.parse(event.occurredAt)<Date.parse(campaign.createdAt)||Date.parse(event.occurredAt)>Date.parse(at)+60000)throw Error('Tracking event time invalid')
 for(const r of Object.values(ledger.events)){
  if(r.event.journeyId===event.journeyId&&r.event.campaignId!==event.campaignId)throw Error('Tracking journey correlation conflict')
  if(r.event.type===event.type&&r.event.subjectId===event.subjectId){
   if(semantic(r.event)!==semantic(event))throw Error('Tracking subject correlation conflict')
   if(Date.parse(at)<Date.parse(r.receivedAt))throw Error('Tracking event time invalid')
   if(Object.keys(ledger.events).length+Object.keys(ledger.aliases).length>=500)throw Error('Tracking event limit reached')
   const delivery={canonicalEventId:r.event.eventId,eventHash:hash(event),receivedAt:at,principal,source:'synthetic_fixture'}
   ledger.aliases[event.eventId]=delivery;state.audit.push({type:'tracking.delivery.deduplicated',eventId:event.eventId,at,deliveryHash:hash(delivery)});return
  }
 }
 if(Object.keys(ledger.events).length+Object.keys(ledger.aliases).length>=500)throw Error('Tracking event limit reached')
 const receipt={event,receivedAt:at,principal,source:'synthetic_fixture'};ledger.events[event.eventId]=receipt
 state.audit.push({type:'tracking.event.recorded',eventId:event.eventId,at,receiptHash:hash(receipt)})
}
function summarize(state){
 const ledger=state.outcomeTracking||{campaigns:{},events:{}},events=Object.values(ledger.events).map(r=>r.event)
 const totals=records=>({events:records.length,stages:Object.fromEntries(OUTCOME_TYPES.map(type=>[type,new Set(records.filter(e=>e.type===type).map(e=>e.journeyId)).size])),grossMinor:{CAD:records.filter(e=>e.type==='payment_succeeded'&&e.currency==='CAD').reduce((n,e)=>n+e.amountMinor,0),USD:records.filter(e=>e.type==='payment_succeeded'&&e.currency==='USD').reduce((n,e)=>n+e.amountMinor,0)}})
 return {mode:'synthetic_only',humanApprovalRequired:true,publishingEnabled:false,liveConnected:false,
  approvedProposals:[0,1,2].map(index=>{const p=approvedProposal(index);return {index,title:p.snapshot.title,sourceHash:p.snapshot.sourceHash}}),
  campaigns:Object.values(ledger.campaigns).map(c=>({...c,synthetic:totals(events.filter(e=>e.campaignId===c.id))})),synthetic:totals(events),
  real:{connection:'not_connected',interest:null,enquiries:null,demos:null,signups:null,payments:null,activations:null,appointments:null,completedWork:null,revenue:null},
  notice:'Synthetic rehearsal only. Counts are distinct synthetic journeys by stage; gross amounts are separated by currency and exclude refunds, fees and taxes. Correlation does not prove marketing caused a sale. No live provider is connected.',
 }
}
export function validateOutcomeTrackingState(state){
 const audit=state.audit.filter(e=>['tracking.campaign.created','tracking.event.recorded','tracking.delivery.deduplicated'].includes(e.type))
 if(state.outcomeTracking===undefined){if(audit.length)throw Error('Invalid tracking state: missing ledger');return}
 try{
  const parsed=z.object({campaigns:z.record(Campaign),events:z.record(Receipt),aliases:z.record(Alias)}).strict().parse(state.outcomeTracking)
  if(JSON.stringify(parsed)!==JSON.stringify(state.outcomeTracking)||Object.keys(parsed.campaigns).length>10||Object.keys(parsed.events).length+Object.keys(parsed.aliases).length>500)throw Error()
  const requests=new Set(),subjects=new Set(),journeys=new Map();let count=0
  for(const [id,c]of Object.entries(parsed.campaigns)){
   const p=approvedProposal(c.proposalIndex)
   if(id!==c.id||requests.has(c.requestId)||c.profileVersion!==p.version||JSON.stringify(c.snapshot)!==JSON.stringify(p.snapshot))throw Error()
   requests.add(c.requestId)
   if(audit.filter(e=>e.type==='tracking.campaign.created'&&e.id===id&&e.at===c.createdAt&&e.campaignHash===hash(c)).length!==1)throw Error()
   count++
  }
  for(const [id,r]of Object.entries(parsed.events)){
   const e=r.event,c=parsed.campaigns[e.campaignId],key=e.type+'/'+e.subjectId
   if(id!==e.eventId||!c||subjects.has(key)||Date.parse(e.occurredAt)<Date.parse(c.createdAt)||Date.parse(e.occurredAt)>Date.parse(r.receivedAt)+60000||Date.parse(r.receivedAt)<Date.parse(c.createdAt)||(journeys.has(e.journeyId)&&journeys.get(e.journeyId)!==e.campaignId))throw Error()
   subjects.add(key);journeys.set(e.journeyId,e.campaignId)
   if(audit.filter(a=>a.type==='tracking.event.recorded'&&a.eventId===id&&a.at===r.receivedAt&&a.receiptHash===hash(r)).length!==1)throw Error()
   count++
  }
  for(const [id,a]of Object.entries(parsed.aliases)){
   syntheticId.parse(id);const receipt=parsed.events[a.canonicalEventId]
   if(Object.hasOwn(parsed.events,id)||!receipt||a.eventHash!==hash({...receipt.event,eventId:id})||Date.parse(a.receivedAt)<Date.parse(receipt.receivedAt))throw Error()
   if(audit.filter(e=>e.type==='tracking.delivery.deduplicated'&&e.eventId===id&&e.at===a.receivedAt&&e.deliveryHash===hash(a)).length!==1)throw Error()
   count++
  }
  if(count!==audit.length)throw Error()
 }catch{throw Error('Invalid tracking state: ledger or audit mismatch')}
}
export function createOutcomeTracking({store,now=()=>new Date().toISOString()}){
 return {
  async list(actor){authorize(actor);const state=await store.read();validateOutcomeTrackingState(state);return summarize(state)},
  async create(actor,value){
   authorize(actor);const input=Create.parse(value)
   return store.transact(state=>{
    validateOutcomeTrackingState(state);const ledger=ensure(state),old=Object.values(ledger.campaigns).find(c=>c.requestId===input.requestId)
    if(old){if(old.proposalIndex!==input.proposalIndex||old.snapshot.sourceHash!==input.sourceHash)throw Error('Tracking campaign request conflict');return old}
    const profile=campaignProfileSnapshot(state,'ebenova'),p=approvedProposal(input.proposalIndex),current=profile.proposals[input.proposalIndex]
    if(current.sourceHash!==input.sourceHash||input.sourceHash!==p.snapshot.sourceHash||profile.version!==p.version)throw Error('Tracking content approval changed; review the exact draft again')
    if(Object.keys(ledger.campaigns).length>=10)throw Error('Tracking campaign limit reached')
    const campaign={id:randomUUID(),requestId:input.requestId,profileId:'ebenova',proposalIndex:input.proposalIndex,profileVersion:p.version,snapshot:structuredClone(p.snapshot),createdAt:now(),principal:actor.principal,mode:'synthetic_only'}
    ledger.campaigns[campaign.id]=campaign;state.audit.push({type:'tracking.campaign.created',id:campaign.id,at:campaign.createdAt,campaignHash:hash(campaign)});return campaign
   })
  },
  async recordFixture(actor,value){authorize(actor);const input=Event.parse(value);return store.transact(state=>{validateOutcomeTrackingState(state);addFixture(state,input,actor.principal,now());return summarize(state)})},
  async rehearse(actor,value){
   authorize(actor);const input=Command.parse(value)
   return store.transact(state=>{
    validateOutcomeTrackingState(state);const campaign=state.outcomeTracking?.campaigns[input.id]
    if(!campaign)throw Error('Tracking campaign unavailable')
    for(const type of OUTCOME_TYPES){const suffix=type.replaceAll('_','-');addFixture(state,{schema:1,eventId:'syn-'+campaign.id+'-'+suffix,campaignId:campaign.id,journeyId:'syn-'+campaign.id+'-journey',subjectId:'syn-'+campaign.id+'-'+suffix,type,occurredAt:campaign.createdAt,...(type==='payment_succeeded'?{amountMinor:39900,currency:'CAD'}:{})},actor.principal,now())}
    return summarize(state)
   })
  },
 }
}
