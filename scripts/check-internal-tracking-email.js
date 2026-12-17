import {mkdir,open,readFile,stat} from 'node:fs/promises'
import {join,dirname} from 'node:path'
import {pathToFileURL} from 'node:url'
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x)
const syncDirectory=async directory=>{const h=await open(directory,'r');try{await h.sync()}finally{await h.close()}}
export async function runInternalAlertCheck({env,runId,directory='/data/growth/internal-email-checks',request=fetch,sync=syncDirectory}){
 if(env.RAILWAY_SERVICE_ID!=='3a546efd-e63b-427b-93ca-2a9b9d01b72b'||env.GROWTH_FUNNEL_PRODUCTION_INGEST_ENABLED!=='false'||env.GROWTH_FUNNEL_PRODUCTION_EMAIL_ENABLED!=='false'||!/^re_[A-Za-z0-9_-]{10,}$/.test(env.GROWTH_FUNNEL_PRODUCTION_EMAIL_KEY||'')||!uuid(runId))throw Error('Internal diagnostic configuration rejected')
 const parent=dirname(directory);if(!(await stat(parent)).isDirectory())throw Error('Existing private parent required');await mkdir(directory,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e});if(!(await stat(directory)).isDirectory())throw Error('Diagnostic directory invalid');await sync(parent);const file=join(directory,runId+'.json'),save=async(value,flag)=>{const h=await open(file,flag,0o600);try{await h.truncate();await h.writeFile(JSON.stringify(value));await h.sync()}finally{await h.close()}}
 const witness={runId,status:'reserved',at:new Date().toISOString(),recipient:'info@ebenova.net'}
 try{await save(witness,'wx');await sync(directory)}catch(e){if(e.code!=='EEXIST')throw e;return JSON.parse(await readFile(file,'utf8'))}
 try{
  let providerReceipt;
  for(let attempt=0;attempt<2;attempt++){
   const r=await request('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),headers:{authorization:'Bearer '+env.GROWTH_FUNNEL_PRODUCTION_EMAIL_KEY,'content-type':'application/json','idempotency-key':'internal-tracking-check-'+runId},body:JSON.stringify({from:'Ebenova Insights <signin@ebenova.net>',to:['info@ebenova.net'],subject:'QA — Ebenova internal tracking alert check '+runId,text:'This is one labelled internal delivery check, not a customer signup or payment. Tracking and automatic email dispatch remain off. The repeated delivery request uses the same idempotency key and must produce one email.\n\nCheck ID: '+runId})})
   if(!r.ok||!r.body)throw Error('Delivery uncertain');const reader=r.body.getReader();let bytes=0,text='';const decoder=new TextDecoder();try{for(;;){const p=await reader.read();if(p.done)break;bytes+=p.value.length;if(bytes>2048)throw Error('Delivery uncertain');text+=decoder.decode(p.value,{stream:true})}text+=decoder.decode()}finally{await reader.cancel().catch(()=>{})}
   const id=JSON.parse(text).id;if(!uuid(id)||providerReceipt&&providerReceipt!==id)throw Error('Idempotency receipt mismatch');providerReceipt=id
  }
  const result={...witness,status:'accepted',providerReceipt,requests:2,trackingEnabled:false,automaticEmailEnabled:false};await save(result,'r+');return result
 }catch{const result={...witness,status:'uncertain',trackingEnabled:false,automaticEmailEnabled:false};await save(result,'r+');return result}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv[2]!=='--send-labelled-internal-check')throw Error('Explicit manual diagnostic argument required')
 runInternalAlertCheck({env:process.env,runId:process.argv[3]}).then(r=>{console.log(JSON.stringify(r));if(r.status!=='accepted')process.exitCode=1}).catch(()=>{console.error('Internal alert check unavailable; no provider details printed');process.exitCode=1})
}
