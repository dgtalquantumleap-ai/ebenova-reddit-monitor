import {lstat,mkdir} from 'node:fs/promises'
import {dirname} from 'node:path'
import {createSuppressionWorkflow} from './workflow.js'
export const ACQUISITION_SENDER='info@ebenova.net'
export const ACQUISITION_DIRECTORY='/data/acquisition-suppression/ledger'
const ownerIdentity=value=>{
 if(typeof value!=='string'||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))throw Error('Suppression owner unavailable')
 return value.toLowerCase()
}
// Operator-only CLI, never called from startup or an HTTP request.
export async function provisionSuppression({directory=ACQUISITION_DIRECTORY,owner,storeOptions={}}){
 owner=ownerIdentity(owner)
 for(const path of [directory,directory+'.identity',directory+'.lock']){
  try{await lstat(path)}catch(error){if(error.code==='ENOENT')continue;throw error}
  throw Error('Suppression provision requires an unused destination')
 }
 await mkdir(dirname(directory),{recursive:true})
 return createSuppressionWorkflow({directory,owner,sender:ACQUISITION_SENDER,storeOptions:{...storeOptions,provision:true}})
}
export async function createProductionSuppression({env,directory=ACQUISITION_DIRECTORY,backupReadiness=async()=>false,sourceReadiness=()=>false}){
 if(env.ACQUISITION_SUPPRESSION_ENABLED!=='true')return null
 const owner=ownerIdentity(env.GROWTH_DESK_OWNER?.trim()),actor=Object.freeze({principal:owner})
 // Open existing only. All failures are contained by the Growth composition.
 const workflow=await createSuppressionWorkflow({directory,owner,sender:ACQUISITION_SENDER,backupReadiness})
 return {workflow,
  state:async()=>({...await workflow.state(actor),canSend:false}),
  command:input=>workflow.command(actor,input),
  check:async input=>{
   const result=await workflow.check(actor,input)
   let ready=false;try{ready=await sourceReadiness()===true}catch{}
   return {...result,eligible:result.eligible&&ready,reasons:[...result.reasons,...(ready?[]:['source_readiness_unverified'])],canSend:false,sendingEnabled:false}
  },
 }
}
