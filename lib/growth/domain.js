import { z } from 'zod'
import {SALON_SOURCE,OCCUPATION_SOURCE} from './sources.js'
export const WORKSPACE = 'ebenova-frontdesk'
const text = (max=1500) => z.string().trim().min(8).max(max)
export const EvidenceSchema = z.object({
  id:z.string().regex(/^[a-z0-9-]{3,64}$/), title:text(160), body:text(1800),
  sourceKind:z.enum(['owned_website','owner_note','synthetic','licensed_research','licensed_context']),
  url:z.string().max(250).optional(), observedAt:z.string().datetime(),
  rightsConfirmed:z.literal(true), validUntil:z.string().datetime().optional(),
  provenance:z.object({sourceId:z.literal(SALON_SOURCE.id),dataUrl:z.literal(SALON_SOURCE.dataUrl),license:z.literal(SALON_SOURCE.license),licenseUrl:z.literal(SALON_SOURCE.licenseUrl),publishedAt:z.string().datetime(),sampleSize:z.literal(193),geography:z.literal('US'),topic:z.enum(['walkin','policy','price','hours']),passPct:z.number().int().min(0).max(100),gapPct:z.number().int().min(0).max(100),fingerprint:z.string().regex(/^[a-f0-9]{64}$/),limitations:z.literal(SALON_SOURCE.limitations)}).strict().optional(),
  context:z.object({sourceId:z.literal(OCCUPATION_SOURCE.id),license:z.literal(OCCUPATION_SOURCE.license),licenseUrl:z.literal(OCCUPATION_SOURCE.licenseUrl),rightsUrl:z.literal(OCCUPATION_SOURCE.rightsUrl),geography:z.literal('US'),topic:z.enum(['appointments','records']),occupation:z.enum(['39-5012.00','39-5011.00']),fingerprint:z.string().regex(/^[a-f0-9]{64}$/),limitations:z.literal(OCCUPATION_SOURCE.limitations)}).strict().optional(),
}).strict()
export function validateEvidence(value) {
  const item=EvidenceSchema.parse(value)
  if(item.sourceKind==='licensed_research'&&(!item.provenance||item.url!==SALON_SOURCE.reportUrl||!item.validUntil||item.provenance.gapPct!==100-item.provenance.passPct))throw new Error('Invalid licensed source provenance')
  if(item.sourceKind!=='licensed_research'&&item.provenance)throw new Error('Source provenance must come from discovery')
  if(item.sourceKind==='licensed_context'){
    const task=OCCUPATION_SOURCE.tasks.find(task=>task.code===item.context?.occupation&&task.topic===item.context?.topic)
    if(!task||item.url!==task.url||!item.validUntil||item.body!==task.summary||item.title!==task.title)throw new Error('Invalid occupational source context')
  }else if(item.context)throw new Error('Source context must come from discovery')
  if(item.sourceKind==='owned_website' && !item.url) throw new Error('source URL required')
  if(item.url) {
    const url=new URL(item.url)
    if(!['licensed_research','licensed_context'].includes(item.sourceKind)&&(url.protocol!=='https:' || url.hostname!=='ebenova.net' || url.port || url.username || url.password || url.search || url.hash)) throw new Error('source URL must be an owned Ebenova page')
  }
  if(/\b[^\s@]+@[^\s@]+\.[^\s@]+\b|(?:\+?\d[\s().-]*){10,}/.test([item.title,item.body,item.url||''].join('\n'))) throw new Error('Remove personal contact details from evidence')
  return item
}
const citation=z.array(z.string()).min(1).max(8)
const DraftSchema=z.object({channel:z.enum(['linkedin','facebook','instagram']),title:text(160),body:text(1500),evidenceIds:citation,visualBrief:z.object({format:z.enum(['tip_card','carousel','single_image']),headline:text(100),concept:text(450),altText:text(250)}).strict().optional()}).strict()
const BriefSchema=z.object({title:text(160),body:text(1800),evidenceIds:citation}).strict()
const PackSchema=z.object({
  themes:z.array(z.object({title:text(160),observation:text(700),hypothesis:text(700),evidenceIds:citation}).strict()).min(1).max(3),
  drafts:z.array(DraftSchema).length(3),websiteBrief:BriefSchema,
}).strict()
export function validatePack(value,evidence) {
  const pack=PackSchema.parse(value)
  const allowed=new Set(evidence.map(item=>item.id))
  for(const item of [...pack.themes,...pack.drafts,pack.websiteBrief]) {
    if(item.evidenceIds.some(id=>!allowed.has(id))) throw new Error('Unknown evidence citation')
  }
  if(new Set(pack.drafts.map(item=>item.channel)).size!==3) throw new Error('Duplicate channel')
  if(evidence.some(item=>item.sourceKind==='licensed_research'))for(const draft of pack.drafts){
    const cited=evidence.filter(item=>draft.evidenceIds.includes(item.id))
    if(!cited.some(item=>item.sourceKind==='owned_website'))throw new Error('Product evidence required for each draft')
    if(!cited.some(item=>item.sourceKind==='licensed_research'))throw new Error('Research evidence required for each draft')
    if(!draft.visualBrief)throw new Error('Visual brief required for problem-led drafts')
  }
  if(/100\s*%|guarantee[ds]?|double your|\b\d+\s*%\s*(more|increase|growth)/i.test(JSON.stringify(pack))) throw new Error('Unsupported performance claim')
  return pack
}
export const GenerateSchema=z.object({requestId:z.string().regex(/^[a-zA-Z0-9-]{8,80}$/),evidenceIds:z.array(z.string()).min(1).max(8),opportunityId:z.string().regex(/^angle-[a-z]+-[a-f0-9]{12}$/).optional()}).strict()
export const EditSchema=z.object({version:z.number().int().positive(),index:z.number().int().min(0).max(2),body:text(1500),status:z.enum(['draft','reviewed','rejected'])}).strict()
export function authorize(actor) {
  if(actor?.workspace!==WORKSPACE || actor?.principal!=='internal-operator') throw new Error('Unauthorized workspace')
}
