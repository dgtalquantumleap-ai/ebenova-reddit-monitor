import {createHash} from 'node:crypto'
import {validateEvidence} from './domain.js'
export const DEMO_URL='https://ebenova.net/#demo'
const TOPICS={
  walkin:{title:'Make walk-in answers easy to find',practicalTip:'State whether you accept walk-ins and what clients should do when you are busy.',nextAction:'Review a post that explains walk-in rules and shows how Front Desk answers business questions.',context:'appointments'},
  policy:{title:'Explain cancellation rules before booking',practicalTip:'Put your cancellation notice period and contact method beside your booking link.',nextAction:'Review a practical policy tip and an invitation to try the demo.'},
  price:{title:'Answer service-price questions clearly',practicalTip:'List what each service includes and explain when the final price needs staff confirmation.',nextAction:'Review an educational pricing post; use only the business-approved service information.'},
  hours:{title:'Make hours and callback options clear',practicalTip:'Publish your opening hours and explain how clients can request a callback outside those hours.',nextAction:'Review a post about answering hours questions and capturing callback requests.'},
  callback:{title:'Give callback requests useful context',practicalTip:'Record why the client called and their preferred callback time before handing the request to staff.',nextAction:'Review an enquiry-handoff checklist; the occupational source establishes recordkeeping only.',context:'records'},
}
const current=(item,now)=>Date.parse(item.observedAt)<=now&&now-Date.parse(item.observedAt)<=90*86400000&&(!item.validUntil||Date.parse(item.validUntil)>now)
export function buildReviewQueue(state,now=new Date().toISOString()){
  const instant=Date.parse(now),evidence=state.evidence.filter(item=>current(item,instant))
  const product=evidence.find(item=>item.id==='owned-frontdesk'&&item.sourceKind==='owned_website')
  if(!product)return {items:[],hiddenCount:0,dismissedCount:Object.keys(state.dismissals||{}).length}
  const candidates=[]
  for(const [topic,config]of Object.entries(TOPICS)){
    const research=evidence.filter(item=>item.sourceKind==='licensed_research'&&item.provenance.topic===topic).sort((a,b)=>b.observedAt.localeCompare(a.observedAt)||a.id.localeCompare(b.id))[0]
    const context=evidence.find(item=>item.sourceKind==='licensed_context'&&item.context.topic===config.context)
    if(!research&&!(topic==='callback'&&context))continue
    const items=[product,...(research?[research]:[]),...(context?[context]:[])]
    items.forEach(validateEvidence)
    const evidenceIds=items.map(item=>item.id).sort(),fingerprint=createHash('sha256').update(JSON.stringify(items.map(item=>({id:item.id,body:item.body,fingerprint:item.provenance?.fingerprint||item.context?.fingerprint})).sort((a,b)=>a.id.localeCompare(b.id)))).digest('hex').slice(0,12)
    const id=`angle-${topic}-${fingerprint}`
    const pack=Object.values(state.packs).filter(pack=>pack.opportunity?.id===id).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))[0]
    candidates.push({id,topic,title:config.title,practicalTip:config.practicalTip,nextAction:config.nextAction,requiredCaveat:'',evidenceIds,publishers:1+(context&&research?1:0),buyingIntent:'not_established',scope:research?'US nonrandom website audit; not an individual lead or Canadian market estimate.':'US occupational context only; not evidence of a callback problem or demand.',reason:research?`${research.provenance.gapPct}% of the sampled US websites did not answer this question; a directly relevant educational angle.`:'A native occupational task supports this recordkeeping context; lower priority than observed website gaps.',priority:research?'research_supported':'context_only',rankValue:research?100+research.provenance.gapPct:10,packId:pack?.id||null})
  }
  const eligible=candidates.filter(item=>!state.dismissals?.[item.id]).sort((a,b)=>b.rankValue-a.rankValue||a.id.localeCompare(b.id))
  return {items:eligible.slice(0,3),hiddenCount:Math.max(0,eligible.length-3),dismissedCount:candidates.filter(item=>state.dismissals?.[item.id]).length}
}
export function validateQueueDraft(draft,opportunity){
  if(draft.body.length>500)throw new Error('Draft quality: body length exceeds 500 characters')
  if(!draft.body.includes(opportunity.practicalTip))throw new Error('Draft quality: practical tip required')
  if(!draft.body.includes(DEMO_URL))throw new Error('Draft quality: demo link required')
  if(/\d+\s*%|daily friction|often confuse|clients are confused|many (?:US )?salon (?:sites|owners)|lost (?:sales|revenue)|increase (?:sales|revenue)|save \d+/i.test(draft.body))throw new Error('Draft quality: unsupported generalization')
  if(opportunity.requiredCaveat&&!draft.body.includes(opportunity.requiredCaveat))throw new Error('Draft quality: relevant caveat required')
  if(/(?:book|reschedul|cancel)\w* (?:your |an? |client )?appointment|confirm\w* (?:your |an? )?booking/i.test(draft.body)&&!/supported (?:booking |calendar )?connection/i.test(draft.body))throw new Error('Draft quality: supported connection caveat required')
  if(!draft.visualBrief)throw new Error('Draft quality: visual brief required')
}
export function validateQueuePack(pack,opportunity){
  if(!opportunity||!/^angle-[a-z]+-[a-f0-9]{12}$/.test(opportunity.id)||!TOPICS[opportunity.topic]||opportunity.practicalTip!==TOPICS[opportunity.topic].practicalTip)throw new Error('Invalid growth state: opportunity')
  if(!Array.isArray(pack.evidence)||!pack.evidence.length||new Set(pack.evidence.map(item=>item.id)).size!==pack.evidence.length)throw new Error('Invalid growth state: opportunity evidence')
  const at=new Date(Math.max(...pack.evidence.map(item=>Date.parse(item.observedAt)))).toISOString()
  const expected=buildReviewQueue({evidence:pack.evidence,packs:{},dismissals:{}},at).items.find(item=>item.id===opportunity.id)
  const fields=['id','topic','title','practicalTip','nextAction','requiredCaveat','evidenceIds','publishers','buyingIntent','scope','reason','priority','rankValue']
  if(!expected||fields.some(key=>JSON.stringify(expected[key])!==JSON.stringify(opportunity[key]))||JSON.stringify(expected.evidenceIds)!==JSON.stringify(pack.evidence.map(item=>item.id).sort()))throw new Error('Invalid growth state: opportunity binding')
  pack.drafts.forEach(draft=>{validateQueueDraft(draft,opportunity);if(opportunity.evidenceIds.some(id=>!draft.evidenceIds.includes(id)))throw new Error('Draft quality: all selected sources required')})
  return {practicalTip:true,demoLink:true,patternChecks:true,claimsIndependentlyVerified:false}
}
