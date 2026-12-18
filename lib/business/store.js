import {z} from 'zod'
import {mkdir,readFile,writeFile,open,rename,unlink} from 'node:fs/promises'
import {join} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
const text=n=>z.string().trim().min(1).max(n),uuid=z.string().uuid(),requestId=z.string().regex(/^[a-zA-Z0-9-]{6,80}$/)
export const commands={
 workspace:z.object({requestId,name:text(100)}).strict(),
 draft:z.object({requestId,title:text(120),body:text(1500),origin:z.enum(['fictional_sample','owner_note'])}).strict(),
 edit:z.object({requestId,version:z.number().int().positive(),body:text(1500).optional(),status:z.enum(['draft','reviewed','rejected']).optional(),acknowledge:z.boolean().optional()}).strict().refine(x=>x.body!==undefined||x.status!==undefined,'Change required')
}
const eventSchema=z.object({seq:z.number().int().positive(),actor:z.string().email().max(254),at:z.string().datetime(),operation:z.enum(['workspace','draft','edit']),workspaceId:uuid.optional(),draftId:uuid.optional(),id:uuid,input:z.unknown(),inputHash:z.string().regex(/^[a-f0-9]{64}$/),previous:z.string(),hash:z.string(),result:z.unknown()}).strict()
const ledgerSchema=z.object({schema:z.literal(1),scope:z.enum(['insights-business-staging','insights-business-production']),id:uuid,events:z.array(eventSchema).max(5000)}).strict()
export const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
function failure(message,status=400){throw Object.assign(Error(message),{status})}
function apply(state,e){
 const input=commands[e.operation].parse(e.input)
 if(e.operation==='workspace'){
  if(state.workspaces.some(w=>w.owner===e.actor))failure('A workspace already exists',409)
  const w={id:e.id,owner:e.actor,name:input.name,version:1,drafts:[]};state.workspaces.push(w);return {id:w.id,name:w.name,version:1}
 }
 const w=state.workspaces.find(w=>w.id===e.workspaceId&&w.owner===e.actor);if(!w)failure('Workspace not found',404)
 if(e.operation==='draft'){
  if(w.drafts.length>=20)failure('Draft limit reached',429)
  const d={id:e.id,title:input.title,body:input.body,origin:input.origin,claimsVerified:false,status:'draft',version:1,updatedAt:e.at};w.drafts.push(d);return d
 }
 const d=w.drafts.find(d=>d.id===e.draftId);if(!d)failure('Draft not found',404)
 if(input.version!==d.version)failure('Draft changed; reload before saving',409)
 if(input.body!==undefined){d.body=input.body;d.status='draft'}
 if(input.status==='reviewed'&&(input.acknowledge!==true||input.body!==undefined))failure('Review the saved exact caption before marking it reviewed')
 if(input.status)d.status=input.status
 d.version++;d.updatedAt=e.at;return d
}
export function validateLedger(value,{scope='staging'}={}){
 if(!['staging','production'].includes(scope))failure('Explicit business storage scope required')
 if(Buffer.byteLength(JSON.stringify(value))>256*1024)failure('Business ledger exceeds its backup allowance');
 const ledger=ledgerSchema.parse(value),state={workspaces:[]};if(ledger.scope!=='insights-business-'+scope)failure('Business ledger scope mismatch');let previous='genesis';const requests=new Set()
 for(let i=0;i<ledger.events.length;i++){
  const e=ledger.events[i],{hash,...unsigned}=e,input=commands[e.operation].parse(e.input),key=e.actor+'|'+input.requestId
  if(e.seq!==i+1||e.previous!==previous||e.actor!==e.actor.toLowerCase()||hash!==digest(unsigned)||requests.has(key)||e.inputHash!==digest({operation:e.operation,workspaceId:e.workspaceId||null,draftId:e.draftId||null,input}))failure('Invalid business audit ledger')
  const result=apply(state,e);if(digest(result)!==digest(e.result))failure('Invalid business audit result')
  requests.add(key);previous=hash
 }
 return {ledger,state}
}
export async function readBusinessBackup(directory,{scope='production'}={}){
 let value
 try{value=JSON.parse(await readFile(join(directory,'ledger.json'),'utf8'))}catch(e){
  if(e.code!=='ENOENT')throw e
  try{await readFile(join(directory,'ledger.identity'));throw Error('Missing business ledger; backup unavailable')}catch(error){if(error.code!=='ENOENT')throw error}
  return null
 }
 const {ledger}=validateLedger(value,{scope})
 if((await readFile(join(directory,'ledger.identity'),'utf8'))!==ledger.id)throw Error('Business backup identity mismatch')
 return structuredClone(ledger)
}
export async function createBusinessStore(directory,{restore,now=()=>Date.now(),scope='staging'}={}){
 if(!['staging','production'].includes(scope))failure('Explicit business storage scope required')
 await mkdir(directory,{recursive:true});const path=join(directory,'ledger.json'),identity=join(directory,'ledger.identity'),lockPath=join(directory,'writer.lock')
 let lock;try{lock=await open(lockPath,'wx',0o600)}catch{throw Error('Business store writer lock is held')}
 try{
  let ledger;try{ledger=JSON.parse(await readFile(path,'utf8'));if(restore)failure('Restore requires a separate empty directory')}catch(error){
   if(error.code!=='ENOENT')throw error
   try{await readFile(identity);failure('Missing business ledger; recover before startup')}catch(e){if(e.code!=='ENOENT')throw e}
   ledger=restore?validateLedger(restore,{scope}).ledger:{schema:1,scope:'insights-business-'+scope,id:randomUUID(),events:[]}
   await writeFile(identity,ledger.id,{flag:'wx',mode:0o600});await persist(ledger)
  }
  if((await readFile(identity,'utf8'))!==ledger.id)failure('Invalid business ledger identity')
  let state=validateLedger(ledger,{scope}).state,queue=Promise.resolve(),closed=false
  async function persist(next){const temp=path+'.'+randomUUID()+'.tmp';const f=await open(temp,'wx',0o600);try{await f.writeFile(JSON.stringify(next));await f.sync()}finally{await f.close()}await rename(temp,path)}
  return {
   async snapshot(){await queue;return structuredClone(ledger)},
   async list(actor){await queue;return state.workspaces.filter(w=>w.owner===actor).map(({id,name,version})=>({id,name,version}))},
   async workspace(actor,id){await queue;const w=state.workspaces.find(w=>w.owner===actor&&w.id===id);if(!w)failure('Workspace not found',404);return structuredClone({...w,humanApprovalRequired:true,publishingEnabled:false,outreachPaused:true})},
   command(actor,operation,input,workspaceId,draftId){
    const run=queue.then(async()=>{
     if(closed)failure('Store closed',503)
     const clean=commands[operation].parse(input),inputHash=digest({operation,workspaceId:workspaceId||null,draftId:draftId||null,input:clean})
     const prior=ledger.events.find(e=>e.actor===actor&&e.input.requestId===clean.requestId)
     if(prior){if(prior.inputHash!==inputHash)failure('Request already used with different content',409);return structuredClone(prior.result)}
     if(ledger.events.length>=5000)failure('Workspace history is full',429)
     const e={seq:ledger.events.length+1,actor,at:new Date(now()).toISOString(),operation,...(workspaceId?{workspaceId}:{}),...(draftId?{draftId}:{}),id:randomUUID(),input:clean,inputHash,previous:ledger.events.at(-1)?.hash||'genesis'}
     const next=structuredClone(state),result=structuredClone(apply(next,e));e.result=result;e.hash=digest(e)
     const updated={...ledger,events:[...ledger.events,e]};if(Buffer.byteLength(JSON.stringify(updated))>256*1024)failure('Workspace history reached its backup allowance; contact support',429);await persist(updated);ledger=updated;state=next;return structuredClone(result)
    });queue=run.catch(()=>{});return run
   },
   async close(){await queue;closed=true;await lock.close();await unlink(lockPath)}
  }
 }catch(error){await lock.close();await unlink(lockPath);throw error}
}
