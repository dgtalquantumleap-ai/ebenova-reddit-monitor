import express from 'express'
import {createSvixVerifier} from './svix.js'
import {createResendAdapter,createMailboxAdapter} from './adapters.js'
import {closedSuppressionResponses} from './responses.js'
// Composition only: not mounted by production or hosted staging. Provider setup
// and credential grants remain separate approvals. Mount BEFORE JSON parsing.
export function createProviderIngress({workflow,resendSecrets,mailbox,mailboxSecret,mailboxReader,mailboxLookup}){
 const router=express.Router()
 const owned=path=>/^\/providers\/(?:resend|hostinger)(?:\/|$)/i.test(path)
 router.use(closedSuppressionResponses(owned))
 if(resendSecrets){
  const verify=createSvixVerifier({secrets:resendSecrets}),adapter=createResendAdapter({workflow,verify})
  router.post('/providers/resend',express.raw({type:'application/json',limit:'64kb'}),async(req,res)=>{
   if(!Buffer.isBuffer(req.body))return res.status(400).json({error:'Original raw body required'})
   const headers={id:req.get('svix-id'),timestamp:req.get('svix-timestamp'),signature:req.get('svix-signature')}
   try{verify(req.body,headers)}catch(error){return res.status(error instanceof SyntaxError?400:403).json({error:'Webhook rejected'})}
   try{await adapter.receive(req.body,headers);res.status(202).json({accepted:true,sendingEnabled:false})}catch{res.status(503).json({error:'Receipt not committed; retry required'})}
  })
 }
 if(mailbox){
  const adapter=createMailboxAdapter({workflow,mailbox,secret:mailboxSecret,reader:mailboxReader,resolveLocator:mailboxLookup})
  router.post('/providers/hostinger',express.json({limit:mailboxLookup?'16kb':'4kb'}),async(req,res)=>{
   const token=(req.get('authorization')||'').replace(/^Bearer /,'')
   try{await adapter.receive(req.body,token);res.status(202).json({accepted:true,sendingEnabled:false})}catch(error){res.status(error.message==='Unauthorized mailbox notification'?403:503).json({error:'Mailbox receipt not accepted'})}
  })
 }
 router.use((req,res,next)=>owned(req.path)?res.status(404).json({error:'Provider route not found'}):next())
 router.use((error,req,res,next)=>{res.status(error.status===413?413:400).json({error:'Provider request rejected'})})
 return router
}
