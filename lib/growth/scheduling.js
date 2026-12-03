// This module has no network transport, Meta token or real publishing path.
// The durable provider ledger is a simulator, not evidence of live Meta delivery.
import {z} from 'zod'
import {createHash,randomUUID} from 'node:crypto'
import {authorize} from './domain.js'
import {socialPackage} from './social-package.js'
import {renderSocialGraphic} from './image-template.js'
import {FACEBOOK_PAGE} from './facebook-connection.js'
const hash=value=>createHash('sha256').update(value).digest('hex')
const digest=z.string().regex(/^[a-f0-9]{64}$/),id=z.string().uuid(),date=z.string().datetime()
const page=z.object({id:z.literal(FACEBOOK_PAGE.id),name:z.literal(FACEBOOK_PAGE.name)}).strict()
const approval=z.object({principal:z.literal('internal-operator'),at:date,scheduledFor:date,hash:digest}).strict()
const Job=z.object({id,mode:z.literal('simulation_only'),page,packId:id,index:z.number().int().min(0).max(2),sourceHash:digest,caption:z.string().min(8).max(6000),altText:z.string().min(8).max(500),image:z.string().max(2800000),imageHash:digest,snapshotHash:digest,createdAt:date,revision:z.number().int().positive(),status:z.enum(['awaiting_approval','approved','submitting','scheduled','published_simulated','cancelling','cancelled','uncertain','failed']),approval:approval.optional(),postId:z.string().regex(/^sim_[a-f0-9-]{36}$/).optional(),verifiedAt:date.optional(),lastError:z.string().max(150).optional()}).strict()
const Record=z.object({jobId:id,page,caption:z.string(),altText:z.string(),imageHash:digest,scheduledFor:date,postId:z.string(),creates:z.literal(1),status:z.enum(['scheduled','published_simulated','cancelled'])}).strict()
const Command=z.object({id,revision:z.number().int().positive()}).strict()
const snapshot=j=>({page:j.page,packId:j.packId,index:j.index,sourceHash:j.sourceHash,caption:j.caption,altText:j.altText,imageHash:j.imageHash})
const approvalHash=j=>hash(JSON.stringify({snapshotHash:j.snapshotHash,scheduledFor:j.approval.scheduledFor}))
const output=j=>{const {image,...publicJob}=j;return publicJob}
function assertImage(j){
 const bytes=Buffer.from(j.image,'base64')
 if(bytes.length>2097152||bytes.length<24||bytes.toString('base64')!==j.image||bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||bytes.readUInt32BE(16)!==1080||bytes.readUInt32BE(20)!==1350||hash(bytes)!==j.imageHash)throw Error('Invalid scheduling image snapshot')
 return bytes
}
export function validateSchedulingState(state,now){
 try{
  if(state.scheduling===undefined){
   if(state.audit.some(e=>e.type?.startsWith('scheduling.')))throw Error('Missing scheduling ledger')
   state.scheduling={jobs:{},provider:{}}
  }
  const ledger=z.object({jobs:z.record(z.string(),Job),provider:z.record(z.string(),Record)}).strict().parse(state.scheduling)
  if(Object.keys(ledger.jobs).length>20)throw Error('Scheduling limit')
  const prepared=state.audit.filter(e=>e.type==='scheduling.prepared')
  if(prepared.length!==Object.keys(ledger.jobs).length||new Set(prepared.map(e=>e.jobId)).size!==prepared.length)throw Error('Scheduling audit mismatch')
  for(const [key,j]of Object.entries(ledger.jobs)){
   if(j.id!==key||!prepared.some(e=>e.jobId===key)||hash(JSON.stringify(snapshot(j)))!==j.snapshotHash)throw Error('Scheduling snapshot mismatch')
   assertImage(j)
   if(j.approval&&approvalHash(j)!==j.approval.hash)throw Error('Scheduling approval mismatch')
   if(!['awaiting_approval','cancelled'].includes(j.status)&&!j.approval)throw Error('Missing scheduling approval')
   if(['submitting','cancelling'].includes(j.status)){
    j.status='uncertain';j.revision++;j.lastError='Interrupted simulated request; reconcile before any further action'
    state.audit.push({type:'scheduling.interrupted',jobId:key,at:now()})
   }
  }
  for(const [key,r]of Object.entries(ledger.provider))if(!ledger.jobs[key]||key!==r.jobId||r.postId!==`sim_${key}`)throw Error('Scheduling provider mismatch')
  state.scheduling=ledger
 }catch{throw Error('Invalid scheduling state; restore storage before starting')}
}
export function createSchedulingWorkflow({store,now=()=>new Date().toISOString()}){
 const audit=(s,type,j)=>s.audit.push({type:'scheduling.'+type,jobId:j.id,revision:j.revision,principal:'internal-operator',at:now(),mode:'simulation_only'})
 const get=(s,c)=>{const j=s.scheduling.jobs[c.id];if(!j)throw Error('Scheduled item not found');if(j.revision!==c.revision)throw Error('Scheduled item version conflict; reload');return j}
 function current(s,j){
  const p=s.packs[j.packId],draft=p?.drafts[j.index]
  if(!draft||draft.channel!=='facebook'||draft.status!=='reviewed'||socialPackage(p,j.index).sourceHash!==j.sourceHash)throw Error('Draft changed or review removed; prepare and approve the updated draft')
  for(const evidenceId of draft.evidenceIds){const e=s.evidence.find(e=>e.id===evidenceId),saved=p.evidence.find(e=>e.id===evidenceId)
   if(!e?.rightsConfirmed||!saved?.rightsConfirmed||[e,saved].some(item=>item.validUntil&&Date.parse(item.validUntil)<=Date.parse(now())))throw Error('Evidence permission expired or unavailable')
  }
  assertImage(j)
 }
 const windowValid=scheduled=>{const delta=Date.parse(scheduled)-Date.parse(now());if(delta<600000||delta>30*86400000)throw Error('Choose a time between 10 minutes and 30 days ahead')}
 function readback(s,j){
  const record=s.scheduling.provider[j.id]
  if(!record){j.status='uncertain';j.lastError='No simulated provider record; no automatic resubmission';return}
  const expected={page:j.page,caption:j.caption,altText:j.altText,imageHash:j.imageHash,scheduledFor:j.approval.scheduledFor}
  if(Object.entries(expected).some(([key,value])=>JSON.stringify(record[key])!==JSON.stringify(value))){j.status='uncertain';j.lastError='Simulated provider readback mismatch';return}
  if(record.status==='scheduled'&&Date.parse(now())>=Date.parse(record.scheduledFor))record.status='published_simulated'
  j.status=record.status;j.postId=record.postId;j.verifiedAt=now();delete j.lastError
 }
 const api={
  async list(actor){authorize(actor);const s=await store.read();return {mode:'simulation_only',publishingEnabled:false,page:FACEBOOK_PAGE,jobs:Object.values(s.scheduling.jobs).map(output)}},
  async image(actor,jobId){authorize(actor);id.parse(jobId);const s=await store.read(),j=s.scheduling.jobs[jobId];if(!j)throw Error('Scheduled item not found');return assertImage(j)},
  async prepare(actor,value){
   authorize(actor);const input=z.object({packId:id,index:z.number().int().min(0).max(2),version:z.number().int().positive()}).strict().parse(value)
   return store.transact(async s=>{
    const p=s.packs[input.packId],draft=p?.drafts[input.index]
    if(!draft||draft.channel!=='facebook'||draft.status!=='reviewed'||!draft.visualBrief)throw Error('Select a reviewed Facebook draft with a visual brief')
    if(p.version!==input.version)throw Error('Draft version conflict; reload')
    const content=socialPackage(p,input.index)
    const existing=Object.values(s.scheduling.jobs).find(j=>j.packId===p.id&&j.sourceHash===content.sourceHash&&!['cancelled','failed'].includes(j.status))
    if(existing){current(s,existing);return output(existing)}
    if(Object.keys(s.scheduling.jobs).length>=20)throw Error('Staging schedule limit reached')
    const bytes=await renderSocialGraphic(draft.visualBrief,undefined,{publication:true})
    const j={id:randomUUID(),mode:'simulation_only',page:{...FACEBOOK_PAGE},packId:p.id,index:input.index,sourceHash:content.sourceHash,caption:content.caption,altText:content.graphic.altText,image:bytes.toString('base64'),imageHash:hash(bytes),createdAt:now(),revision:1,status:'awaiting_approval'}
    j.snapshotHash=hash(JSON.stringify(snapshot(j)));current(s,j);Job.parse(j)
    s.scheduling.jobs[j.id]=j;audit(s,'prepared',j);return output(j)
   })
  },
  async approve(actor,value){
   authorize(actor);const c=Command.extend({scheduledFor:date,acknowledge:z.literal(true)}).parse(value)
   return store.transact(s=>{const j=get(s,c);if(j.status!=='awaiting_approval')throw Error('Item must be awaiting approval');current(s,j);windowValid(c.scheduledFor)
    j.approval={principal:actor.principal,at:now(),scheduledFor:c.scheduledFor,hash:''};j.approval.hash=approvalHash(j);j.status='approved';j.revision++;audit(s,'approved',j);return output(j)})
  },
  async dispatch(actor,value){
   authorize(actor);const c=Command.extend({scenario:z.enum(['success','reject','timeout_before_accept','timeout_after_accept']).default('success')}).parse(value)
   const reservation=await store.transact(s=>{const j=get(s,c)
    if(['scheduled','published_simulated'].includes(j.status))return {done:output(j)}
    if(j.status==='uncertain')throw Error('Uncertain result; reconcile instead of resubmitting')
    if(j.status!=='approved')throw Error('Explicit approval required before simulated scheduling')
    current(s,j);windowValid(j.approval.scheduledFor);if(approvalHash(j)!==j.approval.hash)throw Error('Approval conflict')
    j.status='submitting';j.revision++;audit(s,'submitting',j);return {revision:j.revision}
   })
   if(reservation.done)return reservation.done
   // A separate durable transaction models provider acceptance independent of
   // client response. A timeout after this commit must never cause a blind retry.
   if(['success','timeout_after_accept'].includes(c.scenario)){
    const stopped=await store.transact(s=>{
    const j=s.scheduling.jobs[c.id];if(j.status!=='submitting'||j.revision!==reservation.revision)throw Error('Submission version conflict')
    try{current(s,j);windowValid(j.approval.scheduledFor)}catch(error){j.status='failed';j.lastError=error.message;j.revision++;audit(s,'stopped_before_acceptance',j);return output(j)}
    if(!s.scheduling.provider[j.id])s.scheduling.provider[j.id]={jobId:j.id,page:j.page,caption:j.caption,altText:j.altText,imageHash:j.imageHash,scheduledFor:j.approval.scheduledFor,postId:`sim_${j.id}`,creates:1,status:'scheduled'}
    return null
    })
    if(stopped)return stopped
   }
   return store.transact(s=>{const j=get(s,{id:c.id,revision:reservation.revision})
    if(c.scenario==='reject'){j.status='failed';j.lastError='Simulated Facebook rejected the request'}
    else if(c.scenario.startsWith('timeout')){j.status='uncertain';j.lastError='Simulated timeout; reconcile before any further action'}
    else readback(s,j)
    j.revision++;audit(s,'response',j);return output(j)
   })
  },
  async reconcile(actor,value){authorize(actor);const c=Command.parse(value);return store.transact(s=>{const j=get(s,c)
   if(['awaiting_approval','approved','cancelled','failed'].includes(j.status))return output(j)
   if(['submitting','cancelling'].includes(j.status))throw Error('Request in progress')
   readback(s,j);j.revision++;audit(s,'reconciled',j);return output(j)
  })},
  async simulateDue(actor,value){authorize(actor);const c=Command.parse(value);return store.transact(s=>{const j=get(s,c)
   if(j.status!=='scheduled')throw Error('Only a verified simulated schedule can receive a due event')
   const r=s.scheduling.provider[j.id];if(!r)throw Error('Simulated record unavailable')
   r.status='published_simulated';readback(s,j);j.revision++;audit(s,'simulated_due',j);return output(j)
  })},
  async cancel(actor,value){authorize(actor);const c=Command.parse(value);return store.transact(s=>{const j=get(s,c)
   if(j.status==='cancelled')return output(j)
   if(!['awaiting_approval','approved','scheduled'].includes(j.status))throw Error('Reconcile the current result before cancellation; published items cannot be cancelled')
   if(j.status==='scheduled'){
    readback(s,j);if(j.status!=='scheduled')throw Error('Scheduled state changed; reconcile before cancellation')
    s.scheduling.provider[j.id].status='cancelled';readback(s,j)
   }else j.status='cancelled'
   j.revision++;audit(s,'cancelled',j);return output(j)
  })},
 }
 return api
}
