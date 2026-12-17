import {openGrowthBackup} from './backup.js'
import {restoreFunnelSnapshot} from './funnel-production-store.js'
export async function restoreProductionFunnel({envelope,privateKey,scope,directory,now=Date.now}){
 const state=openGrowthBackup(envelope,{privateKey,scope,maxBytes:8*1024*1024});
 return restoreFunnelSnapshot(state.funnelProduction,{directory,at:now()});
}
