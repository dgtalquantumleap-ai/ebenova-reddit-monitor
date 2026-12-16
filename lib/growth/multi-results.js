import {z} from 'zod'
import {createHash,createHmac,timingSafeEqual} from 'node:crypto'
import express from 'express'

const PATH='/integrations/frontdesk/workspaces',MAX_RECEIPTS=128
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const countrySchema=z.enum(['CA','US']),environmentSchema=z.enum(['sandbox','live']),id=z.string().uuid(),slug=z.string().regex(/^[a-z][a-z0-9-]{2,63}$/)
const Mapping=z.object({id,country:countrySchema,environment:environmentSchema,tenantId:slug}).strict()
const Enrollment=Mapping.extend({label:z.string().min(3).max(80),readers:z.array(slug).min(1).max(32)}).strict()
const identity=e=>'fd3-'+hash([e.country,e.environment,e.enrollmentId,e.workspaceId,e.type])
const Event=z.object({schema:z.literal(3),eventId:z.string().regex(/^fd3-[a-f0-9]{64}$/),country:countrySchema,environment:environmentSchema,enrollmentId:id,workspaceId:id,type:z.enum(['signup_registered','first_payment_verified']),occurredAt:z.string().datetime(),checkoutId:z.string().regex(/^cs_(?:test|live)_[a-zA-Z0-9]{6,200}$/).nullable()}).strict().superRefine((e,ctx)=>{
 if(e.eventId!==identity(e)||(e.type==='signup_registered'?e.checkoutId!==null:!e.checkoutId?.startsWith(e.environment==='sandbox'?'cs_test_':'cs_live_')))ctx.addIssue({code:'custom',message:'Invalid event identity'})
})
const Receipt=z.object({event:Event,receivedAt:z.string().datetime(),mappingHash:z.string().regex(/^[a-f0-9]{64}$/)}).strict()
const Ledger=z.object({schema:z.literal(1),mappings:z.array(Mapping).max(64),bindings:z.record(id),receipts:z.array(Receipt).max(MAX_RECEIPTS)}).strict()
const Audit=z.object({type:z.literal('frontdesk.multi.accepted'),eventId:z.string(),at:z.string().datetime(),receiptHash:z.string().regex(/^[a-f0-9]{64}$/)}).strict()
const mapping=e=>({id:e.id,country:e.country,environment:e.environment,tenantId:e.tenantId})

export function validateMultiResults(state){
 const audits=state.audit.filter(a=>a.type==='frontdesk.multi.accepted')
 if(state.multiFrontDeskResults===undefined){if(audits.length)throw Error('Invalid multi-workspace results');return}
 try{
  const ledger=Ledger.parse(state.multiFrontDeskResults)
  if(JSON.stringify(ledger)!==JSON.stringify(state.multiFrontDeskResults)||audits.length!==ledger.receipts.length||new Set(ledger.mappings.map(e=>e.id)).size!==ledger.mappings.length)throw Error('ledger')
  const seen=new Set(),bindings={}
  for(const r of ledger.receipts){
   const e=r.event,m=ledger.mappings.find(m=>m.id===e.enrollmentId),matching=audits.filter(a=>a.eventId===e.eventId)
   if(!m||m.country!==e.country||m.environment!==e.environment||r.mappingHash!==hash(m)||Date.parse(e.occurredAt)>Date.parse(r.receivedAt)+60000||seen.has(e.eventId)||matching.length!==1)throw Error('receipt')
   if(bindings[m.id]&&bindings[m.id]!==e.workspaceId)throw Error('binding')
   if(Object.entries(bindings).some(([other,w])=>other!==m.id&&w===e.workspaceId&&ledger.mappings.find(x=>x.id===other).country===e.country))throw Error('binding')
   bindings[m.id]=e.workspaceId;seen.add(e.eventId)
   const a=Audit.parse(matching[0]);if(a.at!==r.receivedAt||a.receiptHash!==hash(r))throw Error('audit')
  }
  if(Object.keys(bindings).length!==Object.keys(ledger.bindings).length||Object.keys(bindings).some(k=>bindings[k]!==ledger.bindings[k]))throw Error('bindings')
 }catch{throw Error('Invalid multi-workspace results; restore canonical ledger and audit')}
}

export async function createMultiResults({store,enrollments,now=()=>new Date().toISOString()}){
 const configs=z.array(Enrollment).min(1).max(64).parse(enrollments),mappings=configs.map(mapping)
 if(new Set(configs.map(e=>e.id)).size!==configs.length)throw Error('Duplicate enrollment')
 function checked(state){validateMultiResults(state);for(const old of state.multiFrontDeskResults?.mappings||[]){const current=mappings.find(m=>m.id===old.id);if(JSON.stringify(old)!==JSON.stringify(current))throw Error('Enrollment mapping changed')}}
 checked(await store.read())
 return {
  async accept(input){
   const e=Event.parse(input),m=mappings.find(m=>m.id===e.enrollmentId),receivedAt=z.string().datetime().parse(now())
   if(!m||m.country!==e.country||m.environment!==e.environment||Date.parse(e.occurredAt)>Date.parse(receivedAt)+60000)throw Error('Enrollment scope invalid')
   return store.transact(state=>{
    checked(state);state.multiFrontDeskResults??={schema:1,mappings,bindings:{},receipts:[]}
    const ledger=state.multiFrontDeskResults
    for(const m of mappings)if(!ledger.mappings.some(x=>x.id===m.id))ledger.mappings.push(m)
    const bound=ledger.bindings[m.id]
    if(bound&&bound!==e.workspaceId)throw Error('Enrollment binding conflict')
    if(Object.entries(ledger.bindings).some(([other,w])=>other!==m.id&&w===e.workspaceId&&ledger.mappings.find(x=>x.id===other).country===e.country))throw Error('Workspace binding conflict')
    const old=ledger.receipts.find(r=>r.event.eventId===e.eventId)
    const receipt={accepted:true,eventId:e.eventId,enrollmentId:e.enrollmentId,country:e.country,environment:e.environment}
    if(old){if(JSON.stringify(old.event)!==JSON.stringify(e))throw Error('Event content conflict');return {...receipt,duplicate:true}}
    if(ledger.receipts.length>=MAX_RECEIPTS)throw Error('Result capacity reached')
    ledger.bindings[m.id]=e.workspaceId
    const record={event:e,receivedAt,mappingHash:hash(m)};ledger.receipts.push(record)
    state.audit.push({type:'frontdesk.multi.accepted',eventId:e.eventId,at:receivedAt,receiptHash:hash(record)})
    return {...receipt,duplicate:false}
   })
  },
  async view(input){
   const actor=z.object({principal:slug,tenantId:slug}).strict().parse(input),mine=configs.filter(e=>e.tenantId===actor.tenantId&&e.readers.includes(actor.principal))
   if(!mine.length)throw Error('Result access denied')
   const state=await store.read();checked(state)
   return {businesses:mine.map(m=>{const events=(state.multiFrontDeskResults?.receipts||[]).filter(r=>r.event.enrollmentId===m.id).map(r=>r.event),signup=events.find(e=>e.type==='signup_registered'),paid=events.find(e=>e.type==='first_payment_verified');return {label:m.label,country:m.country,signups:signup?1:0,firstPayments:paid?1:0,registeredAt:signup?.occurredAt??null,firstPaymentAt:paid?.occurredAt??null,status:paid?'first_payment_verified':signup?'awaiting_first_payment':'awaiting_signup'}}),synthetic:mine.every(m=>m.environment==='sandbox'),revenue:null,attribution:'unattributed',humanApprovalRequired:true,publishingEnabled:false}
  }
 }
}

export function signMultiResult({body,country,timestamp,secret}){
 countrySchema.parse(country)
 if(typeof secret!=='string'||!/^[a-f0-9]{64}$/.test(secret)||typeof body!=='string'||!/^\d{10}$/.test(timestamp))throw Error('Invalid result signature inputs')
 return createHmac('sha256',Buffer.from(secret,'hex')).update(PATH+'\n'+country+'\n'+timestamp+'\n'+body).digest('hex')
}
export function createMultiResultsRouter({results,keys,authenticate,enabled=false,ingestionEnabled=enabled,now=()=>new Date().toISOString()}){
 if(enabled&&(!results||typeof authenticate!=='function'||(ingestionEnabled&&(!keys||!['CA','US'].every(c=>/^[a-f0-9]{64}$/.test(keys[c]||''))||keys.CA===keys.US))))throw Error('Separate source keys and authenticated reads required')
 const router=express.Router()
 router.post(PATH,(req,res,next)=>{if(!enabled||!ingestionEnabled)return res.sendStatus(404);if(Object.keys(req.query).length||!req.is('application/json'))return res.sendStatus(400);next()},express.raw({type:'application/json',limit:'4kb',inflate:false}),async(req,res)=>{
  const country=req.get('x-ebenova-source'),timestamp=req.get('x-ebenova-timestamp')||'',signature=req.get('x-ebenova-signature')||'',age=Date.parse(now())-Number(timestamp)*1000
  if(!['CA','US'].includes(country)||!Buffer.isBuffer(req.body)||!Buffer.from(req.body.toString('utf8')).equals(req.body)||!/^\d{10}$/.test(timestamp)||!/^[a-f0-9]{64}$/.test(signature)||!Number.isFinite(age)||Math.abs(age)>300000)return res.sendStatus(401)
  const expected=signMultiResult({body:req.body.toString('utf8'),country,timestamp,secret:keys[country]})
  if(!timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(signature,'hex')))return res.sendStatus(401)
  try{const event=JSON.parse(req.body.toString('utf8'));if(event.country!==country)throw Error('Source mismatch');res.set('Cache-Control','no-store').json(await results.accept(event))}catch{res.status(400).json({error:'Result rejected'})}
 })
 router.get('/api/growth/workspace-results',async(req,res)=>{
  if(!enabled)return res.sendStatus(404);if(Object.keys(req.query).length)return res.sendStatus(400)
  let actor;try{actor=await authenticate(req)}catch{}if(!actor)return res.sendStatus(401)
  try{res.set('Cache-Control','no-store').json(await results.view(actor))}catch{res.status(403).json({error:'Result access denied'})}
 })
 router.use((error,req,res,next)=>res.status(400).json({error:'Invalid result request'}))
 return router
}
