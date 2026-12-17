// Explicit offline/operator tooling. Never runs during application startup.
import {resolve} from 'node:path'
import {stat,readFile,mkdir} from 'node:fs/promises'
import {dirname} from 'node:path'
import {provisionFunnelStorage} from '../lib/growth/funnel-production-store.js'
import {restoreProductionFunnel} from '../lib/growth/funnel-production-recovery.js'
const [mode,target,archive,scope]=process.argv.slice(2),directory=resolve(target||'');
if(!target||!['provision','restore'].includes(mode))throw Error('Usage: funnel-storage.js provision NEW_DIRECTORY | restore NEW_DIRECTORY ENCRYPTED_ARCHIVE staging|production')
try{await stat(directory);throw Error('Recovery/provisioning target must not exist')}catch(e){if(e.code!=='ENOENT')throw e}
await mkdir(dirname(directory),{recursive:true});
if(mode==='provision'){await provisionFunnelStorage(directory);console.log('New empty ledger provisioned; application switches remain unchanged')}
else{if(!archive||!['production','staging'].includes(scope)||!process.env.FUNNEL_RECOVERY_PRIVATE_KEY_FILE)throw Error('Private offline recovery inputs required');await restoreProductionFunnel({directory,scope,envelope:await readFile(resolve(archive)),privateKey:await readFile(resolve(process.env.FUNNEL_RECOVERY_PRIVATE_KEY_FILE),'utf8')});console.log('Isolated recovery verified; sending remains held')}
