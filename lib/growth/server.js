import express from 'express'
import helmet from 'helmet'
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {readFile} from 'node:fs/promises'
import {WORKSPACE} from './domain.js'
import {socialPackage} from './social-package.js'
import {growthReadiness} from './readiness.js'
import {closedSuppressionResponses} from '../email-suppression/responses.js'
import {setupSourceCatalog} from '../setup-source-catalog.js'
const publicDir=fileURLToPath(new URL('../../public/',import.meta.url))

export function createGrowthApp({productionFunnel,observedFunnel,observedHandler,signupFunnel,business,businessMailbox,workflow,weeklyReview,weeklyIntakeEnabled=false,frontDeskResults,frontDeskResultHandler,outcomeTracking,campaignProfiles,buyerConversations,draftReview,backup,media,facebook,scheduler,editorialImport,signalPipeline,emailSuppression,acquisitionSuppression,password,verifyLogin,origin,secureCookies=true,liveEnabled=false}) {
  if(!verifyLogin&&(typeof password!=='string'||password.length<32)) throw new Error('A private staging access password of at least 32 characters is required')
  const allowedOrigin=new URL(origin).origin
  const actor={workspace:WORKSPACE,principal:'internal-operator'}
  const sessions=new Map();let loginAttempts=0;let loginWindow=Date.now()
  const app=express();app.disable('x-powered-by')
  app.use(closedSuppressionResponses(path=>/^\/api\/growth\/(?:acquisition-suppression|email-suppression)(?:\/|$)/i.test(path)))
  app.use(helmet({contentSecurityPolicy:{directives:{defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'"],imgSrc:["'self'"],connectSrc:["'self'"],formAction:["'self'"],upgradeInsecureRequests:secureCookies?[]:null}}}))
  app.use((req,res,next)=>{res.set('Cache-Control','no-store');next()})
  // Signed raw bodies must be verified before any nested app parses JSON.
  if(observedHandler)app.use(observedHandler)
  if(backup)app.use(backup)
  if(business)app.use((req,res,next)=>req.path==='/business'||req.path==='/business.js'||req.path==='/business.css'||req.path==='/api/business'||req.path.startsWith('/api/business/')?business.app(req,res,next):next())
  if(frontDeskResultHandler)app.use(frontDeskResultHandler)
  app.get('/health',(req,res)=>res.json({status:'ok',service:'insights-growth-staging',mode:'draft_only',distributionEnabled:false}))
  app.use('/api/growth/editorial/import',express.json({limit:'64kb'}))
  app.use(express.json({limit:'16kb'}))
  app.use('/api/growth',(req,res,next)=>{
    if(Object.keys(req.query).length) return res.status(400).json({error:'Query overrides are not supported'})
    if(req.method!=='GET'&&req.get('origin')!==allowedOrigin) return res.status(403).json({error:'Same-origin request required'})
    next()
  })
  app.post('/api/growth/login',async(req,res)=>{
    if(Date.now()-loginWindow>900000){loginWindow=Date.now();loginAttempts=0}
    if(++loginAttempts>10)return res.status(429).json({error:'Too many login attempts; try again in 15 minutes'})
    let accepted=false
    if(verifyLogin){
      const candidate=req.body?.apiKey
      if(typeof candidate==='string'&&candidate.length>=16&&candidate.length<=512){try{accepted=(await verifyLogin(candidate))===true}catch{accepted=false}}
    }else{
      const candidate=typeof req.body?.password==='string'?req.body.password:''
      const hash=value=>createHash('sha256').update(value).digest()
      accepted=timingSafeEqual(hash(candidate),hash(password))
    }
    if(!accepted)return res.status(401).json({error:verifyLogin?'Insights owner sign-in not accepted':'Access password not accepted'})
    const id=randomBytes(32).toString('hex'),csrf=randomBytes(24).toString('hex')
    for(const [key,value] of sessions)if(value.until<Date.now())sessions.delete(key)
    if(sessions.size>=10)return res.status(429).json({error:'Session limit reached'})
    sessions.set(id,{csrf,until:Date.now()+1800000})
    res.cookie('growth_session',id,{httpOnly:true,secure:secureCookies,sameSite:'strict',maxAge:1800000,path:'/'})
    res.json({csrf})
  })
  app.use('/api/growth',(req,res,next)=>{
    const token=(req.get('cookie')||'').split(';').map(part=>part.trim()).find(part=>part.startsWith('growth_session='))?.slice(15)
    const session=token?sessions.get(token):null
    if(!session||session.until<Date.now())return res.status(401).json({error:'Sign in to the owner workspace'})
    if(req.method!=='GET'&&req.get('x-csrf-token')!==session.csrf)return res.status(403).json({error:'Reload the workspace before saving'})
    req.growthSession={...session,token};next()
  })
  const handle=fn=>async(req,res)=>{
    try{await fn(req,res)}catch(error){
      const status=error.name==='ZodError'?400:/conflict|progress|version/.test(error.message)?409:/budget/.test(error.message)?429:/unavailable/.test(error.message)?503:400
      res.status(status).json({error:error.name==='ZodError'?'Invalid input; check the required fields':error.message})
    }
  }
  app.get('/api/growth/business-test-mailbox',(req,res)=>{
    if(!business||!businessMailbox)return res.status(404).json({error:'Synthetic mailboxes unavailable'})
    const messages=[...businessMailbox.values()].filter(m=>m.expiresAt>Date.now()&&m.email.endsWith('@example.invalid'))
    res.json({synthetic:true,messages})
  })
  app.get('/api/growth/acquisition-suppression/state',handle(async(req,res)=>{
    if(!acquisitionSuppression)return res.status(503).json({error:'Acquisition suppression staging is not connected'})
    res.json(await acquisitionSuppression.state())
  }))
  for(const action of ['command','check'])app.post('/api/growth/acquisition-suppression/'+action,handle(async(req,res)=>{
    if(!acquisitionSuppression)return res.status(503).json({error:'Acquisition suppression staging is not connected'})
    res.json(await acquisitionSuppression[action](req.body))
  }))
  // Uses the existing private staging session, origin and CSRF guards. No live
  // webhook or send route is registered; production does not inject this object.
  app.get('/api/growth/email-suppression/state',handle(async(req,res)=>{
    if(!emailSuppression)return res.status(503).json({error:'Suppression staging is not connected'})
    res.json(await emailSuppression.list(actor))
  }))
  for(const action of ['prepare','record','ingest','release','check','simulateDispatch','reconcile'])app.post('/api/growth/email-suppression/'+action,handle(async(req,res)=>{
    if(!emailSuppression)return res.status(503).json({error:'Suppression staging is not connected'})
    res.json(await emailSuppression[action](actor,req.body))
  }))
  app.get('/api/growth/state',handle(async(req,res)=>{
    const state=await workflow.state(actor)
    const readiness=growthReadiness(state,facebook?.status())
    delete state.scheduling
    for(const pack of Object.values(state.packs))pack.socialPackages=pack.drafts.map((_,index)=>{const {imagePrompt,backgroundPrompt,...content}=socialPackage(pack,index);return {...content,hasVisualBrief:!!imagePrompt}})
    delete state.draftReviews
    delete state.frontDeskResults
    delete state.weeklyReview
    delete state.signupFunnel
    delete state.observedFunnel
    res.json({...state,productionFunnel:productionFunnel?await productionFunnel.readOwnerState(actor):null,observedFunnel:observedFunnel?await observedFunnel.list(actor):null,signupFunnel:signupFunnel?await signupFunnel.list(actor):null,readiness,weeklyReviewEnabled:!!weeklyReview,frontDeskResults:frontDeskResults?await frontDeskResults.list(actor):null,outcomeTracking:outcomeTracking?await outcomeTracking.list(actor):null,campaignProfiles:campaignProfiles?await campaignProfiles.list(actor):null,buyerConversations:buyerConversations?await buyerConversations.list(actor):null,draftReview:draftReview?await draftReview.list(actor):null,scheduling:scheduler?await scheduler.list(actor):null,signalPipelineEnabled:!!signalPipeline,csrf:req.growthSession.csrf,aiEnabled:liveEnabled,imageEnabled:!!media?.enabled,imageAttemptLimit:2})
  }))
  app.get('/api/growth/funnel-production/state',handle(async(req,res)=>{if(!productionFunnel)return res.status(404).json({error:'Attention rehearsal disconnected'});res.json(await productionFunnel.readOwnerState(actor))}))
  app.post('/api/growth/funnel-attention/rehearse',handle(async(req,res)=>{if(!productionFunnel)return res.status(404).json({error:'Attention rehearsal disconnected'});res.json(await productionFunnel.rehearse(actor,req.body))}))
  app.get('/api/growth/funnel-observed/state',handle(async(req,res)=>{if(!observedFunnel)return res.status(404).json({error:'Observed staging funnel disconnected'});res.json(await observedFunnel.list(actor))}))
  app.post('/api/growth/funnel-observed/pause',handle(async(req,res)=>{if(!observedFunnel)return res.status(404).json({error:'Observed funnel off'});res.json(await observedFunnel.pause(actor,req.body))}))
  app.post('/api/growth/funnel-observed/flush',handle(async(req,res)=>{if(!observedFunnel)return res.status(404).json({error:'Observed staging funnel disconnected'});if(!req.body||Object.keys(req.body).length)return res.status(400).json({error:'No overrides allowed'});await observedFunnel.flush();res.json(await observedFunnel.list(actor))}))
  app.get('/api/growth/signup-funnel/state',handle(async(req,res)=>{
    if(!signupFunnel)return res.status(404).json({error:'Staging signup funnel unavailable'})
    res.json(await signupFunnel.list(actor))
  }))
  app.post('/api/growth/signup-funnel/rehearse',handle(async(req,res)=>{
    if(!signupFunnel)return res.status(404).json({error:'Staging signup funnel unavailable'})
    res.json(await signupFunnel.rehearse(actor,req.body))
  }))
  app.get('/api/growth/weekly-review',handle(async(req,res)=>{
    if(!weeklyReview)return res.status(404).json({error:'Weekly review is off'})
    res.json({...await weeklyReview.list(actor),intakeEnabled:weeklyIntakeEnabled===true,readinessConfigured:weeklyReview.readinessConfigured===true})
  }))
  app.post('/api/growth/weekly-review/intake',handle(async(req,res)=>{
    if(!weeklyReview||weeklyIntakeEnabled!==true)return res.status(404).json({error:'Prospect intake is off'})
    res.status(201).json(await weeklyReview.intake(actor,req.body))
  }))
  app.post('/api/growth/weekly-review/decision',handle(async(req,res)=>{
    if(!weeklyReview)return res.status(404).json({error:'Weekly review is off'})
    res.json(await weeklyReview.decide(actor,req.body))
  }))
  app.get('/api/growth/frontdesk-results/state',handle(async(req,res)=>{
    if(!frontDeskResults)return res.status(503).json({error:'Front Desk results are not connected'})
    res.json(await frontDeskResults.list(actor))
  }))
  app.get('/api/growth/tracking/state',handle(async(req,res)=>{
    if(!outcomeTracking)return res.status(503).json({error:'Tracking rehearsal is available only in staging'})
    res.json(await outcomeTracking.list(actor))
  }))
  for(const [path,method]of [['create','create'],['fixture','recordFixture'],['rehearse','rehearse']])app.post('/api/growth/tracking/'+path,handle(async(req,res)=>{
    if(!outcomeTracking)return res.status(503).json({error:'Tracking rehearsal is available only in staging'})
    res.json(await outcomeTracking[method](actor,req.body))
  }))
  app.get('/api/growth/campaign-profiles/:id',handle(async(req,res)=>{
    if(!campaignProfiles)return res.status(503).json({error:'Business-profile preparation is available only in staging'})
    res.json(await campaignProfiles.get(actor,req.params.id))
  }))
  app.post('/api/growth/campaign-profiles/save',handle(async(req,res)=>{
    if(!campaignProfiles)return res.status(503).json({error:'Business-profile preparation is available only in staging'})
    res.json(await campaignProfiles.save(actor,req.body))
  }))
  for(const command of ['create','update'])app.post('/api/growth/buyers/'+command,handle(async(req,res)=>{
    if(!buyerConversations)return res.status(503).json({error:'Buyer conversation pilot is available only in staging'})
    res.json(await buyerConversations[command](actor,req.body))
  }))
  app.post('/api/growth/draft-reviews/start',handle(async(req,res)=>{
    if(!draftReview?.enabled)return res.status(503).json({error:'AI drafting and checking disabled; no provider request was made'})
    res.json(await draftReview.start(actor,req.body))
  }))
  app.post('/api/growth/draft-reviews/review',handle(async(req,res)=>{
    if(!draftReview)return res.status(503).json({error:'AI copy review unavailable'})
    res.json(await draftReview.review(actor,req.body))
  }))
  app.post('/api/growth/signals/onet/connect',handle(async(req,res)=>{
    if(!signalPipeline)return res.status(503).json({error:'Source-to-draft pilot is not enabled in this workspace'})
    res.json(await signalPipeline.connect(actor,req.body))
  }))
  for(const action of ['prepare','approve','dispatch','reconcile','cancel','simulateDue'])app.post('/api/growth/facebook-simulation/'+action,handle(async(req,res)=>{
    if(!scheduler)return res.status(503).json({error:'Scheduling simulation unavailable'})
    res.json(await scheduler[action](actor,req.body))
  }))
  app.get('/api/growth/facebook-simulation/images/:id',handle(async(req,res)=>{
    if(!scheduler)return res.status(404).json({error:'Preview unavailable'})
    res.type('png').set('Content-Disposition','inline').send(await scheduler.image(actor,req.params.id))
  }))
  app.get('/api/growth/facebook/connection',handle(async(req,res)=>res.json(facebook?.status()||{configured:false,identityVerified:false,publishingEnabled:false})))
  app.post('/api/growth/facebook/connection/check',handle(async(req,res)=>{
    if(!req.body||Array.isArray(req.body)||Object.keys(req.body).length)return res.status(400).json({error:'Connection check accepts no overrides'})
    if(!facebook?.status().configured)return res.status(503).json({error:'Facebook connection not configured'})
    res.json(await facebook.check())
  }))
  app.post('/api/growth/images/generate',handle(async(req,res)=>{
    if(!media?.enabled)return res.status(503).json({error:'Image generation disabled; provider connection and spending approval required'})
    res.json(await media.generate(actor,req.body))
  }))
  app.get('/api/growth/images/:id',handle(async(req,res)=>{
    if(!media)return res.status(404).json({error:'Image not found'})
    const bytes=await media.read(actor,req.params.id);res.type('png').set('Content-Disposition','inline').send(bytes)
  }))
  app.get('/api/growth/templates/:packId/:index/:sourceHash',handle(async(req,res)=>{
    if(!media)return res.status(404).json({error:'Template unavailable'})
    const bytes=await media.template(actor,{...req.params,index:Number(req.params.index)})
    res.type('png').set('Content-Disposition','inline').send(bytes)
  }))
  app.post('/api/growth/evidence',handle(async(req,res)=>res.status(201).json(await workflow.addEvidence(actor,req.body))))
  app.post('/api/growth/editorial/import',handle(async(req,res)=>{
    if(!editorialImport)return res.status(503).json({error:'Editorial import unavailable'})
    res.json(await editorialImport(actor,req.body))
  }))
  app.post('/api/growth/discover',handle(async(req,res)=>res.json(await workflow.discover(actor,req.body))))
  app.post('/api/growth/opportunities/dismiss',handle(async(req,res)=>res.json(await workflow.dismiss(actor,req.body))))
  app.post('/api/growth/generate',handle(async(req,res)=>{
    if(!liveEnabled)return res.status(503).json({error:'Live AI drafting is disconnected; no provider request was made'})
    res.json(await workflow.generate(actor,req.body))
  }))
  app.post('/api/growth/packs/:id',handle(async(req,res)=>res.json(await workflow.edit(actor,req.params.id,req.body))))
  app.post('/api/growth/logout',(req,res)=>{sessions.delete(req.growthSession.token);res.clearCookie('growth_session',{path:'/'});res.json({ok:true})})
  for(const asset of ['funnel-production.js','observed-funnel.js','signup-funnel.js','signup-funnel.css','growth.js','growth-usability.js','growth-usability.css','growth-sample.js','growth-handoff.js','business-mailbox.js','growth.css','growth-pilot.css','growth-weekly.js','growth-weekly.css','insights-home.css','insights-home-pilot.css','insights-home.js'])app.get('/'+asset,(req,res)=>res.sendFile(asset,{root:publicDir}))
  app.get(['/growth/sample','/growth/sample/'],(req,res)=>res.sendFile('growth-sample.html',{root:publicDir}))
  app.get('/design-preview',handle(async(req,res)=>{
    const html=await readFile(new URL('../../public/dashboard-design-preview.html',import.meta.url),'utf8')
    const escape=text=>text.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
    const choices=setupSourceCatalog().filter(p=>p.selectable).map(p=>'<li>'+escape(p.label)+'</li>').join('')
    res.type('html').send(html.replace('<!--SOURCE_CHOICES-->',choices))
  }))
  for(const asset of ['dashboard-usability.css','dashboard-preview.css','mobile.css'])app.get('/'+asset,(req,res)=>res.sendFile(asset,{root:publicDir}))
  app.get('/dashboard-base-preview.css',handle(async(req,res)=>{
    const html=await readFile(new URL('../../public/dashboard.html',import.meta.url),'utf8')
    res.type('css').send(html.match(/<style>([\s\S]*?)<\/style>/)?.[1]||'')
  }))
  app.get('/site-preview',(req,res)=>res.sendFile('index.html',{root:publicDir}))
  app.get('/images/growth-walkins-example.png',(req,res)=>res.sendFile('images/growth-walkins-example.png',{root:publicDir}))
  app.get(['/','/growth','/growth/'],handle(async(req,res)=>{
    if(!verifyLogin)return res.sendFile('growth.html',{root:publicDir})
    const html=(await readFile(new URL('../../public/growth.html',import.meta.url),'utf8')).replace('<body>','<body data-login-mode="insights">').replace('Staging · Drafts only','Owner workspace · Drafts only').replace('Use the private staging password. Access expires after 30 minutes.','Open this desk from your Insights dashboard, or use your existing owner API key. Access expires after 30 minutes.').replace('Staging access password','Insights owner API key').replace('minlength="32"','minlength="16"').replace('class="brand" href="/"','class="brand" href="/dashboard"')
    res.type('html').send(html)
  }))
  app.use((req,res)=>res.status(404).json({error:'Not found; this service only prepares drafts'}))
  app.use((error,req,res,next)=>res.status(400).json({error:'Invalid request body'}))
  return app
}
