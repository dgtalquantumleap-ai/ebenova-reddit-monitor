// Isolated QA service only: same production gateway and owner authorization, no provider calls.
import express from 'express'
import {timingSafeEqual} from 'node:crypto'
import {createProductionGrowthGateway} from '../lib/growth/production.js'
if(process.env.RAILWAY_SERVICE_ID!=='484c8836-b9f5-4652-9605-950f12c839d1'||process.env.RAILWAY_ENVIRONMENT_ID!=='aa6dd2bb-126f-4b3e-81f5-f2adce232c98'||!/^[a-f0-9]{64}$/.test(process.env.GROWTH_ACCESS_PASSWORD||''))throw Error('Isolated staging scope required')
const env={...process.env,GROWTH_DESK_ENABLED:'true',GROWTH_DESK_OWNER:'qa@example.test',APP_URL:'https://ebenova.org',RAILWAY_VOLUME_MOUNT_PATH:'/data',GROWTH_DRAFT_CHECK_ENABLED:'false',GROWTH_BACKUP_ENABLED:'false'}
const gateway=await createProductionGrowthGateway({env,dataPath:'/data/signup-payment/state.json',authenticate:async req=>{const got=Buffer.from(req.headers.authorization||''),expected=Buffer.from('Bearer '+env.GROWTH_ACCESS_PASSWORD);return got.length===expected.length&&timingSafeEqual(got,expected)?{ok:true,owner:'qa@example.test'}:{ok:false}}})
if(!gateway.available)throw Error('Staging gateway unavailable')
const app=express();app.get('/health',(_q,r)=>r.json({mode:'isolated_synthetic',publishingEnabled:false}));app.use(gateway.handle);app.listen(Number(process.env.PORT||3034),'0.0.0.0')
