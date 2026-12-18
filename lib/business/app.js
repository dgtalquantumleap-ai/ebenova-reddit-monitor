import express from 'express'
import helmet from 'helmet'
import {randomBytes,createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {z} from 'zod'
import {createBusinessStore} from './store.js'
const publicDir=fileURLToPath(new URL('../../public/',import.meta.url)),hex=()=>randomBytes(32).toString('hex'),hash=s=>createHash('sha256').update(s).digest('hex')
export async function createBusinessApp({directory,origin,secureCookies=true,mode='staging',enrolledEmails=[],allowedEmails=[],deliverLogin,realRecipient,isEnrolled,restore,now=()=>Date.now()}={}){
 if(!['staging','production'].includes(mode))throw Error('Business mode required')
 const allowed=new Set(allowedEmails.map(x=>x.trim().toLowerCase()))
 if([...allowed].some(x=>!x.endsWith('@example.invalid')))throw Error('Only synthetic staging businesses may sign in')
 if(realRecipient!==undefined){if(realRecipient!=='info@ebenova.net')throw Error('Only the approved internal staging recipient is allowed');allowed.add(realRecipient)}
 const site=new URL(origin).origin
 if(mode==='production'){
  if(site!=='https://ebenova.org'||allowed.size)throw Error('Production business identity scope invalid')
  for(const email of z.array(z.string().trim().toLowerCase().email().max(254)).max(5).parse(enrolledEmails)){if(email.endsWith('@example.invalid'))throw Error('Synthetic production enrollment rejected');allowed.add(email)}
 }
 const admitted=async email=>isEnrolled?await isEnrolled(email)===true:allowed.has(email)
 const store=await createBusinessStore(directory,{restore,now,scope:mode}),app=express(),sessions=new Map(),challenges=new Map(),rates=new Map()
 app.disable('x-powered-by');app.use(helmet({referrerPolicy:{policy:'no-referrer'},contentSecurityPolicy:{directives:{defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'"],connectSrc:["'self'"],formAction:["'self'"],upgradeInsecureRequests:secureCookies?[]:null}}}));app.use((req,res,next)=>{res.set('Cache-Control','no-store');next()});app.use(express.json({limit:'8kb'}))
 const cookie=(req,name)=>(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1)||''
 const options={httpOnly:true,secure:secureCookies,sameSite:'strict',path:'/'}
 const handle=fn=>async(req,res)=>{try{await fn(req,res)}catch(e){res.status(e.name==='ZodError'?400:e.status||503).json({error:e.name==='ZodError'?'Check the required fields':e.status?e.message:'Workspace unavailable; try again later'})}}
 app.use('/api/business',(req,res,next)=>{if(Object.keys(req.query).length)return res.status(400).json({error:'Query overrides are not allowed'});if(req.method!=='GET'&&req.get('origin')!==site)return res.status(403).json({error:'Same-origin request required'});next()})
 app.post('/api/business/auth/start',handle(async(req,res)=>{
  const {email,sample}=z.object({email:z.string().trim().toLowerCase().email().max(254),sample:z.object({name:z.string().max(80),caption:z.string().min(1).max(1500).refine(s=>s.trim().length>0)}).strict().optional()}).strict().parse(req.body)
  if(!deliverLogin)return res.status(503).json({error:'Sign-in email delivery is not connected'})
  for(const [k,r]of rates)if(r.until<=now())rates.delete(k)
  const key='email:'+hash(email),ipKey='ip:'+hash(req.socket.remoteAddress||'unknown'),rate=rates.get(key)||{count:0,until:now()+3600000},ip=rates.get(ipKey)||{count:0,until:now()+3600000};if(rate.count>=3||ip.count>=10||rates.size>=100)return res.status(429).json({error:'Too many requests; try again later'});rate.count++;ip.count++;rates.set(key,rate);rates.set(ipKey,ip)
  const intent=hex();res.cookie('business_intent',intent,{...options,maxAge:600000})
  if(await admitted(email)){
   for(const [k,c]of challenges)if(c.until<=now()||c.email===email)challenges.delete(k)
   if(challenges.size>=100)return res.status(429).json({error:'Sign-in limit reached'})
   const token=hex();challenges.set(hash(token),{email,intent:hash(intent),until:now()+600000,...(sample?{sample}:{})})
   try{await deliverLogin({email,token,url:site+'/business#token='+token})}catch{challenges.delete(hash(token));return res.status(503).json({error:'Sign-in email could not be delivered'})}
  }
  res.status(202).json({message:mode==='production'?'If this address is enrolled, a sign-in link has been requested. Open it in this browser within ten minutes.':'If this address is enrolled for the staging test, a sign-in link is ready. Open it in this browser within ten minutes.'})
 }))
 app.post('/api/business/auth/finish',handle(async(req,res)=>{
  const {token}=z.object({token:z.string().regex(/^[a-f0-9]{64}$/)}).strict().parse(req.body),id=hash(token),c=challenges.get(id)
  if(!c||c.until<=now()||c.intent!==hash(cookie(req,'business_intent'))||!await admitted(c.email))return res.status(401).json({error:'Sign-in link expired or belongs to another browser. Request a new link.'})
  challenges.delete(id);for(const [k,s]of sessions)if(s.until<=now()||s.email===c.email)sessions.delete(k)
  if(sessions.size>=100)return res.status(429).json({error:'Session limit reached'})
  const session=hex(),csrf=hex();sessions.set(hash(session),{email:c.email,csrf,until:now()+1800000});res.clearCookie('business_intent',options);res.cookie('insights_business',session,{...options,maxAge:1800000});res.json({csrf,sample:c.sample||null})
 }))
 app.use('/api/business',async(req,res,next)=>{try{const s=sessions.get(hash(cookie(req,'insights_business')));if(!s||s.until<=now()||!await admitted(s.email))return res.status(401).json({error:'Sign in to your business workspace'});if(req.method!=='GET'&&req.get('x-csrf-token')!==s.csrf)return res.status(403).json({error:'Reload before saving'});req.business=s;next()}catch{res.status(503).json({error:'Business access unavailable'})}})
 app.get('/api/business/me',handle(async(req,res)=>res.json({email:req.business.email,csrf:req.business.csrf,workspaces:await store.list(req.business.email),humanApprovalRequired:true,publishingEnabled:false,outreachPaused:true})))
 app.post('/api/business/logout',handle(async(req,res)=>{sessions.delete(hash(cookie(req,'insights_business')));res.clearCookie('insights_business',options);res.json({ok:true})}))
 app.post('/api/business/workspaces',handle(async(req,res)=>res.status(201).json(await store.command(req.business.email,'workspace',req.body))))
 app.get('/api/business/workspaces/:id',handle(async(req,res)=>res.json(await store.workspace(req.business.email,req.params.id))))
 app.post('/api/business/workspaces/:id/drafts',handle(async(req,res)=>res.status(201).json(await store.command(req.business.email,'draft',req.body,req.params.id))))
 app.post('/api/business/workspaces/:id/drafts/:draft',handle(async(req,res)=>res.json(await store.command(req.business.email,'edit',req.body,req.params.id,req.params.draft))))
 app.get('/business',async(req,res,next)=>{try{let html=await (await import('node:fs/promises')).readFile(new URL('../../public/business.html',import.meta.url),'utf8');if(realRecipient)html=html.replace('Staging rehearsal with fictional businesses only.','Staging rehearsal with fictional business content.').replace('Real sign-in email delivery is not connected.','Sign-in email delivery is enabled for approved internal testing.').replace('Use an enrolled test mailbox.','Use your approved internal email address.').replace('For synthetic testing, get the link from the protected operator test mailbox. It is never sent to a real recipient.','Open the sign-in email in this browser. You can also paste its link below.');if(mode==='production'){html=html.replace('href="/site-preview"','href="/"').replace('Your business drafts · Insights staging','Your business drafts · Ebenova Insights').replace('Staging rehearsal with fictional businesses only.','Private business workspace.').replace('Real sign-in email delivery is not connected.',deliverLogin?'Only explicitly enrolled owners can sign in.':'Sign-in email is switched off. Business sign-in is not open yet.').replace('Use an enrolled test mailbox.','Use your enrolled business email address.').replace('For synthetic testing, get the link from the protected operator test mailbox. It is never sent to a real recipient.','Use only the single-use link requested for your own account.');if(!deliverLogin)html=html.replace('id="business-request-link"','id="business-request-link" disabled')}res.type('html').send(html)}catch(e){next(e)}})
 for(const file of ['business.js','business.css'])app.get('/'+file,(req,res)=>res.sendFile(file,{root:publicDir}))
 app.use('/api/business',(_req,res)=>res.status(404).json({error:'Action not available; publishing and outreach remain disabled'}))
 app.use((e,req,res,next)=>res.status(400).json({error:'Invalid request'}))
 return {app,snapshot:()=>store.snapshot(),close:()=>store.close()}
}
