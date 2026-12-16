// Restore only to an empty separate directory. Never overwrite the running store.
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {openGrowthBackup} from '../lib/growth/backup.js'
import {createBusinessStore} from '../lib/business/store.js'
const [archive,keyFile,target]=process.argv.slice(2)
if(!archive||!keyFile||!target)throw Error('Usage: node scripts/restore-business-workspaces.mjs <encrypted archive> <private key file> <new directory>')
const restored=openGrowthBackup(await readFile(resolve(archive)),{privateKey:await readFile(resolve(keyFile),'utf8'),scope:'staging'})
if(!restored.businessWorkspaces)throw Error('Archive contains no business workspace ledger')
const store=await createBusinessStore(resolve(target),{restore:restored.businessWorkspaces})
try{console.log('Separate business workspace recovery verified; sign-in sessions were not restored.')}finally{await store.close()}
