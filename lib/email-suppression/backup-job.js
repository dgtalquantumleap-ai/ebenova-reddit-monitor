import {backupCheckpoint,backupHealth} from './recovery.js'
// Scheduler/storage/status/alert adapters are injected; no live resources here.
export function createBackupJob({workflow,storage,publicKey,scope,statuses,now=Date.now,statusTimeoutMs=5000}){
 if(!Number.isSafeInteger(statusTimeoutMs)||statusTimeoutMs<1||statusTimeoutMs>10000)throw Error('Invalid status timeout')
 let running=false,verifiedReceipt=null
 const bounded=async operation=>{let timer;try{return await Promise.race([operation(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Backup status timed out')),statusTimeoutMs)})])}finally{clearTimeout(timer)}}
 return {
  async run(){
   if(running)return {verified:false,failure:'already_running'}
   running=true;verifiedReceipt=null
   try{
    const receipt=await backupCheckpoint({workflow,storage,publicKey,scope,now})
    await bounded(()=>statuses.write(receipt));verifiedReceipt=receipt;return receipt
   }catch{
    const failed={schema:1,scope,at:new Date(now()).toISOString(),verified:false,failure:'checkpoint_failed'}
    await bounded(()=>statuses.write(failed));return failed
   }finally{running=false}
  },
  async health(){
   // A restart or failed attempt cannot trust a stale readable success left by
   // an unavailable status writer. Require one fresh verified run in this process.
   if(!verifiedReceipt||running)return {healthy:false}
   try{const status=await bounded(()=>statuses.read());return status?.scope===scope&&status.key===verifiedReceipt.key&&status.digest===verifiedReceipt.digest?backupHealth(status,now()):{healthy:false}}catch{return {healthy:false}}
  },
 }
}
