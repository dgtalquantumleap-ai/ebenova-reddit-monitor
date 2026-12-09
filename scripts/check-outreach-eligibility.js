// No mail SDK, network transport or sending function is imported by this command.
import {readFile,stat} from 'node:fs/promises'
import {join} from 'node:path'
import {createSuppressionWorkflow} from '../lib/email-suppression/workflow.js'
try{
 const directory=process.env.SUPPRESSION_DIRECTORY
 if(!directory||!process.argv[2])throw Error('Configuration required')
 await stat(join(directory,'.initialized'))
 if((await stat(process.argv[2])).size>4096)throw Error('Input too large')
 const workflow=await createSuppressionWorkflow({directory,owner:process.env.SUPPRESSION_OWNER,sender:process.env.SUPPRESSION_SENDER})
 const result=await workflow.check({principal:process.env.SUPPRESSION_OWNER},JSON.parse(await readFile(process.argv[2],'utf8')))
 console.log(JSON.stringify({status:'closed',eligible:result.eligible,reasons:result.reasons,sendingEnabled:false,canSend:false,recurringOutreach:'paused'}))
}catch{console.error(JSON.stringify({status:'closed',reason:'manual_check_failed',sendingEnabled:false,canSend:false}))}
process.exitCode=2
