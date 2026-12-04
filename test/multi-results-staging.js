// No production composition imports this entrypoint. Synthetic reader accounts only.
import express from 'express'
import {timingSafeEqual} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {createGrowthStore} from '../lib/growth/store.js'
import {createMultiResults,createMultiResultsRouter} from '../lib/growth/multi-results.js'
if(process.env.RAILWAY_SERVICE_ID!=='484c8836-b9f5-4652-9605-950f12c839d1'||process.env.RAILWAY_ENVIRONMENT_ID!=='aa6dd2bb-126f-4b3e-81f5-f2adce232c98')throw Error('Isolated staging required')
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
if(!['QA_MULTI_CA_READER','QA_MULTI_US_READER'].every(k=>/^[a-f0-9]{64}$/.test(process.env[k]||''))||process.env.QA_MULTI_CA_READER===process.env.QA_MULTI_US_READER)throw Error('Separate staging readers required')
const enrollments=[{id:'11111111-1111-4111-8111-111111111111',country:'CA',environment:'sandbox',tenantId:'tenant-ca',label:'Synthetic Canadian business',readers:['reader-ca']},{id:'22222222-2222-4222-8222-222222222222',country:'US',environment:'sandbox',tenantId:'tenant-us',label:'Synthetic U.S. business',readers:['reader-us']}]
const store=await createGrowthStore('/data/multi-results/state.json'),results=await createMultiResults({store,enrollments}),app=express()
app.disable('x-powered-by');app.get('/health',(_q,r)=>r.json({mode:'synthetic_two_businesses',publishingEnabled:false,ingestionEnabled:process.env.QA_MULTI_INGEST_ENABLED==='true'}))
app.use(createMultiResultsRouter({results,enabled:true,ingestionEnabled:process.env.QA_MULTI_INGEST_ENABLED==='true',keys:{CA:process.env.QA_MULTI_CA_SECRET,US:process.env.QA_MULTI_US_SECRET},authenticate:async req=>{
 for(const country of ['CA','US'])if(same(req.get('authorization'),'Bearer '+process.env['QA_MULTI_'+country+'_READER']))return {principal:'reader-'+country.toLowerCase(),tenantId:'tenant-'+country.toLowerCase()}
 return null
}}))
app.get('/',async(_q,r)=>r.type('html').send(await readFile(new URL('../public/workspace-results.html',import.meta.url),'utf8')))
app.get('/workspace-results.js',async(_q,r)=>r.type('js').send(await readFile(new URL('../public/workspace-results.js',import.meta.url),'utf8')))
app.listen(Number(process.env.PORT||3034),'0.0.0.0')
