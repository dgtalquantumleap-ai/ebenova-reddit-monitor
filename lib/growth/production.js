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
import {createFrontDeskResults,createFrontDeskResultHandler} from './frontdesk-results.js'
import {createProductionMultiResults} from './multi-production.js'
import {createSuppressionRuntime} from '../email-suppression/runtime.js'
import express from 'express'
import {createProductionFunnel,FUNNEL_PATH} from './funnel-production.js'
import {readFunnelBackup,maintainFunnelStorage} from './funnel-production-store.js'
import {createProductionBusiness} from '../business/production.js'
import {readBusinessBackup} from '../business/store.js'
import {readPilotMailBackup} from '../business/pilot-mail.js'

// Owner-only AI copies are separately gated. No Meta adapter or image provider
// is connected, and the earlier pack-generation path remains disabled.
export async function createProductionGrowthGateway({env,authenticate,dataPath='/data/growth/state.json',secureCookies=true,generateCopy,suppressionDirectory,suppressionPorts,funnelDirectory}){
 const businessPath=req=>req.path==='/business'||req.path==='/business.js'||req.path==='/business.css'||req.path==='/api/business'||req.path.startsWith('/api/business/')
 const multiPath=req=>req.path==='/integrations/frontdesk/workspaces'||req.path==='/api/growth/workspace-results'
 const acquisitionPath=req=>req.path==='/health/acquisition-suppression'||req.path.startsWith('/integrations/acquisition/')
 const matches=req=>businessPath(req)||req.path==='/health/signup-funnel'||req.path==='/health/signup-funnel-maintenance'||req.path===FUNNEL_PATH||acquisitionPath(req)||multiPath(req)||req.path==='/integrations/frontdesk/results'||req.path==='/internal/growth-backup'||req.path==='/growth'||req.path.startsWith('/growth/')||req.path==='/api/growth'||req.path.startsWith('/api/growth/')
 const unavailable={available:false,isOwner:()=>false,handle:(req,res,next)=>req.path==='/health/acquisition-suppression'?res.set('Cache-Control','no-store').status(503).json({healthy:false}):matches(req)?res.status(503).json({error:'Growth desk unavailable; existing Insights remains available',...(/^\/api\/growth\/acquisition-suppression(?:\/|$)/i.test(req.path)||acquisitionPath(req)?{canSend:false,sendingEnabled:false}:{})}):next()}
 if(env.GROWTH_DESK_ENABLED!=='true')return unavailable
 let business,businessFailed=false,funnel,retentionTimer,retentionClosed=false,retentionHealthy=false,retentionAt=0;
 try{
  const owner=env.GROWTH_DESK_OWNER?.trim().toLowerCase(),origin=new URL(env.APP_URL)
  if(!owner||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner)||origin.origin!=='https://ebenova.org'||env.RAILWAY_VOLUME_MOUNT_PATH!=='/data'||(env.RAILWAY_REPLICA_COUNT&&env.RAILWAY_REPLICA_COUNT!=='1'))throw Error('Growth production configuration')
  const isOwner=email=>typeof email==='string'&&email.toLowerCase()===owner
  const resultEnabled=env.GROWTH_FRONTDESK_LIVE_ENABLED==='true'
  if(resultEnabled&&(env.GROWTH_FRONTDESK_LIVE_WORKSPACE!=='86fefa18-cb54-4ca7-85ed-2215267afcc1'||env.GROWTH_FRONTDESK_SANDBOX_ENABLED==='true'))throw Error('Internal-only result scope')
  const store=await createGrowthStore(dataPath),editorialImport=createEditorialImporter({store})
  const businessDirectory=join(dirname(dataPath),'business-workspaces-production')
  try{business=await createProductionBusiness({env,directory:businessDirectory,secureCookies})}catch{businessFailed=true;console.error('[business] Business access unavailable; existing workspaces unaffected')}
  try{funnel=await createProductionFunnel({env,directory:funnelDirectory||join(dirname(dataPath),env.GROWTH_FUNNEL_PRODUCTION_SCOPE==='internal'?'funnel-production-internal':'funnel-production')})}catch{console.error('[funnel] Production telemetry unavailable; existing workflows unaffected')}
  const funnelHandler=funnel?.router||((req,res,next)=>req.path===FUNNEL_PATH?res.status(503).json({error:'Funnel unavailable'}):next())
  const multi=await createProductionMultiResults({env,store,authenticate})
  const frontDeskResults=resultEnabled?await createFrontDeskResults({store,workspaceId:env.GROWTH_FRONTDESK_LIVE_WORKSPACE,environment:'live'}):undefined
  const frontDeskResultHandler=createFrontDeskResultHandler({results:frontDeskResults,enabled:resultEnabled,secret:env.GROWTH_FRONTDESK_LIVE_SECRET})
  await editorialImport({workspace:WORKSPACE,principal:'internal-operator'},frontDeskWeek)
  const draftCheckEnabled=env.GROWTH_DRAFT_CHECK_ENABLED==='true'&&!!env.GROQ_API_KEY&&!!env.DEEPSEEK_API_KEY&&growthProviderConfigurationApproved(env)
  const draftReview=createDraftReviewWorkflow({store,enabled:draftCheckEnabled,...(generateCopy?{generate:generateCopy}:{})})
  const maintenanceBackup=env.GROWTH_FUNNEL_PRODUCTION_BACKUP_ENABLED==='true';
  const ledgerDirectory=()=>{
   if(!['internal','all'].includes(env.GROWTH_FUNNEL_PRODUCTION_SCOPE))throw Error('Explicit ledger scope required')
   return funnelDirectory||join(dirname(dataPath),env.GROWTH_FUNNEL_PRODUCTION_SCOPE==='internal'?'funnel-production-internal':'funnel-production')
  }
  const retentionEnabled=env.GROWTH_FUNNEL_PRODUCTION_MAINTENANCE_ENABLED==='true'
  const retain=async()=>{try{if(funnel?.enabled)await funnel.expire();else await maintainFunnelStorage(ledgerDirectory());retentionHealthy=true;retentionAt=Date.now()}catch{retentionHealthy=false;retentionAt=0;console.error('[funnel] Retention unavailable')}}
  const scheduleRetention=()=>{if(retentionClosed)return;retentionTimer=setTimeout(async()=>{await retain();scheduleRetention()},86400000-Date.now()%86400000);retentionTimer.unref()}
  if(retentionEnabled){await retain();scheduleRetention()}
  const readLedgerBackup=async()=>{
   if(funnel?.enabled)return {...await funnel.snapshot(),events:[]};
   return readFunnelBackup(ledgerDirectory());
  };
  const readBusiness=async()=>{if(businessFailed)throw Error('Business backup unavailable');return business?business.snapshot():readBusinessBackup(businessDirectory,{scope:'production'})}
  const backup=createGrowthBackupHandler({readSnapshot:async()=>{const businessState=await readBusiness(),businessMail=business?await business.mailSnapshot():await readPilotMailBackup(businessDirectory);return {...await store.read(),...(businessMail?{businessPilotMail:businessMail}:{}),...(businessState?{businessWorkspacesProduction:businessState}:{}),...(funnel?.enabled||maintenanceBackup?{funnelProduction:await readLedgerBackup()}:{})}},...(funnel?.enabled||maintenanceBackup?{maxBytes:8*1024*1024}:{}),enabled:env.GROWTH_BACKUP_ENABLED==='true',secret:env.GROWTH_BACKUP_SECRET,publicKey:env.GROWTH_BACKUP_PUBLIC_KEY,scope:'production'})
  let suppression=null
  try{suppression=await createSuppressionRuntime({env,...(suppressionDirectory?{directory:suppressionDirectory}:{}),ports:suppressionPorts})}catch{console.error('[suppression] Acquisition ledger unavailable; sending remains disabled')}
  const acquisitionSuppression=suppression?.facade
  const app=createGrowthApp({business,productionFunnel:funnel?.enabled?funnel:undefined,funnelHandler,workflow:createGrowthWorkflow({store}),acquisitionSuppression,frontDeskResults,frontDeskResultHandler,draftReview,backup,media:createImageWorkflow({store,directory:join(dirname(dataPath),'images'),enabled:false}),scheduler:createSchedulingWorkflow({store}),editorialImport,origin:origin.origin,secureCookies,liveEnabled:false,verifyLogin:async key=>{
   const auth=await authenticate({headers:{authorization:'Bearer '+key}})
   return auth.ok===true&&isOwner(auth.owner)
  }})
  const sources=async(req,res)=>{
   if(req.path==='/health/acquisition-suppression'){
    let healthy=false;try{healthy=!Object.keys(req.query).length&&['GET','HEAD'].includes(req.method)&&(await suppression?.health())?.healthy===true}catch{}
    return res.set('Cache-Control','no-store').status(healthy?200:503).json({healthy})
   }
   if(!suppression)return res.status(404).json({error:'Provider route not connected',sendingEnabled:false,canSend:false})
   // Express mount strips only this fixed prefix; original raw body is untouched.
   return sourceRouter(req,res)
  }
  const sourceRouter=express.Router()
  if(suppression)sourceRouter.use('/integrations/acquisition',suppression.router)
  return {available:true,isOwner,close:async()=>{retentionClosed=true;clearTimeout(retentionTimer);await business?.close();await suppression?.stop();await funnel?.close()},handle:(req,res,next)=>businessPath(req)&&!business?res.set('Cache-Control','no-store').status(businessFailed?503:404).json({error:'Business access is not open',emailDispatchEnabled:false}):req.path==='/health/signup-funnel-maintenance'?(()=>{const at=Date.now(),healthy=retentionEnabled&&retentionHealthy&&retentionAt<=at&&at-retentionAt<26*3600000&&!Object.keys(req.query).length&&['GET','HEAD'].includes(req.method);return res.set('Cache-Control','no-store').status(healthy?200:503).json({healthy})})():req.path==='/health/signup-funnel'?(()=>{let healthy=false;try{healthy=!Object.keys(req.query).length&&['GET','HEAD'].includes(req.method)&&funnel?.health()?.healthy===true}catch{}return res.set('Cache-Control','no-store').status(healthy?200:503).json({healthy})})():acquisitionPath(req)?sources(req,res).catch(()=>res.status(503).json(req.path==='/health/acquisition-suppression'?{healthy:false}:{error:'Acquisition source unavailable',canSend:false,sendingEnabled:false})):multiPath(req)?(multi?multi.router(req,res,next):res.sendStatus(404)):matches(req)?app(req,res,next):next()}
 }catch{
  retentionClosed=true;clearTimeout(retentionTimer);
  await funnel?.close();
  await business?.close();
  console.error('[growth] Growth desk unavailable; existing Insights is unaffected')
  return unavailable
 }
}
