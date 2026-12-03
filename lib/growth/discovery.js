import {z} from 'zod'
import {createHash} from 'node:crypto'
import {SALON_SOURCE,SALON_TOPICS,OCCUPATION_SOURCE} from './sources.js'
import {validateEvidence} from './domain.js'
export {SALON_SOURCE} from './sources.js'
export const DiscoveryInput=z.object({requestId:z.string().regex(/^[a-zA-Z0-9-]{8,80}$/),source:z.enum([SALON_SOURCE.id,OCCUPATION_SOURCE.id]).default(SALON_SOURCE.id)}).strict()
const DiscoveryResult=z.object({source:z.enum([SALON_SOURCE.id,OCCUPATION_SOURCE.id]),added:z.number().int().min(0).max(4),evidenceIds:z.array(z.string()).min(2).max(4),at:z.string().datetime(),coverage:z.string().min(8).max(250)}).strict()
export function validateDiscoveryResult(value,evidence){
  try{
    const result=DiscoveryResult.parse(value),items=result.evidenceIds.map(id=>evidence.find(item=>item.id===id))
    const research=result.source===SALON_SOURCE.id,count=research?4:2
    if(result.added>count||result.evidenceIds.length!==count||new Set(result.evidenceIds).size!==count||items.some(item=>item?.sourceKind!==(research?'licensed_research':'licensed_context'))||new Set(items.map(item=>research?item.provenance.topic:item.context.topic)).size!==count)throw new Error('Invalid references')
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
  const credits=[]
  if(evidence.some(item=>item.sourceKind==='licensed_research'))credits.push(`${SALON_SOURCE.attribution} ${SALON_SOURCE.reportUrl} · ${SALON_SOURCE.license}: ${SALON_SOURCE.licenseUrl} Figures describe the sample only.`)
  const context=evidence.filter(item=>item.sourceKind==='licensed_context')
  if(context.length)credits.push(`Adapted occupational-task summaries from O*NET® OnLine (USDOL/ETA). Ebenova paraphrased the tasks and added marketing suggestions; these changes are not approved, endorsed or tested by USDOL/ETA. ${[...new Set(context.map(item=>item.url))].join(' ')} · CC BY 4.0: ${OCCUPATION_SOURCE.licenseUrl}`)
  return credits.join('\n\n')
}

async function fetchPage(url,fetchImpl){
  const response=await fetchImpl(url,{redirect:'error',signal:AbortSignal.timeout(15000),headers:{accept:'text/html','user-agent':'EbenovaInsightsResearch/1.0 (+https://ebenova.net)'}})
  if(response.status!==200||!response.headers.get('content-type')?.includes('text/html')||(response.url&&response.url!==url))throw new Error('Official context unavailable')
  const reader=response.body?.getReader();if(!reader)throw new Error('Missing official context')
  let bytes=0;const chunks=[]
  try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>524288)throw new Error('Official context exceeds size limit');chunks.push(value)}}finally{await reader.cancel().catch(()=>{})}
  return Buffer.concat(chunks).toString('utf8')
}
export async function fetchOccupationContext({fetchImpl=fetch,now=new Date().toISOString()}={}){
  if(!Number.isFinite(Date.parse(now)))throw new Error('Invalid context date')
  const license=await fetchPage(OCCUPATION_SOURCE.rightsUrl,fetchImpl)
  if(!license.includes('O*NET OnLine Content License')||!license.includes(OCCUPATION_SOURCE.licenseUrl))throw new Error('Official license changed')
  const items=[]
  for(const task of OCCUPATION_SOURCE.tasks){
    const html=await fetchPage(task.url,fetchImpl)
    const text=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ')
    if(!html.includes('<title>'+task.code+' - ')||!html.includes(OCCUPATION_SOURCE.licenseUrl)||!text.includes(task.expected))throw new Error('Official task changed; review source')
    const fingerprint=createHash('sha256').update(task.code+task.expected).digest('hex')
    items.push(validateEvidence({id:`context-${task.topic}-${fingerprint.slice(0,12)}`,title:task.title,body:task.summary,sourceKind:'licensed_context',url:task.url,rightsConfirmed:true,observedAt:now,validUntil:new Date(Date.parse(now)+90*86400000).toISOString(),context:{sourceId:OCCUPATION_SOURCE.id,license:OCCUPATION_SOURCE.license,licenseUrl:OCCUPATION_SOURCE.licenseUrl,rightsUrl:OCCUPATION_SOURCE.rightsUrl,geography:'US',topic:task.topic,occupation:task.code,fingerprint,limitations:OCCUPATION_SOURCE.limitations}}))
  }
  return items
}
