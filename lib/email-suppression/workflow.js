import {z} from 'zod'
import {createHash,randomUUID} from 'node:crypto'
import {createJournalStore} from './store.js'
export const contentHash=value=>createHash('sha256').update(value).digest('hex')
const id=z.string().regex(/^[a-zA-Z0-9:_<>@.\/-]{1,160}$/),hash=z.string().regex(/^[a-f0-9]{64}$/),email=z.string().email().max(254).transform(s=>s.toLowerCase()),date=z.string().datetime(),ref=z.string().min(1).max(200)
const basis=z.object({type:z.literal('basis'),id,recipient:email,kind:z.enum(['express','documented_implied']),evidenceRef:ref,expiresAt:date}).strict()
const approval=z.object({type:z.literal('approval'),id,recipient:email,basisId:id,subjectHash:hash,bodyHash:hash,expiresAt:date}).strict()
const outbound=z.object({type:z.literal('outbound'),id,recipient:email,provider:z.enum(['resend','hostinger']),providerId:id,messageId:id,evidenceRef:ref}).strict()
const stop=z.object({type:z.literal('stop'),id,recipient:email,reason:z.enum(['opt_out','complaint','permanent','ambiguous']),evidenceRef:ref}).strict()
const reviewStop=z.object({type:z.literal('review_stop'),source:z.literal('hostinger'),receiptId:id,payloadHash:hash,outboundId:id.max(80),recipient:email,evidenceRef:z.string().trim().min(8).max(200),expectedRevision:z.number().int().nonnegative()}).strict()
const command=z.discriminatedUnion('type',[basis,approval,outbound,stop,reviewStop])
const REVIEW_PREFIX='review-stop-v1:'
function reviewedBinding(s,d){
 const match=/^review-stop-v1:([a-f0-9]{64}):(.{1,80})$/.exec(d.id)
 if(!match||d.reason!=='ambiguous'||d.evidenceRef.trim().length<8)throw Error('Invalid review stop')
 const outgoing=s.outbound.find(o=>o.id===match[2]&&o.provider==='hostinger'&&o.recipient===d.recipient)
 const receipts=s.receipts.filter(r=>r.source==='hostinger'&&r.payloadHash===match[1]&&r.kind==='ambiguous'&&(!r.recipient||r.recipient===d.recipient))
 if(!outgoing||receipts.length!==1||!s.reviews.some(q=>q.source==='hostinger'&&q.id===receipts[0].id))throw Error('Unresolved exact receipt and owned outbound required')
 return receipts[0]
}
const receipt=z.object({source:z.enum(['resend','hostinger']),id,payloadHash:hash,outboundId:id.nullable(),recipient:email.optional(),kind:z.enum(['opt_out','complaint','permanent','temporary','ambiguous','accepted','delivered','provider_suppressed'])}).strict()
const request=z.object({recipient:email,approvalId:id,subjectHash:hash,bodyHash:hash}).strict()
const eventSchema=z.object({id:z.string().uuid(),type:z.enum(['basis','approval','outbound','receipt','stop']),at:date,actor:email,data:z.unknown()}).strict()
export function journalModel({owner,sender}){
 owner=email.parse(owner);sender=email.parse(sender)
 const initial={schema:2,scope:'ebenova-acquisition',owner,sender,revision:0,bases:[],approvals:[],outbound:[],receipts:[],rules:[],reviews:[]}
 const validate=s=>{if(s.schema!==2||s.owner!==owner||s.sender!==sender||s.scope!==initial.scope||!Number.isSafeInteger(s.revision))throw Error('Invalid suppression scope');return s}
 const reduce=(s,raw,sequence)=>{
  const e=eventSchema.parse(raw);if(e.actor!==owner)throw Error('Unauthorized journal actor');s.revision=sequence
  if(e.type==='stop'){
   const d=stop.parse(e.data);if(s.rules.some(x=>x.manualId===d.id))throw Error('Identifier conflict')
   if(d.id.startsWith(REVIEW_PREFIX)){const r=reviewedBinding(s,d);s.reviews=s.reviews.filter(q=>!(q.source===r.source&&q.id===r.id))}
   s.rules.push({manualId:d.id,recipient:d.recipient,reason:d.reason,evidenceRef:d.evidenceRef,sequence})
  }else if(e.type==='receipt'){
   const r=receipt.parse(e.data);if(s.receipts.some(x=>x.source===r.source&&x.id===r.id))throw Error('Duplicate receipt in journal')
   s.receipts.push(r);const outgoing=s.outbound.find(x=>x.id===r.outboundId&&x.provider===r.source)
   if(!outgoing&&r.source==='hostinger'&&r.kind==='opt_out'&&r.recipient)s.rules.push({receiptId:r.id,source:r.source,recipient:r.recipient,reason:'opt_out',sequence})
   else if(!outgoing)s.reviews.push({source:r.source,id:r.id,reason:'unmatched'})
   else if(!['accepted','delivered'].includes(r.kind))s.rules.push({receiptId:r.id,source:r.source,recipient:outgoing.recipient,reason:r.kind,sequence})
  }else{
   const d=command.parse(e.data);if(e.type!==d.type)throw Error('Invalid event command');const list=s[{basis:'bases',approval:'approvals',outbound:'outbound'}[d.type]]
   if(list.length>=10000)throw Error('Capacity reached; new approvals closed')
   if(list.some(x=>x.id===d.id))throw Error('Identifier conflict')
   if(d.type==='approval'&&!s.bases.some(x=>x.id===d.basisId&&x.recipient===d.recipient&&Date.parse(x.expiresAt)>Date.parse(e.at)))throw Error('Valid contact basis required')
   if(d.type==='outbound'&&s.outbound.some(x=>x.provider===d.provider&&(x.providerId===d.providerId||x.messageId===d.messageId)))throw Error('Outbound identity conflict')
   list.push(d)
  }
  return s
 }
 return {initial,reduce,validate}
}
export async function createSuppressionWorkflow({directory,owner,sender,now=Date.now,storeOptions={},backupReadiness=async()=>false}){
 const model=journalModel({owner,sender}),store=await createJournalStore(directory,{...model,...storeOptions})
 const authorize=actor=>{if(actor?.principal!==model.initial.owner)throw Error('Unauthorized suppression principal')}
 const append=(type,data)=>store.append(()=>({id:randomUUID(),type,at:new Date(now()).toISOString(),actor:model.initial.owner,data}))
 return {
  store,model,
  async state(actor){authorize(actor);return {...await store.read(),sendingEnabled:false,recurringOutreach:'paused'}},
  async command(actor,input){
   authorize(actor);const d=command.parse(input)
   if(d.type==='stop'&&d.id.startsWith(REVIEW_PREFIX))throw Error('Use the evidence-bound review command')
   if(d.type==='review_stop'){
    const data=stop.parse({type:'stop',id:REVIEW_PREFIX+d.payloadHash+':'+d.outboundId,recipient:d.recipient,reason:'ambiguous',evidenceRef:d.evidenceRef})
    await store.append(async s=>{
     const r=s.receipts.find(r=>r.source===d.source&&r.id===d.receiptId&&r.payloadHash===d.payloadHash&&r.kind==='ambiguous')
     if(!r||s.receipts.filter(x=>x.source===d.source&&x.payloadHash===d.payloadHash).length!==1)throw Error('Exact receipt required')
     const prior=s.rules.find(r=>r.manualId===data.id)
     if(prior){if(prior.recipient!==data.recipient||prior.reason!==data.reason||prior.evidenceRef!==data.evidenceRef)throw Error('Review stop conflict');return null}
     if(s.revision!==d.expectedRevision)throw Error('Review revision conflict')
     if(await store.recoveryRequired()||!store.durability().directorySynced||await backupReadiness()!==true)throw Error('Review storage and backup readiness required')
     reviewedBinding(s,data)
     return {id:randomUUID(),type:'stop',at:new Date(now()).toISOString(),actor:model.initial.owner,data}
    })
   }else{if(Date.parse(d.expiresAt||'9999-01-01T00:00:00Z')<=now())throw Error('Expired record');await append(d.type,d)}
   return {recorded:true,sendingEnabled:false}
  },
  async ingest(input){const r=receipt.parse(input);await store.append(s=>{const prior=s.receipts.find(x=>x.source===r.source&&x.id===r.id);if(prior){if(JSON.stringify(prior)!==JSON.stringify(r))throw Error('Receipt conflict');return null}return {id:randomUUID(),type:'receipt',at:new Date(now()).toISOString(),actor:model.initial.owner,data:r}});return {recorded:true,sendingEnabled:false}},
  async check(actor,input){authorize(actor);const r=request.parse(input);const s=await store.read(),a=s.approvals.find(x=>x.id===r.approvalId&&x.recipient===r.recipient&&x.subjectHash===r.subjectHash&&x.bodyHash===r.bodyHash&&Date.parse(x.expiresAt)>now()),b=a&&s.bases.find(x=>x.id===a.basisId&&x.recipient===r.recipient&&Date.parse(x.expiresAt)>now());const reasons=[];let backupReady=false;try{backupReady=await backupReadiness()===true}catch{}if(!backupReady)reasons.push('backup_readiness_unverified');if(!store.durability().directorySynced)reasons.push('storage_durability_unverified');if(await store.recoveryRequired())reasons.push('recovery_reconciliation_required');if(!a||!b)reasons.push('stored_approval_or_basis_missing');if(s.rules.some(x=>x.recipient===r.recipient))reasons.push('suppressed');if(s.reviews.length)reasons.push('unresolved_source_review');return {eligible:reasons.length===0,reasons,revision:s.revision,sendingEnabled:false,canSend:false,recurringOutreach:'paused',durability:store.durability()}},
 }
}
