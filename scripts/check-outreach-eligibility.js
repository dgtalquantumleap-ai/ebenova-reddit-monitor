// No mail SDK, network transport or sending function is imported by this command.
import {readFile,stat} from 'node:fs/promises'
import {join} from 'node:path'
import {createSuppressionWorkflow} from '../lib/email-suppression/workflow.js'
import {ACQUISITION_DIRECTORY,ACQUISITION_SENDER} from '../lib/email-suppression/production.js'
try{
 const directory=ACQUISITION_DIRECTORY
 if(!process.argv[2]||process.env.RAILWAY_VOLUME_MOUNT_PATH!=='/data'||process.env.RAILWAY_REPLICA_COUNT!=='1')throw Error('Configuration required')
 await stat(join(directory,'.initialized'))
 if((await stat(process.argv[2])).size>4096)throw Error('Input too large')
 const owner=process.env.GROWTH_DESK_OWNER?.trim().toLowerCase()
 const workflow=await createSuppressionWorkflow({directory,owner,sender:ACQUISITION_SENDER})
 const result=await workflow.check({principal:owner},JSON.parse(await readFile(process.argv[2],'utf8')))
 console.log(JSON.stringify({status:'closed',eligible:result.eligible,reasons:result.reasons,sendingEnabled:false,canSend:false,recurringOutreach:'paused'}))
}catch{console.error(JSON.stringify({status:'closed',reason:'manual_check_failed',sendingEnabled:false,canSend:false}))}
process.exitCode=2
