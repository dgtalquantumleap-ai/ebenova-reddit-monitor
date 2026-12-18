import {signupAttention} from './funnel-attention.js'

const WINDOW=7*86400000
// Reuses the existing seven-day ledger. No new identifiers, timer, transport or
// recovery state. A backup without raw journeys can never establish success.
export function verifyNextSignup(rows,{after,now,recoveryHold=false}){
 const armedAt=Date.parse(after)
 if(!Number.isSafeInteger(armedAt)||!Number.isSafeInteger(now)||armedAt>now)throw Error('Invalid verification window')
 const base={armedAt:new Date(armedAt).toISOString(),expiresAt:new Date(armedAt+WINDOW).toISOString()}
 if(recoveryHold)return {...base,status:'recovery_limited'}
 if(now>=armedAt+WINDOW)return {...base,status:'expired'}
 // Validate all retained rows before trusting them; never turn corrupt history
 // into an all-clear. Fresh receipt and occurrence are both required.
 signupAttention(rows,{now})
 const candidates=rows.filter(r=>['canada','us'].includes(r.source)&&r.event.type==='signup_created'&&r.received>=armedAt&&Date.parse(r.event.occurredAt)>=armedAt&&r.received<=now&&Date.parse(r.event.occurredAt)<=now)
 // Stable sort preserves ledger insertion order for arrivals in the same ms.
 candidates.sort((a,b)=>a.received-b.received)
 const first=candidates[0]
 if(!first)return {...base,status:'waiting'}
 const linked=rows.filter(r=>r.event.journeyId===first.event.journeyId&&(r.source===first.source||r.source==='website'))
 const earlier=linked.filter(r=>r.source===first.source&&['signup_started','validation_failed'].includes(r.event.type))
 const cleared=signupAttention(linked,{now}).total===0
 return {...base,status:earlier.length&&cleared?'verified':'linkage_limited',source:first.source,observedAt:new Date(first.received).toISOString(),accountObserved:true,linkedStartObserved:earlier.some(r=>r.event.type==='signup_started'),validationFailureObserved:earlier.some(r=>r.event.type==='validation_failed'),matchingIssueCleared:earlier.length?cleared:null}
}
