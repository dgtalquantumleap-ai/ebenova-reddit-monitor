import {z} from 'zod'
import {createHash} from 'node:crypto'
import {SALON_SOURCE,SALON_TOPICS} from './sources.js'
import {validateEvidence} from './domain.js'
export {SALON_SOURCE} from './sources.js'
export const DiscoveryInput=z.object({requestId:z.string().regex(/^[a-zA-Z0-9-]{8,80}$/)}).strict()
const DiscoveryResult=z.object({source:z.literal(SALON_SOURCE.id),added:z.number().int().min(0).max(4),evidenceIds:z.array(z.string()).length(4),at:z.string().datetime(),coverage:z.string().min(8).max(250)}).strict()
export function validateDiscoveryResult(value,evidence){
  try{
    const result=DiscoveryResult.parse(value),items=result.evidenceIds.map(id=>evidence.find(item=>item.id===id))
    if(new Set(result.evidenceIds).size!==4||items.some(item=>item?.sourceKind!=='licensed_research')||new Set(items.map(item=>item.provenance.topic)).size!==4)throw new Error('Invalid references')
    return result
  }catch{throw new Error('Invalid growth state: discovery result')}
}
const Dataset=z.object({
  edition:z.literal(SALON_SOURCE.edition),source:z.literal('corpus'),sample:z.literal(false),sampleSize:z.literal(193),
  license:z.literal(SALON_SOURCE.license),licenseUrl:z.literal(SALON_SOURCE.licenseUrl),url:z.literal(SALON_SOURCE.reportUrl),
  scannedAt:z.string().datetime(),publishedAt:z.string().datetime(),
  questions:z.array(z.object({id:z.string().max(40),passPct:z.number().int().min(0).max(100)})).min(4).max(30),
})
export function normalizeSalonResearch(value,now=new Date().toISOString()) {
  const data=Dataset.parse(value),published=Date.parse(data.publishedAt),scanned=Date.parse(data.scannedAt),instant=Date.parse(now)
  if(!Number.isFinite(instant)||published>instant||scanned>published||instant-published>365*86400000)throw new Error('Research dates require review')
  if(new Set(data.questions.map(item=>item.id)).size!==data.questions.length)throw new Error('Duplicate research topic')
  const questions=data.questions.filter(item=>SALON_TOPICS[item.id])
  if(questions.length!==4)throw new Error('Research coverage changed; review the source')
  return questions.sort((a,b)=>a.passPct-b.passPct).map(item=>{
    const fingerprint=createHash('sha256').update(JSON.stringify({edition:data.edition,scannedAt:data.scannedAt,id:item.id,passPct:item.passPct})).digest('hex')
    return validateEvidence({id:`research-${item.id}-${fingerprint.slice(0,12)}`,title:SALON_TOPICS[item.id],
      body:`Clikiti's October 2026 audit: ${item.passPct}% of 193 sampled US salon/barbershop websites answered this client question; ${100-item.passPct}% did not. This measures website information, not complaints or lost sales.`,
      sourceKind:'licensed_research',url:SALON_SOURCE.reportUrl,observedAt:now,rightsConfirmed:true,validUntil:new Date(published+365*86400000).toISOString(),
      provenance:{sourceId:SALON_SOURCE.id,dataUrl:SALON_SOURCE.dataUrl,license:SALON_SOURCE.license,licenseUrl:SALON_SOURCE.licenseUrl,publishedAt:data.publishedAt,sampleSize:193,geography:'US',topic:item.id,passPct:item.passPct,gapPct:100-item.passPct,fingerprint,limitations:SALON_SOURCE.limitations},
    })
  })
}
export async function fetchSalonResearch({fetchImpl=fetch,now=new Date().toISOString()}={}) {
  const response=await fetchImpl(SALON_SOURCE.dataUrl,{redirect:'error',signal:AbortSignal.timeout(15000),headers:{accept:'application/json','user-agent':'EbenovaInsightsResearch/1.0 (+https://ebenova.net)'}})
  if(!response.ok||response.status!==200||!response.headers.get('content-type')?.toLowerCase().includes('application/json'))throw new Error('Permitted source unavailable')
  if(response.url&&response.url!==SALON_SOURCE.dataUrl)throw new Error('Unexpected source URL')
  const reader=response.body?.getReader();if(!reader)throw new Error('Source has no data')
  let bytes=0;const chunks=[]
  try{for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>131072)throw new Error('Source exceeds size limit');chunks.push(value)}}finally{await reader.cancel().catch(()=>{})}
  return normalizeSalonResearch(JSON.parse(Buffer.concat(chunks).toString('utf8')),now)
}
export function creditForEvidence(evidence) {
  return evidence.some(item=>item.sourceKind==='licensed_research')?`${SALON_SOURCE.attribution} ${SALON_SOURCE.reportUrl} · ${SALON_SOURCE.license}: ${SALON_SOURCE.licenseUrl} Figures describe the sample only.`:''
}
