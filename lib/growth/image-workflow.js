import {z} from 'zod'
import {createHash,randomUUID} from 'node:crypto'
import {mkdir,open,readFile,rename} from 'node:fs/promises'
import {join} from 'node:path'
import {authorize} from './domain.js'
import {socialPackage} from './social-package.js'
import {generateOpenAIImage,generateCloudflareBackground,validatePng} from './image-provider.js'
import {renderSocialGraphic} from './image-template.js'
import {routeAIWithProviders} from '../ai-router.js'
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const digest=z.string().regex(/^[a-f0-9]{64}$/)
const Input=z.object({requestId:z.string().regex(/^[a-zA-Z0-9-]{8,80}$/),packId:z.string().uuid(),index:z.number().int().min(0).max(2),version:z.number().int().positive()}).strict()
const Asset=z.object({id:z.string().uuid(),packId:z.string().uuid(),index:z.number().int().min(0).max(2),sourceVersion:z.number().int().positive(),sourceHash:digest,sha256:digest,bytes:z.number().int().min(45).max(10485760),width:z.number().int().min(1).max(4096),height:z.number().int().min(1).max(4096),createdAt:z.string().datetime(),status:z.literal('review_required'),provider:z.enum(['openai','cloudflare_flux_schnell','synthetic_test']),altText:z.string().max(600).optional()}).strict()
const Run=z.object({status:z.enum(['running','complete','failed','interrupted']),inputHash:digest,packId:z.string().uuid(),index:z.number().int().min(0).max(2),sourceVersion:z.number().int().positive(),sourceHash:digest,at:z.string().datetime(),assetId:z.string().uuid().optional()}).strict()
const requestHash=({packId,index,version,sourceHash})=>hash(JSON.stringify({packId,index,version,sourceHash}))
export function validateMediaState(state,now){
  if(state.media===undefined){if(state.audit.some(event=>event.type==='image.reserved'))throw new Error('Invalid growth state: missing image ledger');state.media={attempts:0,runs:{},assets:{}}}
  const ledger=state.media
  try{
    z.object({attempts:z.number().int().min(0).max(2),runs:z.record(Run),assets:z.record(Asset)}).strict().parse(ledger)
    const entries=Object.entries(ledger.runs),events=state.audit.filter(event=>event.type==='image.reserved')
    if(entries.length!==ledger.attempts||events.length!==entries.length||new Set(events.map(event=>event.requestId)).size!==entries.length)throw new Error('quota')
    for(const [id,run]of entries){
      if(!/^[a-zA-Z0-9-]{8,80}$/.test(id)||!events.some(event=>event.requestId===id))throw new Error('run')
      if(!state.packs[run.packId]||run.inputHash!==requestHash({...run,version:run.sourceVersion}))throw new Error('request binding')
      if(run.status==='complete'&&!ledger.assets[run.assetId])throw new Error('asset')
      if(run.status==='complete')for(const field of ['packId','index','sourceVersion','sourceHash'])if(run[field]!==ledger.assets[run.assetId][field])throw new Error('asset binding')
      if(run.status==='running'){run.status='interrupted';state.audit.push({type:'image.interrupted',at:now()})}
    }
    for(const [id,asset]of Object.entries(ledger.assets))if(id!==asset.id||!state.packs[asset.packId]||!entries.some(([,run])=>run.status==='complete'&&run.assetId===id))throw new Error('binding')
  }catch{throw new Error('Invalid growth state: image ledger')}
}
export function createImageWorkflow({store,directory,generate,key,providerName='openai',accountId,spendApproved=false,fetchImpl=fetch,enabled=false,now=()=>new Date().toISOString()}){
  const known=['openai','cloudflare'].includes(providerName)
  const available=enabled&&known&&!!(generate||key)&&(providerName!=='cloudflare'||(spendApproved&&/^[a-f0-9]{32}$/.test(accountId||'')))
  const provider=generate?'synthetic_test':providerName==='cloudflare'?'cloudflare_flux_schnell':'openai'
  const call=generate||((prompt,content)=>providerName==='cloudflare'?generateCloudflareBackground({accountId,key,prompt,fetchImpl}).then(background=>renderSocialGraphic(content.graphic,background)):generateOpenAIImage({key,prompt,fetchImpl}))
  const templateCache=new Map();let templateWindow=0,templateCount=0
  const audit=(state,type,extra={})=>state.audit.push({type,principal:'internal-operator',at:now(),...extra})
  return {
    enabled:available,
    async template(actor,value){
      authorize(actor)
      const input=z.object({packId:z.string().uuid(),index:z.number().int().min(0).max(2),sourceHash:digest}).strict().parse(value)
      const state=await store.read(),pack=state.packs[input.packId]
      if(!pack)throw new Error('Pack not found')
      const content=socialPackage(pack,input.index)
      if(content.sourceHash!==input.sourceHash)throw new Error('Template source conflict; reload the saved draft')
      if(templateCache.has(input.sourceHash))return templateCache.get(input.sourceHash)
      const time=Date.parse(now());if(time-templateWindow>=60000){templateWindow=time;templateCount=0}
      if(++templateCount>12)throw new Error('Template rendering budget reached; try again in one minute')
      // Cache the promise as well as the result so simultaneous previews render once.
      const pending=renderSocialGraphic(content.graphic);templateCache.set(input.sourceHash,pending)
      if(templateCache.size>9)templateCache.delete(templateCache.keys().next().value)
      try{return await pending}catch(error){templateCache.delete(input.sourceHash);throw error}
    },
    async generate(actor,value){
      authorize(actor);const input=Input.parse(value)
      if(!available)throw new Error('Image generation disabled; provider connection and spending approval required')
      const reserved=await store.transact(state=>{
        const pack=state.packs[input.packId]
        if(!pack)throw new Error('Pack not found')
        if(pack.version!==input.version)throw new Error('Draft version conflict; reload before image generation')
        const content=socialPackage(pack,input.index)
        if(!content.imagePrompt)throw new Error('Visual brief required before image generation')
        const inputHash=requestHash({...input,sourceHash:content.sourceHash})
        const previous=state.media.runs[input.requestId]
        if(previous){if(previous.inputHash!==inputHash)throw new Error('Image request conflict');if(previous.status==='complete')return {asset:state.media.assets[previous.assetId]};throw new Error(previous.status==='running'?'Image generation in progress':'Previous image attempt '+previous.status+'; no automatic retry')}
        const existing=Object.values(state.media.assets).find(asset=>asset.sourceHash===content.sourceHash)
        if(existing)return {asset:existing}
        if(Object.values(state.media.runs).some(run=>run.status==='running'))throw new Error('Image generation in progress; reload after it finishes')
        if(state.media.attempts>=2)throw new Error('Staging image budget exhausted')
        state.media.attempts++;state.media.runs[input.requestId]={status:'running',inputHash,packId:input.packId,index:input.index,sourceVersion:input.version,sourceHash:content.sourceHash,at:now()};audit(state,'image.reserved',{requestId:input.requestId});return {content,attempt:state.media.attempts}
      })
      if(reserved.asset)return reserved.asset
      try{
        const routed=await routeAIWithProviders({GROWTH_IMAGE:{name:provider==='openai'?'gpt-image-2':provider==='cloudflare_flux_schnell'?'flux-1-schnell':'synthetic-image',available:()=>available,call:async({prompt})=>{try{const bytes=await call(prompt,reserved.content);validatePng(bytes);return bytes.toString('base64')}catch{throw new Error('Image provider failed')}}}},{task:'growth_social_image',prompt:providerName==='cloudflare'?reserved.content.backgroundPrompt:reserved.content.imagePrompt,costCap:async providerKey=>({allowed:available&&providerKey==='GROWTH_IMAGE'&&reserved.attempt<=2,used:reserved.attempt,max:2})})
        if(!routed.ok)throw new Error('Image generation unavailable')
        const bytes=Buffer.from(routed.text,'base64'),dimensions=validatePng(bytes),id=randomUUID()
        await mkdir(directory,{recursive:true});const temporary=join(directory,id+'.tmp'),target=join(directory,id+'.png'),file=await open(temporary,'wx',0o600)
        try{await file.writeFile(bytes);await file.sync()}finally{await file.close()}
        await rename(temporary,target)
        return await store.transact(state=>{
          const asset={id,packId:input.packId,index:input.index,sourceVersion:input.version,sourceHash:reserved.content.sourceHash,sha256:hash(bytes),bytes:bytes.length,...dimensions,createdAt:now(),status:'review_required',provider,...(providerName==='cloudflare'?{altText:reserved.content.graphic.altText}:{})}
          state.media.assets[id]=asset;Object.assign(state.media.runs[input.requestId],{status:'complete',assetId:id});audit(state,'image.completed',{requestId:input.requestId,assetId:id});return asset
        })
      }catch{
        await store.transact(state=>{state.media.runs[input.requestId].status='failed';audit(state,'image.failed',{requestId:input.requestId})})
        throw new Error('Image generation unavailable or invalid; no automatic retry or publication')
      }
    },
    async read(actor,id){
      authorize(actor);if(!z.string().uuid().safeParse(id).success)throw new Error('Image not found')
      const state=await store.read(),asset=state.media.assets[id];if(!asset)throw new Error('Image not found')
      let bytes;try{bytes=await readFile(join(directory,id+'.png'))}catch{throw new Error('Image integrity check failed')}
      if(bytes.length!==asset.bytes||hash(bytes)!==asset.sha256)throw new Error('Image integrity check failed')
      validatePng(bytes);return bytes
    },
  }
}
