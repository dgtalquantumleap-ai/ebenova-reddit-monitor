import {z} from 'zod'
import {createHash} from 'node:crypto'
import {authorize} from './domain.js'
import {socialPackage} from './social-package.js'
import {createReadinessClient} from './weekly-readiness.js'

const id=z.string().regex(/^[a-z][a-z0-9-]{3,63}$/)
const text=max=>z.string().trim().min(8).max(max)
const source=z.string().max(500).refine(value=>{
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&!/^(?:localhost|[\d.]+)$|:|\.(?:local|internal)$/i.test(u.hostname)}catch{return false}
},'Public HTTPS source required')
const contactEvidence=z.object({url:source,observedAt:z.string().datetime(),basis:z.literal('published_business_contact'),role:z.literal('business_operations'),noUnsolicitedStatementObserved:z.literal(true)}).strict()
const Prospect=z.object({id,business:text(160),market:text(160),sourceUrl:source,observedAt:z.string().datetime(),fit:text(1000),contactStatus:z.enum(['new','sent','replied','declined','held']),contactEmail:z.string().email().max(254).optional(),contactEvidence:contactEvidence.optional(),draft:text(2000),synthetic:z.boolean()}).strict().superRefine((p,ctx)=>{
 if(!!p.contactEmail!==!!p.contactEvidence||(p.contactEvidence&&new URL(p.contactEvidence.url).hostname!==new URL(p.sourceUrl).hostname))ctx.addIssue({code:'custom',message:'Matching public contact provenance required'})
})
const Decision=z.object({requestId:z.string().regex(/^[a-zA-Z0-9-]{8,80}$/),id,version:z.number().int().positive(),action:z.enum(['reviewed','dismissed'])}).strict()
const Intake=z.object({business:text(160),market:text(160),sourceUrl:source,observedAt:z.string().datetime(),fit:text(1000),contactEmail:z.string().email().max(254).transform(s=>s.toLowerCase()),contactEvidence,draft:text(2000)}).strict()
const initial=()=>({schema:1,prospects:{},requests:{}})
const fingerprint=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const fresh=(p,at)=>[p.observedAt,...(p.contactEvidence?[p.contactEvidence.observedAt]:[])].every(value=>Date.parse(value)<=Date.parse(at)&&Date.parse(at)-Date.parse(value)<=30*86400000)
function reduce(data,event){
 if(event.type==='weekly.curated'){
  const p=Prospect.parse(event.prospect)
  if(data.prospects[p.id]||Object.keys(data.prospects).length>=100||!Number.isFinite(Date.parse(event.at))||Date.parse(p.observedAt)>Date.parse(event.at)||(p.contactEvidence&&Date.parse(p.contactEvidence.observedAt)>Date.parse(event.at)))throw Error('Invalid weekly curation ledger')
  data.prospects[p.id]={...p,version:1,reviewStatus:'draft'}
 }else{
  const d=Decision.parse(event.command),p=data.prospects[d.id]
  if(data.requests[d.requestId]||!p||p.version!==d.version||p.reviewStatus==='dismissed'||p.contactStatus!=='new')throw Error('Invalid weekly decision ledger')
  p.version++;p.reviewStatus=d.action
  data.requests[d.requestId]={inputHash:fingerprint(d),result:{id:p.id,version:p.version,reviewStatus:p.reviewStatus}}
 }
}
export function validateWeeklyReviewState(state){
 const events=state.audit.filter(e=>e.type.startsWith('weekly.'))
 if(state.weeklyReview===undefined){if(events.length)throw Error('Invalid weekly review: missing ledger');return}
 try{
  if(state.weeklyReview.schema!==1||Object.keys(state.weeklyReview).sort().join(',')!=='prospects,requests,schema'||events.length>1200)throw Error('shape')
  const expected=initial()
  for(const event of events){
   if(!['weekly.curated','weekly.decided'].includes(event.type)||event.principal!=='internal-operator'||!Number.isFinite(Date.parse(event.at)))throw Error('audit')
   const keys=event.type==='weekly.curated'?['at','principal','prospect','type']:['at','command','principal','type']
   if(JSON.stringify(Object.keys(event).sort())!==JSON.stringify(keys))throw Error('audit shape')
   reduce(expected,event)
  }
  if(JSON.stringify(expected)!==JSON.stringify(state.weeklyReview))throw Error('audit mismatch')
 }catch{throw Error('Invalid weekly review ledger; restore before continuing')}
}
export function createWeeklyReview({store,now=()=>new Date().toISOString(),suppressionCheck=async()=> 'unknown'}){
 const suppression=async p=>{try{const result=await suppressionCheck(structuredClone(p));return ['clear','suppressed','contacted'].includes(result)?result:'unknown'}catch{return 'unknown'}}
 const workflow={
  async intake(actor,value){
   authorize(actor);const input=Intake.parse(value),id='real-'+fingerprint(input.contactEmail).slice(0,24),prior=(await store.read()).weeklyReview?.prospects[id]
   Prospect.parse({...input,id,contactStatus:'new',synthetic:false})
   if([input.observedAt,input.contactEvidence.observedAt].some(at=>Date.parse(at)>Date.parse(now())))throw Error('Weekly source observation is in the future')
   const status=prior?.contactStatus||((await suppression({...input,id,synthetic:false}))==='contacted'?'sent':'new')
   return workflow.curate(actor,{...input,id,contactStatus:status,synthetic:false})
  },
  async curate(actor,value){
   authorize(actor);const p=Prospect.parse(value),at=now()
   if(Date.parse(p.observedAt)>Date.parse(at)||(p.contactEvidence&&Date.parse(p.contactEvidence.observedAt)>Date.parse(at)))throw Error('Weekly source observation is in the future')
   return store.transact(state=>{
    validateWeeklyReviewState(state);state.weeklyReview??=initial()
    const existing=state.weeklyReview.prospects[p.id]
    if(existing){const {version,reviewStatus,...prior}=existing;if(fingerprint(prior)!==fingerprint(p))throw Error('Weekly prospect conflict');return existing}
    const event={type:'weekly.curated',principal:actor.principal,at,prospect:p};reduce(state.weeklyReview,event);state.audit.push(event)
    return state.weeklyReview.prospects[p.id]
   })
  },
  async list(actor){
   authorize(actor);const state=await store.read();validateWeeklyReviewState(state)
   const at=now(),prospects=[],followups=[],held=[];let heldCount=0,dismissedCount=0
   const candidates=Object.values(state.weeklyReview?.prospects||{}).sort((a,b)=>a.id.localeCompare(b.id))
   const readiness=await Promise.all(candidates.map(p=>p.reviewStatus==='dismissed'?'unknown':suppression(p)))
   for(const [index,p]of candidates.entries()){
    if(p.reviewStatus==='dismissed'){dismissedCount++;continue}
    const status=readiness[index]
    if(status==='suppressed'){heldCount++;held.push({...p,reason:'suppressed'});continue}
    if(['sent','replied'].includes(p.contactStatus)||status==='contacted'){followups.push({...p,contactStatus:p.contactStatus==='replied'?'replied':'sent',readiness:status,buyingIntent:'not_established'});continue}
    if(p.contactStatus!=='new'||!fresh(p,at)||status!=='clear'){heldCount++;held.push({...p,reason:!fresh(p,at)?'stale_source':p.contactStatus!=='new'?'contact_held':'readiness_unknown'});continue}
    prospects.push({...p,buyingIntent:'not_established',permission:'not_granted_by_review'})
   }
   const posts=Object.values(state.packs).sort((a,b)=>(a.editorial?.day||99)-(b.editorial?.day||99)||a.id.localeCompare(b.id)).flatMap(pack=>{
    const index=pack.drafts.findIndex(d=>d.channel==='facebook'&&d.status!=='rejected'),draft=pack.drafts[index]
    if(!draft||pack.evidence.some(e=>Date.parse(e.observedAt)>Date.parse(at)||Date.parse(at)-Date.parse(e.observedAt)>90*86400000||(e.validUntil&&Date.parse(e.validUntil)<=Date.parse(at))))return []
    const content=socialPackage(pack,index)
    return [{packId:pack.id,index,version:pack.version,title:draft.title,body:draft.body,status:draft.status,altText:content.graphic?.altText||draft.visualBrief?.altText||'',sourceCredits:pack.sourceCredits?.[index]||'',sourceUrls:pack.evidence.filter(e=>draft.evidenceIds.includes(e.id)&&e.url).map(e=>e.url),previewUrl:content.graphic?`/api/growth/templates/${encodeURIComponent(pack.id)}/${index}/${content.sourceHash}`:null,hasGraphic:!!content.graphic,synthetic:!!pack.synthetic}]
   }).slice(0,2)
   return {schema:1,workspace:state.workspace,prospects:prospects.slice(0,3),hiddenCount:Math.max(0,prospects.length-3),heldCount,dismissedCount,held,followups,posts,outcomes:{replies:null,demos:null,signups:null,payments:null},sendingEnabled:false,publishingEnabled:false,recurringOutreach:'paused'}
  },
  async decide(actor,value){
   authorize(actor);const d=Decision.parse(value)
   return store.transact(async state=>{
    validateWeeklyReviewState(state);const data=state.weeklyReview,p=data?.prospects[d.id],prior=data?.requests[d.requestId]
    if(prior){if(prior.inputHash!==fingerprint(d))throw Error('Weekly request conflict');return prior.result}
    if(!p||p.version!==d.version||p.reviewStatus==='dismissed')throw Error('Weekly version conflict; reload')
    if(p.contactStatus!=='new'||!fresh(p,now())||await suppression(p)!=='clear')throw Error('Prospect held; refresh source and suppression review')
    if(Object.keys(data.requests).length>=1000)throw Error('Weekly review capacity reached')
    const event={type:'weekly.decided',principal:actor.principal,at:now(),command:d};reduce(data,event);state.audit.push(event)
    return data.requests[d.requestId].result
   })
  },
 }
 return workflow
}

// Hosted rehearsal opt-in never clears real prospects or consults a provider.
export async function createStagingWeeklyReview({store,env,now=()=>new Date().toISOString()}){
 if(env.GROWTH_WEEKLY_REVIEW_ENABLED!=='true')return undefined
 if(env.GROWTH_STAGE_MODE!=='staging')throw Error('Weekly preview requires isolated staging')
 const fixtures=[
  ['synthetic-barber','Example Barber Studio','Synthetic fit: a small team wants to collect callback requests while serving guests.'],
  ['synthetic-hair','Example Hair Studio','Synthetic fit: the owner wants approved business answers alongside the current booking link.'],
  ['synthetic-lash','Example Lash Studio','Synthetic fit: staff want a clear answer to opening-hours questions outside staffed phone hours.'],
 ],rehearsal=env.GROWTH_WEEKLY_SYNTHETIC_REHEARSAL==='true'
 const readiness=createReadinessClient({enabled:env.GROWTH_WEEKLY_READINESS_ENABLED==='true',secret:env.GROWTH_WEEKLY_READINESS_SECRET,allowedRecipients:(env.GROWTH_WEEKLY_READINESS_RECIPIENTS||'').split(',').filter(Boolean)})
 const w=createWeeklyReview({store,now,suppressionCheck:async p=>p.synthetic?(rehearsal&&fixtures.some(([id])=>p.id===id&&p.sourceUrl==='https://salon.example/'+id)?'clear':'unknown'):readiness.lookup(p.contactEmail)})
 w.readinessConfigured=readiness.configured
 if(rehearsal)for(const [id,business,fit]of fixtures){
  if((await store.read()).weeklyReview?.prospects[id])continue
  await w.curate({workspace:'ebenova-frontdesk',principal:'internal-operator'},{id,business,fit,market:'Calgary, Canada',sourceUrl:'https://salon.example/'+id,observedAt:now(),contactStatus:'new',draft:'Synthetic invitation for human review: would a ten-minute walkthrough of business questions and callback capture be useful? Nothing will be sent.',synthetic:true})
 }
 return w
}
