import {z} from 'zod'
import {randomUUID} from 'node:crypto'
import {authorize,validatePack} from './domain.js'
import {OCCUPATION_SOURCE} from './sources.js'
import {buildReviewQueue,validateQueuePack,DEMO_URL} from './review-queue.js'
import {creditForEvidence} from './discovery.js'
const Connection=z.object({source:z.literal(OCCUPATION_SOURCE.id),requestId:z.string().uuid(),discoveryRequestId:z.string().regex(/^signal-[a-f0-9-]{36}$/),at:z.string().datetime(),status:z.enum(['running','complete','failed','interrupted']),packId:z.string().uuid().optional()}).strict()
export function validateSignalState(state,now){
 try{
  if(state.signalConnection===undefined){if(state.audit.some(e=>e.type?.startsWith('signal.'))||Object.values(state.packs).some(p=>p.signalConnectionId))throw Error('Missing connection');state.signalConnection=null}
  const c=state.signalConnection,reservations=state.audit.filter(e=>e.type==='signal.reserved'),packs=Object.values(state.packs).filter(p=>p.signalConnectionId)
  if(c===null){if(reservations.length||packs.length)throw Error('Orphaned connection');return}
  Connection.parse(c)
  if(c.discoveryRequestId!==`signal-${c.requestId}`||reservations.length!==1||reservations[0].requestId!==c.requestId)throw Error('Invalid reservation')
  if(c.status==='complete'){
   const p=state.packs[c.packId],r=state.discovery.runs[c.discoveryRequestId]
   if(packs.length!==1||p?.signalConnectionId!==c.requestId||p.model!=='source_template_v1'||r?.status!=='complete'||r.source!==c.source||!state.audit.some(e=>e.type==='signal.completed'&&e.packId===p.id&&e.requestId===c.requestId))throw Error('Invalid complete connection')
  }else if(packs.length||c.packId)throw Error('Unexpected pack')
  if(c.status==='running'){c.status='interrupted';state.audit.push({type:'signal.interrupted',requestId:c.requestId,at:now()})}
 }catch{throw Error('Invalid signal connection state; restore storage before starting')}
}
export function createSignalPipeline({store,workflow,now=()=>new Date().toISOString()}){
 return {async connect(actor,value){
  authorize(actor);const input=z.object({requestId:z.string().uuid()}).strict().parse(value)
  const cached=await store.transact(s=>{
   const previous=s.signalConnection
   if(previous){
    if(previous.status==='complete'){
     const evidence=s.packs[previous.packId]?.evidence
     if(!evidence?.length||evidence.some(e=>!e.rightsConfirmed||Date.parse(now())-Date.parse(e.observedAt)>90*86400000||(e.validUntil&&Date.parse(e.validUntil)<=Date.parse(now()))))throw Error('Saved source context is stale or expired; review before reconnecting')
     return previous
    }
    throw Error(`Source connection ${previous.status}; no automatic retry`)
   }
   s.signalConnection={source:OCCUPATION_SOURCE.id,requestId:input.requestId,discoveryRequestId:`signal-${input.requestId}`,at:now(),status:'running'}
   s.audit.push({type:'signal.reserved',requestId:input.requestId,principal:actor.principal,at:now()});return null
  })
  if(cached)return cached
  try{
   await workflow.discover(actor,{requestId:`signal-${input.requestId}`,source:OCCUPATION_SOURCE.id})
   return await store.transact(s=>{
    const sourceEvidence=s.evidence.filter(e=>e.id==='owned-frontdesk'||(e.context?.sourceId===OCCUPATION_SOURCE.id&&e.context.topic==='records'))
    const opportunity=buildReviewQueue({evidence:sourceEvidence,packs:{},dismissals:{}},now()).items.find(item=>item.topic==='callback')
    if(!opportunity)throw Error('Source context unavailable or stale')
    const evidence=opportunity.evidenceIds.map(id=>s.evidence.find(e=>e.id===id))
    if(evidence.some(e=>!e)||!evidence.some(e=>e.context?.sourceId===OCCUPATION_SOURCE.id&&e.context.topic==='records'))throw Error('Missing source evidence')
    const classified=item=>({...item,evidenceClass:'unverified_interpretation'})
    const drafts=['linkedin','facebook','instagram'].map((channel,index)=>({channel,title:'A useful callback handoff',body:[['A practical staff-handoff check.','What should a callback note include?','Give your next callback a clear starting point.'][index],opportunity.practicalTip,`Ebenova Front Desk can answer business questions and capture callback requests. Explore ${DEMO_URL}`].join(' '),evidenceIds:opportunity.evidenceIds,visualBrief:{format:'single_image',headline:'Give callbacks useful context',concept:'A branded illustrative callback question card. No real client identity, testimonial, invented outcome or booking promise.',altText:'Ebenova Front Desk card illustrating a callback question. Callback requests captured for staff; demo at ebenova.net.'}}))
    const content=validatePack({themes:[{title:'Callback handoff content angle',observation:'O*NET describes barber client-record tasks in the US. This establishes occupational context only; no customer complaint or buying intent was observed.',hypothesis:'An editorial callback checklist may be useful to salon and barbershop owners; this is a content hypothesis, not proven demand.',evidenceIds:opportunity.evidenceIds}],drafts,websiteBrief:{title:'A practical callback checklist',body:'Proposed educational content: explain how staff can record the reason for a call and a preferred callback time. This is advice, not a finding that a business or its website has a problem.',evidenceIds:opportunity.evidenceIds}},evidence)
    const pack={...content,id:randomUUID(),workspace:actor.workspace,createdAt:now(),version:1,mode:'draft_only',claimsVerified:false,reviewRequired:true,model:'source_template_v1',signalConnectionId:input.requestId,evidence:structuredClone(evidence),synthetic:false,opportunity,sourceCredits:drafts.map(d=>creditForEvidence(evidence.filter(e=>d.evidenceIds.includes(e.id)))),themes:content.themes.map(classified),drafts:content.drafts.map(d=>({...classified(d),status:'draft'})),websiteBrief:classified(content.websiteBrief)}
    pack.qualityChecks=validateQueuePack(pack,opportunity)
    s.packs[pack.id]=pack;Object.assign(s.signalConnection,{status:'complete',packId:pack.id})
    s.audit.push({type:'signal.completed',requestId:input.requestId,packId:pack.id,principal:actor.principal,at:now()});return s.signalConnection
   })
  }catch{
   await store.transact(s=>{s.signalConnection.status='failed';s.audit.push({type:'signal.failed',requestId:input.requestId,principal:actor.principal,at:now()})})
   throw Error('Official source connection failed; no draft created and no automatic retry')
  }
 }}
}
