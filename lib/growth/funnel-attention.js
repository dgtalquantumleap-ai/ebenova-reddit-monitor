import {createHash} from 'node:crypto'
import {z} from 'zod'

const MINUTE=60000,WINDOW=7*86400000,STALL=30*MINUTE,LIMIT=50
const Row=z.object({source:z.enum(['website','canada','us']),received:z.number().int().nonnegative(),event:z.object({schema:z.literal(1),environment:z.literal('production'),eventId:z.string().uuid(),journeyId:z.string().uuid(),market:z.enum(['CA','US','unknown']),businessCountry:z.enum(['CA','US']).nullable(),type:z.enum(['visit','signup_clicked','signup_started','validation_failed','signup_created','internal_validation']),occurredAt:z.string().datetime(),reference:z.string().regex(/^[a-f0-9]{64}$/)}).strict()}).strict()

// Read model only: no timers, mutations, contact lookup, provider call or inference
// about a person's intent. A matching native account creation is terminal.
export function signupAttention(input,{now=Date.now(),recoveryHold=false}={}){
 if(!Number.isSafeInteger(now)||now<0||!Array.isArray(input))throw Error('Attention observations unavailable')
 const result={status:recoveryHold?'recovery_limited':'available',generatedAt:new Date(now).toISOString(),windowDays:7,incompleteAfterMinutes:30,total:recoveryHold?null:0,inProgress:recoveryHold?null:0,truncated:false,items:[]}
 if(recoveryHold)return result
 const groups=new Map(),website=new Map(),nativeJourneys=new Set()
 const group=(source,id)=>{const key=source+':'+id;if(!groups.has(key))groups.set(key,{source,id,events:[]});return groups.get(key)}
 for(const raw of input){
  const {source,event:e,received}=Row.parse(raw),at=Date.parse(e.occurredAt)
  if(received<=now-WINDOW||at<=now-WINDOW||at>now+MINUTE||received>now+MINUTE||['visit','internal_validation'].includes(e.type))continue
  if(source==='website'){
   if(e.type!=='signup_clicked')throw Error('Attention source invalid')
   const prior=website.get(e.journeyId);if(!prior||at<prior.at)website.set(e.journeyId,{type:e.type,at})
  }else{
   if(!['signup_started','validation_failed','signup_created'].includes(e.type))throw Error('Attention source invalid')
   group(source,e.journeyId).events.push({type:e.type,at});nativeJourneys.add(e.journeyId)
  }
 }
 for(const g of groups.values())if(website.has(g.id))g.events.push(website.get(g.id))
 for(const [id,e]of website)if(!nativeJourneys.has(id))group('website',id).events.push(e)
 for(const g of groups.values()){
  if(g.events.some(e=>e.type==='signup_created'))continue
  const failed=g.events.some(e=>e.type==='validation_failed'),last=g.events.reduce((a,b)=>b.at>a.at||b.at===a.at&&b.type==='validation_failed'?b:a)
  if(!failed&&now-last.at<STALL){result.inProgress++;continue}
  const steps=Object.fromEntries(['signup_clicked','signup_started','validation_failed','signup_created'].map(type=>[type,g.events.some(e=>e.type===type)]))
  result.items.push({code:createHash('sha256').update('signup-attention-v1\n'+g.source+'\n'+g.id).digest('hex').slice(0,16),source:g.source,status:failed?'validation_failed':'possibly_left',category:failed?'form_validation':'no_account_observed',lastStep:last.type,lastObservedAt:new Date(Math.min(now,last.at)).toISOString(),steps})
 }
 result.items.sort((a,b)=>(a.status==='validation_failed'?0:1)-(b.status==='validation_failed'?0:1)||a.lastObservedAt.localeCompare(b.lastObservedAt)||a.code.localeCompare(b.code))
 result.total=result.items.length;result.truncated=result.total>LIMIT;result.items=result.items.slice(0,LIMIT)
 return result
}
