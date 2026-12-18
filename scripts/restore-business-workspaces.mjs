// Restore only to an empty separate directory. Never overwrite the running store.
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {openGrowthBackup} from '../lib/growth/backup.js'
import {createBusinessStore} from '../lib/business/store.js'
import {restorePilotMailBackup} from '../lib/business/pilot-mail.js'
const [archive,keyFile,target,scope='staging']=process.argv.slice(2)
if(!archive||!keyFile||!target)throw Error('Usage: node scripts/restore-business-workspaces.mjs <encrypted archive> <private key file> <new directory>')
if(!['staging','production'].includes(scope))throw Error('Explicit archive scope required')
const restored=openGrowthBackup(await readFile(resolve(archive)),{privateKey:await readFile(resolve(keyFile),'utf8'),scope})
const ledger=scope==='production'?restored.businessWorkspacesProduction:restored.businessWorkspaces
if(!ledger)throw Error('Archive contains no business workspace ledger for this scope')
const store=await createBusinessStore(resolve(target),{restore:ledger,scope})
try{if(restored.businessPilotMail)await restorePilotMailBackup(resolve(target),restored.businessPilotMail,{scope});console.log('Separate business workspace recovery verified; sign-in sessions were not restored.')}finally{await store.close()}
