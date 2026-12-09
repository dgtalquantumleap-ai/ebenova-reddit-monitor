import {backupCheckpoint,backupHealth} from './recovery.js'
// Scheduler/storage/status/alert transport adapters are deliberately injected.
// No scheduler, email provider, bucket or monitor is created here.
export function createBackupJob({workflow,storage,publicKey,scope,statuses,now=Date.now}){
 let running=false
 return {
  async run(){
   if(running)return {verified:false,failure:'already_running'}
   running=true
   try{
    const receipt=await backupCheckpoint({workflow,storage,publicKey,scope,now})
    await statuses.write(receipt);return receipt
   }catch{
    const failed={schema:1,scope,at:new Date(now()).toISOString(),verified:false,failure:'checkpoint_failed'}
    await statuses.write(failed);return failed
   }finally{running=false}
  },
  async health(){try{const status=await statuses.read();return status?.scope===scope?backupHealth(status,now()):{healthy:false}}catch{return {healthy:false}}},
 }
}
