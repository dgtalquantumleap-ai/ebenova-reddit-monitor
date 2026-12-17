import { mkdir, readFile, rename, open } from 'node:fs/promises'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { WORKSPACE,validateEvidence,validatePack } from './domain.js'
import { seeds } from './seeds.js'
import {validateDiscoveryResult,creditForEvidence} from './discovery.js'
import {SALON_SOURCE,OCCUPATION_SOURCE} from './sources.js'
import {validateQueuePack} from './review-queue.js'
import {validateMediaState} from './image-workflow.js'
import {validateSchedulingState} from './scheduling.js'
import {validateEditorialState} from './editorial.js'
import {validateSignalState} from './signal-pipeline.js'
import {validateDraftReviewState} from './draft-review.js'
import {validateBuyerConversationState} from './buyer-conversations.js'
import {validateCampaignProfileState} from './campaign-profiles.js'
import {validateOutcomeTrackingState} from './outcome-tracking.js'
import {validateFrontDeskResults} from './frontdesk-results.js'
import {validateWeeklyReviewState} from './weekly-review.js'
import {validateSignupFunnel} from './signup-funnel.js'
import {validateObservedFunnel} from './observed-funnel.js'

export async function createGrowthStore(path,{now=()=>new Date().toISOString()}={}) {
  await mkdir(dirname(path),{recursive:true})
  let state
  try { state=JSON.parse(await readFile(path,'utf8')) } catch(error) {
    if(error.code!=='ENOENT') throw new Error('Invalid growth state; restore storage before starting')
    state={schema:1,workspace:WORKSPACE,evidence:structuredClone(seeds),packs:{},requests:{},attempts:0,audit:[]}
  }
  if(state.schema!==1 || state.workspace!==WORKSPACE || !Array.isArray(state.evidence) || !Array.isArray(state.audit) || !state.requests || !state.packs || !Number.isInteger(state.attempts) || state.attempts<0) throw new Error('Invalid growth state')
  state.evidence.forEach(validateEvidence)
  if(state.dismissals===undefined){if(state.audit.some(event=>event.type==='opportunity.dismissed'))throw new Error('Invalid growth state: missing dismissals');state.dismissals={}}
  if(!state.dismissals||typeof state.dismissals!=='object'||Array.isArray(state.dismissals))throw new Error('Invalid growth state: dismissals')
  const dismissed=Object.entries(state.dismissals),dismissalEvents=state.audit.filter(event=>event.type==='opportunity.dismissed')
  if(dismissed.length!==dismissalEvents.length||new Set(dismissalEvents.map(event=>event.opportunityId)).size!==dismissed.length)throw new Error('Invalid growth state: dismissal ledger')
  for(const [id,value]of dismissed)if(!/^angle-[a-z]+-[a-f0-9]{12}$/.test(id)||!value||Object.keys(value).length!==1||!Number.isFinite(Date.parse(value.at))||!dismissalEvents.some(event=>event.opportunityId===id))throw new Error('Invalid growth state: dismissal')
  if(state.discovery===undefined){
    if(state.audit.some(event=>event.type==='discovery.reserved'))throw new Error('Invalid growth state: missing discovery ledger')
    state.discovery={attempts:0,runs:{}}
  }
  if(!state.discovery||!Number.isInteger(state.discovery.attempts)||state.discovery.attempts<0||state.discovery.attempts>3||!state.discovery.runs||Array.isArray(state.discovery.runs))throw new Error('Invalid growth state: discovery')
  const discoveryEntries=Object.entries(state.discovery.runs),discoveryReservations=state.audit.filter(event=>event.type==='discovery.reserved')
  if(state.discovery.attempts!==discoveryEntries.length||state.discovery.attempts!==discoveryReservations.length||new Set(discoveryReservations.map(event=>event.requestId)).size!==discoveryEntries.length)throw new Error('Invalid growth state: discovery quota')
  for(const [id,run]of discoveryEntries){
    if(!/^[a-zA-Z0-9-]{8,80}$/.test(id)||!run||!Number.isFinite(Date.parse(run.at))||!['running','complete','failed','interrupted'].includes(run.status)||!discoveryReservations.some(event=>event.requestId===id))throw new Error('Invalid growth state: discovery ledger')
    if(run.source!==undefined&&![SALON_SOURCE.id,OCCUPATION_SOURCE.id].includes(run.source))throw new Error('Invalid growth state: discovery source')
    if(run.status==='complete'){validateDiscoveryResult(run.result,state.evidence);if(run.result.source!==(run.source||SALON_SOURCE.id))throw new Error('Invalid growth state: discovery source mismatch')}
    if(run.status==='running'){run.status='interrupted';state.audit.push({type:'discovery.interrupted',at:now()})}
  }
  const records=value=>value&&typeof value==='object'&&!Array.isArray(value)
  if(!records(state.requests)||!records(state.packs))throw new Error('Invalid growth state')
  const requests=Object.entries(state.requests)
  const reservations=state.audit.filter(event=>event.type==='generation.reserved')
  if(state.attempts!==requests.length || state.attempts!==reservations.length || state.attempts>5 || new Set(reservations.map(event=>event.requestId)).size!==requests.length)throw new Error('Invalid growth state: quota ledger mismatch')
  for(const [id,request]of requests){
    if(!/^[a-zA-Z0-9-]{8,80}$/.test(id)||!records(request)||!/^[a-f0-9]{64}$/.test(request.inputHash)||!['running','complete','failed','interrupted'].includes(request.status)||!Number.isFinite(Date.parse(request.at))||!reservations.some(event=>event.requestId===id))throw new Error('Invalid growth state: request ledger')
    if(request.status==='complete'&&!state.packs[request.packId])throw new Error('Invalid growth state: missing pack')
  }
  validateEditorialState(state)
  validateSignalState(state,now)
  for(const [id,pack]of Object.entries(state.packs)){
    const generated=requests.some(([,request])=>request.status==='complete'&&request.packId===id)
    const origins=Number(generated)+Number(!!pack.editorial)+Number(!!pack.signalConnectionId)
    if(pack.id!==id||pack.workspace!==WORKSPACE||pack.mode!=='draft_only'||pack.claimsVerified!==false||!Number.isInteger(pack.version)||pack.version<1||!Array.isArray(pack.evidence)||origins!==1)throw new Error('Invalid growth state: pack')
    pack.evidence.forEach(validateEvidence)
    const clean=items=>items.map(({evidenceClass,...item})=>item)
    validatePack({themes:clean(pack.themes),drafts:pack.drafts.map(({status,evidenceClass,...draft})=>{if(!['draft','reviewed','rejected'].includes(status))throw new Error('Invalid growth state: draft status');return draft}),websiteBrief:clean([pack.websiteBrief])[0]},pack.evidence)
    pack.sourceCredits=pack.drafts.map(draft=>creditForEvidence(pack.evidence.filter(item=>draft.evidenceIds.includes(item.id))))
    if(pack.opportunity)pack.qualityChecks=validateQueuePack(pack,pack.opportunity)
  }
  validateMediaState(state,now)
  validateSchedulingState(state,now)
  validateDraftReviewState(state,now)
  validateBuyerConversationState(state)
  validateCampaignProfileState(state)
  validateOutcomeTrackingState(state)
  validateFrontDeskResults(state)
  validateWeeklyReviewState(state)
  validateSignupFunnel(state)
  validateObservedFunnel(state)
  async function persist(next) {
    const temporary=`${path}.${randomUUID()}.tmp`
    const handle=await open(temporary,'wx',0o600)
    try {await handle.writeFile(JSON.stringify(next));await handle.sync()} finally {await handle.close()}
    await rename(temporary,path)
  }
  for(const request of Object.values(state.requests)) if(request.status==='running') {
    request.status='interrupted';state.audit.push({type:'generation.interrupted',at:now()})
  }
  await persist(state)
  let queue=Promise.resolve()
  return {
    async read(){await queue;return structuredClone(state)},
    transact(fn){
      const operation=queue.then(async()=>{
        const next=structuredClone(state)
        const result=await fn(next)
        await persist(next);state=next;return structuredClone(result)
      })
      queue=operation.catch(()=>{})
      return operation
    },
  }
}
