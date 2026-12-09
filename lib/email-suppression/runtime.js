import express from 'express'
import {createProductionSuppression,ACQUISITION_DIRECTORY} from './production.js'
import {createBackupRuntime} from './backup-runtime.js'
import {createHostingerReader,createHostingerEventLookup} from './hostinger-reader.js'
import {createProviderIngress} from './ingress.js'
import {closedSuppressionResponses} from './responses.js'
// Nothing in this composition can send mail or remove suppression.
export async function createSuppressionRuntime({env,directory=ACQUISITION_DIRECTORY,ports={}}){
 let backup=null,sourceConnected=false,workflow=null
 const sourceReadiness=()=>sourceConnected&&env.ACQUISITION_HISTORY_RECONCILED==='true'
 const facade=await createProductionSuppression({env,directory,backupReadiness:async()=>(await backup?.health())?.healthy===true,sourceReadiness})
 if(!facade)return null
 workflow=facade.workflow
 try{backup=await createBackupRuntime({env,workflow,directory,...ports.backup})}catch{console.error('[suppression] Acquisition backup unavailable')}
 const router=express.Router()
 router.use(closedSuppressionResponses(()=>true))
 router.use((req,res,next)=>Object.keys(req.query).length?res.status(400).json({error:'Source overrides rejected'}):next())
 try{
  // Contract selection never grants provider access. Native lookup is tested
  // with synthetic ports; a real mailbox token/relay still needs scope review.
  const contract=env.ACQUISITION_HOSTINGER_CONTRACT,native=contract==='hostinger-message-id-v1'
  if(env.ACQUISITION_HOSTINGER_ENABLED==='true'&&(native||contract==='canonical-locator-v1')){
   const config={resourceId:env.ACQUISITION_HOSTINGER_RESOURCE_ID,mailbox:'info@ebenova.net',token:native?env.ACQUISITION_HOSTINGER_MAIL_TOKEN:env.ACQUISITION_HOSTINGER_READ_TOKEN}
   const reader=ports.mailboxReader||createHostingerReader({...config,workflow})
   const mailboxLookup=native?(ports.mailboxLookup||createHostingerEventLookup(config)):undefined
   router.use(createProviderIngress({workflow,mailbox:'info@ebenova.net',mailboxSecret:env.ACQUISITION_HOSTINGER_WEBHOOK_SECRET,mailboxReader:reader,mailboxLookup}))
   sourceConnected=true
  }
 }catch{console.error('[suppression] Acquisition source unavailable')}
 // Resend is deliberately not connected by environment alone. Account-wide
 // exposure requires its separate reviewed source scope before adding a binding.
 router.use((req,res)=>res.status(404).json({error:'Acquisition source not connected'}))
 const stop=backup?.start()||(()=>{})
 return {facade,router,stop,backup,health:async()=>{
  try{await workflow.store.read();return {healthy:sourceReadiness()&&workflow.store.durability().directorySynced&&!await workflow.store.recoveryRequired()&&(await backup?.health())?.healthy===true}}catch{return {healthy:false}}
 }}
}
