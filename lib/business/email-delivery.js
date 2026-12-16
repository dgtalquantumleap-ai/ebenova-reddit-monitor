import {mkdir,readFile,writeFile,open,rename,unlink} from 'node:fs/promises'
import {join} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {z} from 'zod'
const ORIGIN='https://insights-growth-staging-staging.up.railway.app',RECIPIENT='info@ebenova.net',FROM='Ebenova Insights Staging <signin@ebenova.net>'
const hash=s=>createHash('sha256').update(s).digest('hex')
const record=z.object({id:z.string().regex(/^[a-f0-9]{64}$/),at:z.string().datetime(),status:z.enum(['reserved','accepted','failed','uncertain']),providerId:z.string().uuid().optional()}).strict()
const schema=z.object({schema:z.literal(1),scope:z.literal('internal-signin-staging'),identity:z.string().uuid(),origin:z.literal(ORIGIN),recipient:z.literal(RECIPIENT),attempts:z.array(record).max(4)}).strict()
export async function createRealSignInDelivery({directory,origin,key,enabled=false,request=fetch,now=()=>Date.now()}={}){
 if(!enabled)return {ready:false,send:async()=>{throw Error('Sign-in email disabled')},snapshot:async()=>null,close:async()=>{}}
 if(new URL(origin).origin!==ORIGIN||!/^re_[a-zA-Z0-9_-]{10,}$/.test(key||''))throw Error('Real staging email configuration requires its dedicated credential and exact origin')
 await mkdir(directory,{recursive:true});const path=join(directory,'signin-delivery.json'),witness=join(directory,'signin-delivery.identity'),lockPath=join(directory,'signin-delivery.lock')
 let lock;try{lock=await open(lockPath,'wx',0o600)}catch{throw Error('Sign-in delivery writer lock is held')}
 try{
  let state
  async function persist(value){const temp=path+'.'+randomUUID()+'.tmp',f=await open(temp,'wx',0o600);try{await f.writeFile(JSON.stringify({value,digest:hash(JSON.stringify(value))}));await f.sync()}finally{await f.close()}await rename(temp,path)}
  try{const saved=JSON.parse(await readFile(path,'utf8'));state=schema.parse(saved.value);if(saved.digest!==hash(JSON.stringify(state))||new Set(state.attempts.map(a=>a.id)).size!==state.attempts.length)throw Error('Invalid sign-in delivery budget')}
  catch(e){if(e.code!=='ENOENT')throw e;try{await readFile(witness);throw Error('Missing sign-in delivery budget; reconcile before enabling')}catch(error){if(error.code!=='ENOENT')throw error}state={schema:1,scope:'internal-signin-staging',identity:randomUUID(),origin:ORIGIN,recipient:RECIPIENT,attempts:[]};await writeFile(witness,state.identity,{flag:'wx',mode:0o600});await persist(state)}
  if(await readFile(witness,'utf8')!==state.identity)throw Error('Sign-in budget identity mismatch')
  let queue=Promise.resolve(),closed=false
  return {
   ready:true,async snapshot(){await queue;return structuredClone(state)},
   send(message){const operation=queue.then(async()=>{
    if(closed)throw Error('Sign-in delivery unavailable')
    const input=z.object({email:z.literal(RECIPIENT),token:z.string().regex(/^[a-f0-9]{64}$/),url:z.string()}).strict().parse(message)
    if(input.url!==ORIGIN+'/business#token='+input.token)throw Error('Invalid staging sign-in destination')
    const id=hash(input.token),prior=state.attempts.find(a=>a.id===id)
    if(prior){if(prior.status==='accepted')return {providerId:prior.providerId};throw Error('Sign-in delivery outcome uncertain; no automatic resend')}
    if(state.attempts.length>=4)throw Error('Staging sign-in email cap reached')
    const pending={...state,attempts:[...state.attempts,{id,at:new Date(now()).toISOString(),status:'reserved'}]};await persist(pending);state=pending
    let status='uncertain',providerId
    try{
     const response=await request('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':'insights-signin-'+id},body:JSON.stringify({from:FROM,to:[RECIPIENT],subject:'Your Insights staging sign-in link',text:'You requested sign-in to Ebenova Insights staging. Open this single-use link in the same browser within ten minutes:\n\n'+input.url+'\n\nThis is an internal staging test. No publishing or outreach is enabled. If you did not request this email, ignore it. Never share this link.'})})
     if(!response.ok){status='failed'}else{const data=await response.json();providerId=z.string().uuid().parse(data.id);status='accepted'}
    }catch{}
    const updated={...state,attempts:state.attempts.map(a=>a.id===id?{...a,status,...(providerId?{providerId}:{})}:a)};await persist(updated);state=updated
    if(status!=='accepted')throw Error('Sign-in email could not be confirmed; no automatic resend')
    return {providerId}
   });queue=operation.catch(()=>{});return operation},
   async close(){if(closed)return;await queue;closed=true;await lock.close();await unlink(lockPath)}
  }
 }catch(e){await lock.close();await unlink(lockPath);throw e}
}
