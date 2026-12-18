import {z} from 'zod'
import {authorize} from './domain.js'
import {signupAttention} from './funnel-attention.js'

// In-memory, labelled fixtures only. No provider, old ledger, saved draft or
// customer record is read or written by these staging rehearsal controls.
export function createAttentionStaging(env,{now=Date.now}={}){
 if(env.GROWTH_FUNNEL_ATTENTION_ENABLED!=='true')return undefined
 if(env.GROWTH_STAGE_MODE!=='staging'||env.GROWTH_FUNNEL_EMAIL_ENABLED!=='false'||env.GROWTH_BUSINESS_REAL_SIGNIN_ENABLED==='true'||env.RAILWAY_PROJECT_ID&&env.RAILWAY_PROJECT_ID!=='e66d82fa-8946-4b97-9b4d-cedfbb15a0d3')throw Error('Synthetic attention requires isolated staging with email off')
 let scenario='review';const base=now(),id=n=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`
 const row=(source,type,minutes,journey,n)=>({source,received:base,event:{schema:1,environment:'production',eventId:id(n),journeyId:id(journey),market:'CA',businessCountry:null,type,occurredAt:new Date(base-minutes*60000).toISOString(),reference:'f'.repeat(64)}})
 const fixtures=[row('website','signup_clicked',55,1,11),row('canada','signup_started',54,1,12),row('canada','validation_failed',50,1,13),row('us','signup_started',40,2,14),row('website','signup_clicked',70,3,15),row('canada','signup_started',2,4,16)]
 return {
  async readOwnerState(actor){
   authorize(actor);const rows=scenario==='resolved'?[...fixtures,row('canada','signup_created',0,1,17),row('us','signup_created',0,2,18),row('canada','signup_created',0,3,19)]:fixtures
   const attention=scenario==='unavailable'?{status:'unavailable',items:[],total:null,inProgress:null}:signupAttention(rows,{now:now(),recoveryHold:scenario==='recovery'})
   return {synthetic:true,trackingScope:'all',types:{visit:5,signup_clicked:3,signup_started:3},accounts:scenario==='resolved'?{CA:2,US:1}:{},email:{},emailDispatchEnabled:false,paused:true,attention,humanApprovalRequired:true,publishingEnabled:false,outreachPaused:true}
  },
  async rehearse(actor,input){authorize(actor);scenario=z.object({scenario:z.enum(['review','resolved','recovery','unavailable'])}).strict().parse(input).scenario;return {synthetic:true,scenario,emailDispatchEnabled:false,publishingEnabled:false,humanApprovalRequired:true,outreachPaused:true}}
 }
}
