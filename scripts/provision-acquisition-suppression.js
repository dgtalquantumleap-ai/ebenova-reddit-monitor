import {provisionSuppression,ACQUISITION_DIRECTORY} from '../lib/email-suppression/production.js'
try{
 if(process.argv.slice(2).join(' ')!=='--initialize-closed-ledger'||process.env.RAILWAY_VOLUME_MOUNT_PATH!=='/data'||process.env.RAILWAY_REPLICA_COUNT!=='1')throw Error('Explicit single-replica provisioning required')
 const w=await provisionSuppression({owner:process.env.GROWTH_DESK_OWNER})
 const {head}=await w.store.export()
 console.log(JSON.stringify({provisioned:true,directory:ACQUISITION_DIRECTORY,head,sendingEnabled:false,canSend:false}))
}catch{console.error(JSON.stringify({provisioned:false,error:'Provisioning refused; inspect approved scope and existing ledger privately',canSend:false,sendingEnabled:false}));process.exitCode=1}
