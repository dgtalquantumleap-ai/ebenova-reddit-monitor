import {createGrowthStore} from './store.js'
import {createGrowthWorkflow} from './workflow.js'
import {createGrowthApp} from './server.js'
import {createImageWorkflow} from './image-workflow.js'
import {createSchedulingWorkflow} from './scheduling.js'
import {createEditorialImporter} from './editorial.js'
import {frontDeskWeek} from '../../content/frontdesk-week-one.js'
import {WORKSPACE} from './domain.js'
import {dirname,join} from 'node:path'

// Only this internal workspace is released. No Meta adapter, provider key or
// generation switch is passed, even if the main app has provider credentials.
export async function createProductionGrowthGateway({env,authenticate,dataPath='/data/growth/state.json',secureCookies=true}){
 const matches=req=>req.path==='/growth'||req.path.startsWith('/growth/')||req.path==='/api/growth'||req.path.startsWith('/api/growth/')
 const unavailable={available:false,isOwner:()=>false,handle:(req,res,next)=>matches(req)?res.status(503).json({error:'Growth desk unavailable; existing Insights remains available'}):next()}
 if(env.GROWTH_DESK_ENABLED!=='true')return unavailable
 try{
  const owner=env.GROWTH_DESK_OWNER?.trim().toLowerCase(),origin=new URL(env.APP_URL)
  if(!owner||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner)||origin.origin!=='https://ebenova.org'||env.RAILWAY_VOLUME_MOUNT_PATH!=='/data'||(env.RAILWAY_REPLICA_COUNT&&env.RAILWAY_REPLICA_COUNT!=='1'))throw Error('Growth production configuration')
  const isOwner=email=>typeof email==='string'&&email.toLowerCase()===owner
  const store=await createGrowthStore(dataPath),editorialImport=createEditorialImporter({store})
  await editorialImport({workspace:WORKSPACE,principal:'internal-operator'},frontDeskWeek)
  const app=createGrowthApp({workflow:createGrowthWorkflow({store}),media:createImageWorkflow({store,directory:join(dirname(dataPath),'images'),enabled:false}),scheduler:createSchedulingWorkflow({store}),editorialImport,origin:origin.origin,secureCookies,liveEnabled:false,verifyLogin:async key=>{
   const auth=await authenticate({headers:{authorization:'Bearer '+key}})
   return auth.ok===true&&isOwner(auth.owner)
  }})
  return {available:true,isOwner,handle:(req,res,next)=>matches(req)?app(req,res,next):next()}
 }catch{
  console.error('[growth] Growth desk unavailable; existing Insights is unaffected')
  return unavailable
 }
}
