// Synthetic staging only. No SMTP, provider SDK, fetch or real send callback.
import {z} from 'zod'
import {createHash,createHmac,randomUUID,timingSafeEqual} from 'node:crypto'
const workspace='ebenova-frontdesk'
const uuid=z.string().uuid(),date=z.string().datetime(),ref=z.string().regex(/^[a-zA-Z0-9:._/-]{3,120}$/)
const recipient=z.string().trim().max(254).email().refine(value=>/\.(test|invalid)$/i.test(value.split('@')[1]),'Only synthetic .test/.invalid recipients are allowed')
const reason=z.enum(['hard_bounce','opt_out','ambiguous_opt_out','complaint','provider_suppressed','routing_failure'])
const kind=z.enum(['hard_bounce','complaint','provider_suppressed','routing_failure','delivered'])
const digest=value=>createHash('sha256').update(value).digest('hex')
const normalized=value=>value.trim().toLowerCase()
const Job=z.object({id:uuid,recipient,purpose:z.enum(['marketing','transactional']),approved:z.literal(true),approvalRef:ref,contactBasisRef:ref,approvalExpiresAt:date,version:z.literal(1),status:z.enum(['queued','blocked','uncertain','accepted_simulated']),createdAt:date}).strict()
const Rule=z.object({id:uuid,recipient,reason,scope:z.enum(['marketing','all_mail']),active:z.boolean(),version:z.number().int().positive(),evidenceRef:ref,eventId:uuid.optional(),createdAt:date,releasedAt:date.optional(),releaseEvidenceRef:ref.optional()}).strict()
const Event=z.object({id:uuid,outboundId:uuid,recipient,kind,observedAt:date}).strict()
const Ledger=z.object({schema:z.literal(1),mode:z.literal('simulation_only'),workspace:z.literal(workspace),revision:z.number().int().nonnegative(),outbound:z.array(Job).max(200),rules:z.array(Rule).max(500),events:z.array(z.object({value:Event,hash:z.string().regex(/^[a-f0-9]{64}$/)}).strict()).max(500),acceptances:z.array(z.object({id:uuid,outboundId:uuid,at:date}).strict()).max(200),audit:z.array(z.object({revision:z.number().int().positive(),type:ref,id:uuid,at:date}).strict()).max(2000)}).strict()
const Prepare=Job.omit({id:true,version:true,status:true,createdAt:true}).strict()
const Manual=z.object({recipient,reason,evidenceRef:ref}).strict()
const Dispatch=z.object({id:uuid,version:z.number().int().nonnegative(),scenario:z.enum(['success','timeout_after_accept','reject']).default('success')}).strict()
const Id=z.object({id:uuid}).strict()
const Release=z.object({id:uuid,version:z.number().int().nonnegative(),evidenceRef:ref,acknowledge:z.literal(true)}).strict()
function authorize(actor){if(actor?.workspace!==workspace||actor?.principal!=='internal-operator')throw Error('Not authorized for suppression staging')}
export function emptySuppressionLedger(){return {schema:1,mode:'simulation_only',workspace,revision:0,outbound:[],rules:[],events:[],acceptances:[],audit:[]}}
export function validateSuppressionLedger(input){
 const s=Ledger.parse(input)
 for(const rows of [s.outbound,s.rules,s.acceptances])if(new Set(rows.map(x=>x.id)).size!==rows.length)throw Error('Invalid suppression state: duplicate id')
 if(new Set(s.events.map(x=>x.value.id)).size!==s.events.length||new Set(s.acceptances.map(x=>x.outboundId)).size!==s.acceptances.length)throw Error('Invalid suppression state: duplicate evidence')
 if(s.revision!==s.audit.length||s.audit.some((x,i)=>x.revision!==i+1))throw Error('Invalid suppression state: audit revision')
 const expected=new Map([
  ['suppression.prepared',s.outbound.map(x=>x.id)],
  ['suppression.recorded',s.rules.map(x=>x.id)],
  ['suppression.event',s.events.map(x=>x.value.id)],
  ['suppression.released',s.rules.filter(x=>!x.active).map(x=>x.id)],
  ['suppression.simulated_acceptance',s.acceptances.map(x=>x.outboundId)],
  ['suppression.dispatch_blocked',s.outbound.filter(x=>x.status==='blocked').map(x=>x.id)],
 ])
 for(const [type,ids] of expected){const events=s.audit.filter(x=>x.type===type);if(events.length!==ids.length||new Set(events.map(x=>x.id)).size!==events.length||ids.some(id=>!events.some(x=>x.id===id)))throw Error('Invalid suppression state: audit correlation')}
 if(s.audit.some(x=>!expected.has(x.type)&&(x.type!=='suppression.reconciled'||!s.outbound.some(j=>j.id===x.id&&j.status==='accepted_simulated'))))throw Error('Invalid suppression state: audit type')
 for(const e of s.events){const job=s.outbound.find(x=>x.id===e.value.outboundId);if(!job||normalized(job.recipient)!==normalized(e.value.recipient)||digest(JSON.stringify(e.value))!==e.hash)throw Error('Invalid suppression state: event correlation')}
 for(const e of s.events)if(e.value.kind!=='delivered'&&!s.rules.some(r=>r.eventId===e.value.id))throw Error('Invalid suppression state: missing event rule')
 for(const r of s.rules){
  const expected=['hard_bounce','provider_suppressed'].includes(r.reason)?'all_mail':'marketing'
  if(r.scope!==expected||r.version!==(r.active?1:2)||(!r.active&&(!r.releasedAt||!r.releaseEvidenceRef))||(r.active&&(r.releasedAt||r.releaseEvidenceRef)))throw Error('Invalid suppression state: rule scope or release')
  if(r.eventId&&!s.events.some(e=>e.value.id===r.eventId&&e.value.kind===r.reason&&normalized(e.value.recipient)===normalized(r.recipient)))throw Error('Invalid suppression state: rule evidence')
 }
 for(const a of s.acceptances){const job=s.outbound.find(x=>x.id===a.outboundId);if(!job||!['uncertain','accepted_simulated'].includes(job.status))throw Error('Invalid suppression state: acceptance')}
 for(const job of s.outbound)if(['uncertain','accepted_simulated'].includes(job.status)&&!s.acceptances.some(x=>x.outboundId===job.id))throw Error('Invalid suppression state: missing acceptance')
 return s
}
export function signSimulationEvent(secret,value,at=new Date().toISOString()){
 const body=JSON.stringify(value),timestamp=String(Math.floor(Date.parse(at)/1000))
 return {body,timestamp,signature:createHmac('sha256',secret).update(`${timestamp}.${body}`).digest('hex')}
}
export function createEmailSuppression({store,secret,now=()=>new Date().toISOString(),outreachPaused=true,mode='staging',sendingEnabled=false}){
 if(mode!=='staging')throw Error('Suppression requires explicit staging mode')
 if(sendingEnabled!==false)throw Error('Real sending is prohibited')
 if(typeof outreachPaused!=='boolean'||typeof secret!=='string'||secret.length<32||!store?.read||!store?.transact)throw Error('Invalid suppression staging configuration')
 const audit=(s,type,id)=>{s.revision++;s.audit.push({revision:s.revision,type,id,at:date.parse(now())})}
 const get=(s,id)=>{const job=s.outbound.find(x=>x.id===id);if(!job)throw Error('Unknown synthetic outbound request');return job}
 const rule=(s,value,eventId)=>{
  const existing=s.rules.find(r=>r.evidenceRef===value.evidenceRef&&r.reason===value.reason&&normalized(r.recipient)===normalized(value.recipient))
  if(existing){if(existing.eventId!==eventId)throw Error('Evidence reference conflict');return existing}
  const r={id:randomUUID(),...value,scope:['hard_bounce','provider_suppressed'].includes(value.reason)?'all_mail':'marketing',active:true,version:1,createdAt:date.parse(now()),...(eventId?{eventId}:{})}
  s.rules.push(r);audit(s,'suppression.recorded',r.id);return r
 }
 const decision=(s,job)=>{
  let why=null
  const applicable=s.rules.filter(r=>r.active&&normalized(r.recipient)===normalized(job.recipient)&&(r.scope==='all_mail'||job.purpose==='marketing'))
  why=applicable.find(r=>r.scope==='all_mail')?.reason||applicable[0]?.reason
  if(!why&&Date.parse(job.approvalExpiresAt)<=Date.parse(now()))why='approval_expired'
  if(!why&&job.purpose==='marketing'&&outreachPaused)why='outreach_paused'
  return {id:job.id,eligibleInSimulation:!why,reason:why||'eligible_simulation_only',revision:s.revision,sendingEnabled:false}
 }
 const result=job=>({id:job.id,status:job.status,version:job.version,actualEmailsSent:0,sendingEnabled:false})
 return {
  async list(actor){authorize(actor);const s=await store.read();return {...s,safety:{mode:'simulation_only',sendingEnabled:false,providerIngressEnabled:false,outreachPaused}}},
  async prepare(actor,input){authorize(actor);const value=Prepare.parse(input);if(Date.parse(value.approvalExpiresAt)<=Date.parse(now()))throw Error('Approval expired');return store.transact(s=>{
   const job={...value,id:randomUUID(),version:1,status:'queued',createdAt:date.parse(now())};s.outbound.push(job);audit(s,'suppression.prepared',job.id);return job
  })},
  async record(actor,input){authorize(actor);const value=Manual.parse(input);return store.transact(s=>rule(s,value))},
  async ingest(actor,input){
   authorize(actor)
   const envelope=z.object({body:z.string().max(8192),timestamp:z.string().regex(/^\d{1,12}$/),signature:z.string().regex(/^[a-f0-9]{64}$/)}).strict().parse(input)
   const expected=createHmac('sha256',secret).update(`${envelope.timestamp}.${envelope.body}`).digest('hex')
   if(!timingSafeEqual(Buffer.from(envelope.signature),Buffer.from(expected)))throw Error('Invalid simulation signature')
   if(Math.abs(Date.parse(now())/1000-Number(envelope.timestamp))>300)throw Error('Stale simulation event')
   const value=Event.parse(JSON.parse(envelope.body));if(Date.parse(value.observedAt)>Date.parse(now())+300000)throw Error('Future event')
   return store.transact(s=>{
    const job=s.outbound.find(x=>x.id===value.outboundId)
    if(!job||normalized(job.recipient)!==normalized(value.recipient))throw Error('Event correlation failed')
    const hash=digest(JSON.stringify(value)),old=s.events.find(e=>e.value.id===value.id)
    if(old){if(old.hash!==hash)throw Error('Event identity conflict');return {id:value.id,recorded:true}}
    s.events.push({value,hash});audit(s,'suppression.event',value.id)
    if(value.kind!=='delivered')rule(s,{recipient:value.recipient,reason:value.kind,evidenceRef:'simulation:'+value.id},value.id)
    return {id:value.id,recorded:true}
   })
  },
  async release(actor,input){authorize(actor);const value=Release.parse(input);return store.transact(s=>{
   const r=s.rules.find(x=>x.id===value.id);if(!r||r.version!==value.version||!r.active)throw Error('Suppression version conflict')
   r.active=false;r.version++;r.releasedAt=date.parse(now());r.releaseEvidenceRef=value.evidenceRef;audit(s,'suppression.released',r.id);return r
  })},
  async check(actor,input){authorize(actor);const value=Id.parse(input),s=await store.read();return decision(s,get(s,value.id))},
  async simulateDispatch(actor,input){authorize(actor);const value=Dispatch.parse(input);return store.transact(s=>{
   const job=get(s,value.id);if(job.version!==value.version)throw Error('Outbound version conflict')
   if(job.status!=='queued')return result(job)
   const d=decision(s,job)
   if(!d.eligibleInSimulation||value.scenario==='reject'){job.status='blocked';audit(s,'suppression.dispatch_blocked',job.id);return {...result(job),reason:d.reason}}
   // Atomic simulated provider receipt, not an external network transaction.
   s.acceptances.push({id:randomUUID(),outboundId:job.id,at:date.parse(now())})
   job.status=value.scenario==='timeout_after_accept'?'uncertain':'accepted_simulated'
   audit(s,'suppression.simulated_acceptance',job.id);return result(job)
  })},
  async reconcile(actor,input){authorize(actor);const value=Id.parse(input);return store.transact(s=>{
   const job=get(s,value.id);if(job.status==='uncertain'){if(!s.acceptances.some(x=>x.outboundId===job.id))throw Error('Acceptance unavailable');job.status='accepted_simulated';audit(s,'suppression.reconciled',job.id)}return result(job)
  })},
 }
}
