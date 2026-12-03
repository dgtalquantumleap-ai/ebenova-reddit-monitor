import {createGrowthStore} from './lib/growth/store.js'
import {createGrowthWorkflow} from './lib/growth/workflow.js'
import {createGrowthApp} from './lib/growth/server.js'
import {validateRuntime} from './lib/growth/runtime.js'
import {dirname,join} from 'node:path'
import {createImageWorkflow} from './lib/growth/image-workflow.js'
validateRuntime(process.env)
const store=await createGrowthStore(process.env.GROWTH_DATA_PATH||'/data/growth/state.json')
const workflow=createGrowthWorkflow({store})
const media=createImageWorkflow({store,directory:join(dirname(process.env.GROWTH_DATA_PATH||'/data/growth/state.json'),'images'),enabled:process.env.GROWTH_IMAGES_ENABLED==='true',key:process.env.GROWTH_IMAGE_API_KEY})
const app=createGrowthApp({workflow,media,password:process.env.GROWTH_ACCESS_PASSWORD,origin:process.env.GROWTH_ORIGIN,secureCookies:process.env.GROWTH_LOCAL_HTTP!=='true',liveEnabled:process.env.GROWTH_LIVE_AI_ENABLED==='true'&&!!process.env.GROQ_API_KEY})
const server=app.listen(Number(process.env.PORT||3034),process.env.GROWTH_BIND||'0.0.0.0',()=>console.log('[growth] Draft-only staging ready; no collectors or distribution workers'))
process.on('SIGTERM',()=>server.close(()=>process.exit(0)))
