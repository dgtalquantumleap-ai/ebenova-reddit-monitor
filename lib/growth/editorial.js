import {z} from 'zod'
import {createHash,randomUUID} from 'node:crypto'
import {authorize,validatePack,WORKSPACE} from './domain.js'
const Metadata=z.object({requestId:z.string().uuid(),day:z.number().int().min(1).max(7),title:z.string().trim().min(8).max(100)}).strict()
const Input=z.object({requestId:z.string().uuid(),entries:z.array(z.object({day:Metadata.shape.day,title:Metadata.shape.title,pack:z.unknown()}).strict()).length(7)}).strict()
const Record=z.object({inputHash:z.string().regex(/^[a-f0-9]{64}$/),packIds:z.array(z.string().uuid()).length(7),at:z.string().datetime()}).strict()
export function validateEditorialState(state){
 try{
  if(state.editorialImports===undefined){
   if(state.audit.some(e=>e.type==='editorial.imported')||Object.values(state.packs).some(p=>p.editorial))throw Error('Missing ledger')
   state.editorialImports={}
  }
  const records=z.record(z.string().uuid(),Record).parse(state.editorialImports),entries=Object.entries(records),audit=state.audit.filter(e=>e.type==='editorial.imported')
  if(entries.length>4||entries.length!==audit.length||new Set(audit.map(e=>e.requestId)).size!==entries.length)throw Error('Audit mismatch')
  const ids=entries.flatMap(([,r])=>r.packIds)
  if(new Set(ids).size!==ids.length)throw Error('Duplicate pack reference')
  for(const [requestId,r]of entries){
   if(!audit.some(e=>e.requestId===requestId))throw Error('Missing audit')
   r.packIds.forEach((id,i)=>{const p=state.packs[id],m=Metadata.parse(p?.editorial);if(m.requestId!==requestId||m.day!==i+1||p.model!=='editorial_assisted'||p.evidence.some(e=>e.sourceKind!=='owned_website'))throw Error('Invalid pack reference')})
  }
  for(const p of Object.values(state.packs))if(p.editorial&&!ids.includes(p.id))throw Error('Orphaned editorial pack')
 }catch{throw Error('Invalid editorial state; restore storage before starting')}
}
export function createEditorialImporter({store,now=()=>new Date().toISOString()}){
 return async(actor,value)=>{
  authorize(actor);const input=Input.parse(value)
  if(new Set(input.entries.map(e=>e.day)).size!==7)throw Error('Include each day exactly once')
  const inputHash=createHash('sha256').update(JSON.stringify(input)).digest('hex')
  return store.transact(s=>{
   const prior=s.editorialImports[input.requestId]
   if(prior){if(prior.inputHash!==inputHash)throw Error('Editorial request conflict');return prior}
   if(Object.keys(s.editorialImports).length>=4)throw Error('Editorial staging limit reached')
   const createdAt=now()
   const packs=input.entries.sort((a,b)=>a.day-b.day).map(entry=>{
    const evidenceIds=[...new Set([...(entry.pack?.themes||[]),...(entry.pack?.drafts||[]),entry.pack?.websiteBrief].flatMap(item=>item?.evidenceIds||[]))]
    const evidence=evidenceIds.map(id=>s.evidence.find(e=>e.id===id))
    if(evidence.some(e=>!e||e.sourceKind!=='owned_website'||!e.rightsConfirmed||(e.validUntil&&Date.parse(e.validUntil)<=Date.parse(now()))||Date.parse(now())-Date.parse(e.observedAt)>90*86400000))throw Error('Editorial drafts require current owned product evidence')
    const content=validatePack(entry.pack,evidence)
    if(content.drafts.some(d=>!d.visualBrief||!d.body.includes('https://ebenova.net/#demo')))throw Error('Every editorial draft needs a visual brief and demo link')
    const classify=item=>({...item,evidenceClass:'unverified_interpretation'})
    return {...content,id:randomUUID(),workspace:WORKSPACE,createdAt,version:1,mode:'draft_only',claimsVerified:false,reviewRequired:true,model:'editorial_assisted',evidence:structuredClone(evidence),synthetic:false,sourceCredits:['','',''],themes:content.themes.map(classify),drafts:content.drafts.map(d=>({...classify(d),status:'draft'})),websiteBrief:classify(content.websiteBrief),editorial:{requestId:input.requestId,day:entry.day,title:entry.title}}
   })
   for(const p of packs)s.packs[p.id]=p
   const result={inputHash,packIds:packs.map(p=>p.id),at:now()};s.editorialImports[input.requestId]=result
   s.audit.push({type:'editorial.imported',requestId:input.requestId,principal:actor.principal,at:now(),packCount:7})
   return result
  })
 }
}
