import {mkdir,readFile,writeFile,open,rename,unlink} from 'node:fs/promises'
import {join} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {z} from 'zod'

const origins={production:'https://ebenova.org',staging:'https://insights-growth-staging-staging.up.railway.app'}
const hash=s=>createHash('sha256').update(s).digest('hex')
const record=z.object({id:z.string().regex(/^[a-f0-9]{64}$/),recipient:z.string().regex(/^[a-f0-9]{64}$/),at:z.string().datetime(),status:z.enum(['reserved','accepted','failed','uncertain']),providerId:z.string().uuid().optional()}).strict()
const schema=z.object({schema:z.literal(1),scope:z.enum(['production','staging']),identity:z.string().uuid(),recoveryHold:z.boolean(),attempts:z.array(record).max(50)}).strict()
const paths=directory=>({path:join(directory,'pilot-signin.json'),witness:join(directory,'pilot-signin.identity'),lock:join(directory,'pilot-signin.lock')})
async function readState(directory,scope){
 const {path,witness}=paths(directory)
 let saved
 try{saved=JSON.parse(await readFile(path,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e;try{await readFile(witness)}catch(w){if(w.code==='ENOENT')return null;throw w}throw Error('Missing sign-in budget; reconciliation required')}
 const value=schema.parse(saved.value)
 if(value.scope!==scope||saved.digest!==hash(JSON.stringify(value))||await readFile(witness,'utf8')!==value.identity||new Set(value.attempts.map(a=>a.id)).size!==value.attempts.length)throw Error('Invalid sign-in budget')
 return value
}
export async function readPilotMailBackup(directory,{scope='production'}={}){return readState(directory,scope)}
// Restoring this ledger never restores a login, invitation or email credential.
// Delivery remains disabled until an operator reconciles the provider and budget.
export async function restorePilotMailBackup(directory,value,{scope='production'}={}){
 const state={...schema.parse(value),recoveryHold:true};if(state.scope!==scope)throw Error('Sign-in restore scope mismatch')
 await mkdir(directory,{recursive:true});const {path,witness}=paths(directory)
 // No overwrite; a partial restore fails closed on the next read.
 await writeFile(witness,state.identity,{flag:'wx',mode:0o600})
 await writeFile(path,JSON.stringify({value:state,digest:hash(JSON.stringify(state))}),{flag:'wx',mode:0o600})
}
export async function createPilotMail({directory,scope='staging',origin,enabled=false,key,isEnrolled,request=fetch,now=()=>Date.now()}={}){
 if(!enabled)return {ready:false,send:async()=>{throw Error('Sign-in email disabled')},snapshot:()=>readPilotMailBackup(directory,{scope}),close:async()=>{}}
 if(origin!==origins[scope]||!/^re_[a-zA-Z0-9_-]{10,}$/.test(key||'')||typeof isEnrolled!=='function')throw Error('Dedicated sign-in connection required')
 await mkdir(directory,{recursive:true});const p=paths(directory)
 let lock;try{lock=await open(p.lock,'wx',0o600)}catch{throw Error('Sign-in writer lock held')}
 try{
  async function persist(value){const temp=p.path+'.'+randomUUID()+'.tmp',file=await open(temp,'wx',0o600);try{await file.writeFile(JSON.stringify({value,digest:hash(JSON.stringify(value))}));await file.sync()}finally{await file.close()}await rename(temp,p.path)}
  let state=await readState(directory,scope)
  if(!state){state={schema:1,scope,identity:randomUUID(),recoveryHold:false,attempts:[]};await writeFile(p.witness,state.identity,{flag:'wx',mode:0o600});await persist(state)}
  if(state.recoveryHold)throw Error('Recovered sign-in budget requires reconciliation before delivery')
  let queue=Promise.resolve(),closed=false,poisoned=false
  return {ready:true,async snapshot(){await queue;return readState(directory,scope)},
   send(message){const operation=queue.then(async()=>{
    if(closed||poisoned)throw Error('Sign-in delivery unavailable')
    const input=z.object({email:z.string().email().max(254),token:z.string().regex(/^[a-f0-9]{64}$/),url:z.string()}).strict().parse(message)
    if(input.url!==origin+'/business#token='+input.token||!await isEnrolled(input.email)||scope==='staging'&&input.email!=='info@ebenova.net')throw Error('Sign-in recipient not enrolled')
    const id=hash(scope+'\n'+input.email+'\n'+input.token),prior=state.attempts.find(a=>a.id===id)
    if(prior){if(prior.status==='accepted')return {providerId:prior.providerId};throw Error('No automatic resend after an uncertain outcome')}
    const at=now(),recipient=hash(input.email),day=new Date(at).toISOString().slice(0,10),today=state.attempts.filter(a=>a.at.slice(0,10)===day)
    if(state.attempts.some(a=>Date.parse(a.at)>at)||state.attempts.length>=(scope==='staging'?2:50)||today.length>=10||today.filter(a=>a.recipient===recipient).length>=3)throw Error('Sign-in delivery limit reached')
    const reserved={...state,attempts:[...state.attempts,{id,recipient,at:new Date(at).toISOString(),status:'reserved'}]}
    try{await persist(reserved);state=reserved}catch{poisoned=true;throw Error('Sign-in reservation unavailable')}
    let status='uncertain',providerId
    try{
     const response=await request('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':'insights-pilot-signin-'+id},body:JSON.stringify({from:'Ebenova Insights <signin@ebenova.net>',to:[input.email],subject:'Your Ebenova Insights sign-in link',text:'You requested access to your private Insights workspace. Open this single-use link in the same browser within ten minutes:\n\n'+input.url+'\n\nIf you did not request this email, ignore it. Never share this link. This email does not subscribe you to marketing.'})})
     if(!response.ok)status='failed';else{providerId=z.string().uuid().parse((await response.json()).id);status='accepted'}
    }catch{}
    const updated={...state,attempts:state.attempts.map(a=>a.id===id?{...a,status,...(providerId?{providerId}:{})}:a)}
    try{await persist(updated);state=updated}catch{poisoned=true;throw Error('Sign-in outcome requires reconciliation')}
    if(status!=='accepted')throw Error('Sign-in delivery not confirmed; no automatic resend')
    return {providerId}
   });queue=operation.catch(()=>{});return operation},
   async close(){if(closed)return;closed=true;await queue;await lock.close();await unlink(p.lock)}
  }
 }catch(e){await lock.close();await unlink(p.lock);throw e}
}
