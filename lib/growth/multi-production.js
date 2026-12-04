import {z} from 'zod'
import {createHash} from 'node:crypto'
import {createMultiResults,createMultiResultsRouter} from './multi-results.js'

const slug=z.string().regex(/^[a-z][a-z0-9-]{2,63}$/)
const Reader=z.object({ownerHash:z.string().regex(/^[a-f0-9]{64}$/),principal:slug,tenantId:slug}).strict()
export async function createProductionMultiResults({env,store,authenticate,expectedEnvironment='live'}){
 if(env.GROWTH_MULTI_RESULTS_ENABLED!=='true')return null
 const enrollments=JSON.parse(env.GROWTH_MULTI_RESULTS_ENROLLMENTS||'null')
 const readers=z.array(Reader).min(1).max(64).parse(JSON.parse(env.GROWTH_MULTI_RESULTS_READERS||'null'))
 if(!['live','sandbox'].includes(expectedEnvironment)||typeof authenticate!=='function'||new Set(readers.map(r=>r.ownerHash)).size!==readers.length||!Array.isArray(enrollments)||enrollments.some(e=>e.environment!==expectedEnvironment))throw Error('Production reader configuration invalid')
 const results=await createMultiResults({store,enrollments})
 for(const reader of readers)if(!enrollments.some(e=>e.tenantId===reader.tenantId&&e.readers.includes(reader.principal)))throw Error('Reader membership invalid')
 const router=createMultiResultsRouter({results,enabled:true,ingestionEnabled:env.GROWTH_MULTI_RESULTS_INGEST_ENABLED!=='false',keys:{CA:env.GROWTH_MULTI_RESULTS_CA_SECRET,US:env.GROWTH_MULTI_RESULTS_US_SECRET},authenticate:async req=>{
  // Authenticate only an explicit bearer key. A payload, query, cookie or
  // unverified owner header must never select the tenant or reader identity.
  const bearer=req.headers.authorization
  if(typeof bearer!=='string'||!/^Bearer [^\s]{16,512}$/.test(bearer))return null
  const auth=await authenticate({headers:{authorization:bearer}})
  if(auth?.ok!==true||typeof auth.owner!=='string')return null
  const ownerHash=createHash('sha256').update(auth.owner.trim().toLowerCase()).digest('hex')
  const reader=readers.find(r=>r.ownerHash===ownerHash)
  return reader?{principal:reader.principal,tenantId:reader.tenantId}:null
 }})
 return {router}
}
