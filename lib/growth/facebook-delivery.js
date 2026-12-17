// Preparation-only component: neither production nor staging HTTP runtime imports it.
// Simulator approvals are never accepted. One atomic single-writer Growth store only.
import {z} from 'zod'
import {createHash,randomUUID} from 'node:crypto'
import {authorize} from './domain.js'
import {FACEBOOK_PAGE} from './facebook-connection.js'
import {socialPackage} from './social-package.js'
import {renderSocialGraphic} from './image-template.js'
import {validatePng} from './image-provider.js'
const hash=value=>createHash('sha256').update(value).digest('hex')
const digest=z.string().regex(/^[a-f0-9]{64}$/),id=z.string().uuid(),date=z.string().datetime()
const ref=z.object({photoId:z.string().regex(/^\d{1,32}$/),postId:z.string().regex(new RegExp(`^${FACEBOOK_PAGE.id}_\\d{1,32}$`))}).strict()
const Job=z.object({id,mode:z.literal('facebook_photo_delivery'),pageId:z.literal(FACEBOOK_PAGE.id),packId:id,index:z.number().int().min(0).max(2),sourceVersion:z.number().int().positive(),sourceHash:digest,caption:z.string().min(8).max(6000),altText:z.string().min(8).max(500),image:z.string().max(2800000),imageHash:digest,contentHash:digest,snapshotHash:digest,createdAt:date,revision:z.number().int().positive(),status:z.enum(['awaiting_approval','approved','submitting','uncertain','scheduled','published','cancelled','failed_preflight']),attempted:z.boolean(),approval:z.object({principal:z.literal('internal-operator'),at:date,scheduledFor:date,hash:digest}).strict().optional(),ref:ref.optional(),verifiedAt:date.optional(),permalink:z.string().url().optional(),mediaBindingVerified:z.literal(true).optional(),originalBytesVerified:z.literal(false),lastError:z.string().max(180).optional()}).strict()
const Command=z.object({id,revision:z.number().int().positive()}).strict()
const snapshot=j=>({pageId:j.pageId,packId:j.packId,index:j.index,sourceVersion:j.sourceVersion,sourceHash:j.sourceHash,caption:j.caption,altText:j.altText,imageHash:j.imageHash})
const contentHash=j=>hash(JSON.stringify({pageId:j.pageId,caption:j.caption,altText:j.altText,imageHash:j.imageHash}))
const approvalHash=j=>hash(JSON.stringify({snapshotHash:j.snapshotHash,scheduledFor:j.approval.scheduledFor}))
const output=j=>{const {image,...safe}=j;return structuredClone(safe)}
function imageValid(j){
 const bytes=Buffer.from(j.image,'base64')
 if(bytes.toString('base64')!==j.image||bytes.length>2097152||hash(bytes)!==j.imageHash)throw Error('Image snapshot mismatch')
 const d=validatePng(bytes);if(d.width!==1080||d.height!==1350)throw Error('Image dimensions mismatch')
}
export async function createFacebookDelivery({store,provider,enabled=false,now=()=>new Date().toISOString()}){
 let on=enabled===true
 const audit=(s,type,j)=>s.audit.push({type:'facebook_delivery.'+type,jobId:j.id,revision:j.revision,principal:'internal-operator',at:now()})
 await store.transact(s=>{
  try{
   const events=s.audit.filter(e=>e.type?.startsWith('facebook_delivery.'))
   if(s.facebookDelivery===undefined){if(events.length)throw Error('Missing ledger');s.facebookDelivery={schema:1,jobs:{}}}
   const ledger=z.object({schema:z.literal(1),jobs:z.record(z.string().uuid(),Job)}).strict().parse(s.facebookDelivery)
   const entries=Object.entries(ledger.jobs),prepared=events.filter(e=>e.type==='facebook_delivery.prepared')
   if(entries.length>10||prepared.length!==entries.length||events.some(e=>!ledger.jobs[e.jobId]))throw Error('Audit mismatch')
   for(const [key,j]of entries){
    if(j.id!==key||prepared.filter(e=>e.jobId===key).length!==1||hash(JSON.stringify(snapshot(j)))!==j.snapshotHash||contentHash(j)!==j.contentHash)throw Error('Snapshot mismatch')
    imageValid(j)
    if(events.filter(e=>e.type==='facebook_delivery.submitting'&&e.jobId===key).length!==Number(j.attempted))throw Error('Attempt ledger mismatch')
    if(j.approval&&approvalHash(j)!==j.approval.hash)throw Error('Approval mismatch')
    if(!['awaiting_approval','cancelled'].includes(j.status)&&!j.approval)throw Error('Missing approval')
    if(['awaiting_approval','approved','cancelled'].includes(j.status)&&j.attempted)throw Error('Invalid attempt')
    if(['submitting','uncertain','scheduled','published','failed_preflight'].includes(j.status)&&!j.attempted)throw Error('Missing attempt')
    if(['scheduled','published'].includes(j.status)&&(!j.ref||!j.verifiedAt||!j.permalink||!j.mediaBindingVerified))throw Error('Missing readback')
    if(j.status==='submitting'){j.status='uncertain';j.revision++;j.lastError='Interrupted submission; reconcile, never resubmit automatically';audit(s,'interrupted',j)}
   }
   s.facebookDelivery=ledger
  }catch{throw Error('Invalid Facebook delivery state; restore before enabling this component')}
 })
 const gate=()=>{if(!on||!provider?.create||!provider?.read)throw Error('Facebook delivery disabled')}
 const get=(s,c)=>{const j=s.facebookDelivery.jobs[c.id];if(!j)throw Error('Delivery not found');if(j.revision!==c.revision)throw Error('Delivery version conflict');return j}
 const windowValid=value=>{const t=Date.parse(value),delta=t-Date.parse(now());if(t%1000!==0||delta<600000||delta>30*86400000)throw Error('Choose an exact-second time between10minutes and30days ahead')}
 function current(s,j){
  Job.parse(j)
  if(hash(JSON.stringify(snapshot(j)))!==j.snapshotHash||contentHash(j)!==j.contentHash)throw Error('Approved content snapshot changed')
  const p=s.packs[j.packId],d=p?.drafts[j.index]
  if(!d||p.version!==j.sourceVersion||d.channel!=='facebook'||d.status!=='reviewed'||socialPackage(p,j.index).sourceHash!==j.sourceHash)throw Error('Current reviewed draft required')
  for(const eid of d.evidenceIds){
   const live=s.evidence.find(e=>e.id===eid),saved=p.evidence.find(e=>e.id===eid),instant=Date.parse(now())
   if(!live||!saved||JSON.stringify(live)!==JSON.stringify(saved)||[live,saved].some(e=>!e.rightsConfirmed||Date.parse(e.observedAt)>instant||instant-Date.parse(e.observedAt)>90*86400000||(e.validUntil&&Date.parse(e.validUntil)<=instant)))throw Error('Current matching evidence permission required')
  }
  imageValid(j)
 }
 async function readback(s,j){
  if(!j.ref){j.lastError='No provider IDs returned; manual Page investigation required, no resubmission';return}
  try{
   const {photo,post}=await provider.read(j.ref),due=Date.parse(j.approval.scheduledFor)/1000
   const url=new URL(post.permalink_url),expectedPath=`/${j.pageId}/posts/${j.ref.postId.split('_')[1]}`
   if(photo.id!==j.ref.photoId||post.id!==j.ref.postId||photo.from?.id!==j.pageId||post.from?.id!==j.pageId||photo.name!==j.caption||post.message!==j.caption||photo.alt_text_custom!==j.altText||post.attachments?.data?.length!==1||post.attachments.data[0].target?.id!==j.ref.photoId||post.scheduled_publish_time!==due||typeof post.is_published!=='boolean'||url.protocol!=='https:'||!['www.facebook.com','facebook.com'].includes(url.hostname)||url.username||url.password||url.port||url.pathname!==expectedPath||url.search||url.hash)throw Error('Mismatch')
   if(post.is_published&&Date.parse(now())<due*1000||!post.is_published&&Date.parse(now())>=due*1000)throw Error('Publication status mismatch')
   j.status=post.is_published?'published':'scheduled';j.verifiedAt=now();j.permalink=url.href;j.mediaBindingVerified=true;delete j.lastError
  }catch{j.status='uncertain';delete j.verifiedAt;delete j.permalink;delete j.mediaBindingVerified;j.lastError='Provider readback unavailable or mismatched; review without resubmitting'}
 }
 const api={
  disconnect(){on=false;provider?.disconnect?.()},
  async list(actor){authorize(actor);const s=await store.read();return {mode:'preparation_only',enabled:on,publishingPermissionsVerified:false,jobs:Object.values(s.facebookDelivery.jobs).map(output)}},
  async prepare(actor,value){
   authorize(actor);const c=z.object({packId:id,index:z.number().int().min(0).max(2),version:z.number().int().positive()}).strict().parse(value)
   return store.transact(async s=>{
    const p=s.packs[c.packId],d=p?.drafts[c.index]
    if(!d||p.version!==c.version||d.channel!=='facebook'||d.status!=='reviewed'||!d.visualBrief)throw Error('Select a current reviewed Facebook draft')
    const content=socialPackage(p,c.index),bytes=await renderSocialGraphic(d.visualBrief,undefined,{publication:true})
    const j={id:randomUUID(),mode:'facebook_photo_delivery',pageId:FACEBOOK_PAGE.id,packId:p.id,index:c.index,sourceVersion:p.version,sourceHash:content.sourceHash,caption:content.caption,altText:content.graphic.altText,image:bytes.toString('base64'),imageHash:hash(bytes),createdAt:now(),revision:1,status:'awaiting_approval',attempted:false,originalBytesVerified:false}
    j.contentHash=contentHash(j);j.snapshotHash=hash(JSON.stringify(snapshot(j)));current(s,j)
    const existing=Object.values(s.facebookDelivery.jobs).find(old=>old.contentHash===j.contentHash&&!['cancelled','failed_preflight'].includes(old.status))
    if(existing)return output(existing)
    if(Object.keys(s.facebookDelivery.jobs).length>=10)throw Error('Delivery preparation limit reached')
    Job.parse(j);s.facebookDelivery.jobs[j.id]=j;audit(s,'prepared',j);return output(j)
   })
  },
  async approve(actor,value){
   authorize(actor);const c=Command.extend({scheduledFor:date,acknowledge:z.literal(true)}).parse(value)
   return store.transact(s=>{const j=get(s,c);if(j.status!=='awaiting_approval')throw Error('Separate exact approval required');current(s,j);windowValid(c.scheduledFor)
    j.approval={principal:actor.principal,at:now(),scheduledFor:c.scheduledFor,hash:''};j.approval.hash=approvalHash(j);j.status='approved';j.revision++;audit(s,'approved',j);return output(j)})
  },
  async dispatch(actor,value){
   authorize(actor);gate();const c=Command.parse(value)
   const reserved=await store.transact(s=>{const j=get(s,c)
    if(['scheduled','published'].includes(j.status))return {done:output(j)}
    if(j.status==='uncertain'||j.attempted)throw Error('Reconcile the spent attempt; never resubmit')
    if(j.status!=='approved'||!j.approval)throw Error('Separate exact approval required')
    j.status='submitting';j.attempted=true;j.revision++;audit(s,'submitting',j);return {revision:j.revision}
   })
   if(reserved.done)return reserved.done
   await store.transact(async s=>{
    const j=s.facebookDelivery.jobs[c.id]
    if(j.status!=='submitting'||j.revision!==reserved.revision)throw Error('Submission version conflict')
    try{gate();current(s,j);windowValid(j.approval.scheduledFor);if(approvalHash(j)!==j.approval.hash)throw Error('Approval mismatch')}
    catch{j.status='failed_preflight';j.lastError='Submission stopped by current approval, source or configuration checks';j.revision++;audit(s,'stopped',j);return}
    // Durable intent is already committed. This lock prevents draft mutation
    // between the final policy check and the bounded external request.
    try{j.ref=ref.parse(await provider.create({pageId:j.pageId,caption:j.caption,altText:j.altText,image:j.image,scheduledFor:j.approval.scheduledFor}));j.status='uncertain';j.lastError='Submission IDs received; readback required'}
    catch{j.status='uncertain';j.lastError='Submission outcome uncertain; reconcile, never retry automatically'}
    j.revision++;audit(s,'response',j)
   })
   const s=await store.read(),j=s.facebookDelivery.jobs[c.id]
   if(j.status==='failed_preflight')return output(j)
   return api.reconcile(actor,{id:j.id,revision:j.revision})
  },
  async reconcile(actor,value){
   authorize(actor);gate();const c=Command.parse(value)
   return store.transact(async s=>{const j=get(s,c);if(j.status==='submitting')throw Error('Submission in progress')
    if(['uncertain','scheduled','published'].includes(j.status)){await readback(s,j);j.revision++;audit(s,'reconciled',j)}
    return output(j)})
  },
  async cancel(actor,value){authorize(actor);const c=Command.parse(value);return store.transact(s=>{const j=get(s,c)
   if(!['awaiting_approval','approved','cancelled'].includes(j.status))throw Error('Only pre-dispatch cancellation is supported; inspect the provider before any external cancellation')
   if(j.status!=='cancelled'){j.status='cancelled';j.revision++;audit(s,'cancelled',j)}return output(j)})},
 }
 return api
}
