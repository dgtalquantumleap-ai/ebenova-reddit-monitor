import {resolve,sep} from 'node:path'
export function validateRuntime(env) {
  if(env.GROWTH_STAGE_MODE!=='staging')throw new Error('Explicit staging mode required')
  if(env.RAILWAY_PROJECT_ID){
    if(env.RAILWAY_ENVIRONMENT_NAME!=='staging')throw new Error('Hosted growth requires the staging environment')
    if(env.RAILWAY_VOLUME_MOUNT_PATH!=='/data')throw new Error('Dedicated staging volume is required')
    const path=resolve(env.GROWTH_DATA_PATH||'/data/growth/state.json')
    if(!path.startsWith(resolve('/data')+sep))throw new Error('State must stay inside the volume')
    if(env.RAILWAY_REPLICA_COUNT&&env.RAILWAY_REPLICA_COUNT!=='1')throw new Error('Exactly one replica is required')
    if(env.GROWTH_LOCAL_HTTP==='true')throw new Error('Hosted staging requires secure cookies')
  }else if(env.GROWTH_LOCAL_HTTP==='true'&&env.GROWTH_BIND!=='127.0.0.1')throw new Error('Local HTTP must bind to loopback')
}
