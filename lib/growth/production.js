import {createGrowthStore} from './store.js'
import {createGrowthWorkflow} from './workflow.js'
import {createGrowthApp} from './server.js'
import {createImageWorkflow} from './image-workflow.js'
import {createSchedulingWorkflow} from './scheduling.js'
import {createEditorialImporter} from './editorial.js'
import {frontDeskWeek} from '../../content/frontdesk-week-one.js'
import {WORKSPACE} from './domain.js'
import {createDraftReviewWorkflow} from './draft-review.js'
import {dirname,join} from 'node:path'
import {growthProviderConfigurationApproved} from '../ai-router.js'
import {createGrowthBackupHandler} from './backup.js'

// Owner-only AI copies are separately gated. No Meta adapter or image provider
// is connected, and the earlier pack-generation path remains disabled.
export async function createProductionGrowthGateway({env,authenticate,dataPath='/data/growth/state.json',secureCookies=true,generateCopy}){
 const matches=req=>req.path==='/internal/growth-backup'||req.path==='/growth'||req.path.startsWith('/growth/')||req.path==='/api/growth'||req.path.startsWith('/api/growth/')
 const unavailable={available:false,isOwner:()=>false,handle:(req,res,next)=>matches(req)?res.status(503).json({error:'Growth desk unavailable; existing Insights remains available'}):next()}
 if(env.GROWTH_DESK_ENABLED!=='true')return unavailable
 try{
  const owner=env.GROWTH_DESK_OWNER?.trim().toLowerCase(),origin=new URL(env.APP_URL)
  if(!owner||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner)||origin.origin!=='https://ebenova.org'||env.RAILWAY_VOLUME_MOUNT_PATH!=='/data'||(env.RAILWAY_REPLICA_COUNT&&env.RAILWAY_REPLICA_COUNT!=='1'))throw Error('Growth production configuration')
  const isOwner=email=>typeof email==='string'&&email.toLowerCase()===owner
  const store=await createGrowthStore(dataPath),editorialImport=createEditorialImporter({store})
  await editorialImport({workspace:WORKSPACE,principal:'internal-operator'},frontDeskWeek)
  const draftCheckEnabled=env.GROWTH_DRAFT_CHECK_ENABLED==='true'&&!!env.GROQ_API_KEY&&!!env.DEEPSEEK_API_KEY&&growthProviderConfigurationApproved(env)
  const draftReview=createDraftReviewWorkflow({store,enabled:draftCheckEnabled,...(generateCopy?{generate:generateCopy}:{})})
  const backup=createGrowthBackupHandler({readSnapshot:()=>store.read(),enabled:env.GROWTH_BACKUP_ENABLED==='true',secret:env.GROWTH_BACKUP_SECRET,publicKey:env.GROWTH_BACKUP_PUBLIC_KEY,scope:'production'})
  const app=createGrowthApp({workflow:createGrowthWorkflow({store}),draftReview,backup,media:createImageWorkflow({store,directory:join(dirname(dataPath),'images'),enabled:false}),scheduler:createSchedulingWorkflow({store}),editorialImport,origin:origin.origin,secureCookies,liveEnabled:false,verifyLogin:async key=>{
   const auth=await authenticate({headers:{authorization:'Bearer '+key}})
   return auth.ok===true&&isOwner(auth.owner)
  }})
  return {available:true,isOwner,handle:(req,res,next)=>matches(req)?app(req,res,next):next()}
 }catch{
  console.error('[growth] Growth desk unavailable; existing Insights is unaffected')
  return unavailable
 }
}
