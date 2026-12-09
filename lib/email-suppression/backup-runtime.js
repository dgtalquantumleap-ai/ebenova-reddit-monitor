import {open,rename,unlink,readFile,statfs} from 'node:fs/promises'
import {dirname} from 'node:path'
import {randomUUID} from 'node:crypto'
import {createBackupJob} from './backup-job.js'
import {createArchiveStorage} from './archive-storage.js'
import {ARCHIVE_SCOPE} from './archive-protocol.js'
// Same-process fresh verification state: no stale file may reopen readiness.
export async function createBackupRuntime({env,workflow,directory,storage,now=Date.now}){
 const closed={run:async()=>({verified:false}),health:async()=>({healthy:false}),start:()=>()=>{}}
 if(env.ACQUISITION_BACKUP_ENABLED!=='true')return closed
 storage ||= createArchiveStorage({url:env.ACQUISITION_ARCHIVE_URL,secret:env.ACQUISITION_ARCHIVE_SECRET})
 const path=directory+'.backup-status.json'
 const statuses={read:async()=>JSON.parse(await readFile(path,'utf8')),write:async value=>{
  const temp=path+'.'+randomUUID()+'.tmp'
  try{const h=await open(temp,'wx',0o600);try{await h.writeFile(JSON.stringify(value));await h.sync()}finally{await h.close()}await rename(temp,path)}finally{await unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e})}
 }}
 const guarded={put:async(...args)=>{const disk=await statfs(dirname(directory));if(disk.bavail*disk.bsize<64*1024*1024)throw Error('Acquisition backup storage capacity');return storage.put(...args)},get:(...args)=>storage.get(...args)}
 const job=createBackupJob({workflow,storage:guarded,publicKey:env.ACQUISITION_BACKUP_PUBLIC_KEY,scope:ARCHIVE_SCOPE,statuses,now})
 let stop=null
 return {...job,start(){
  if(stop)return stop
  const run=()=>job.run().catch(()=>{}),first=setTimeout(run,0),daily=setInterval(run,24*3600000)
  first.unref();daily.unref();stop=()=>{clearTimeout(first);clearInterval(daily);stop=null};return stop
 }}
}
