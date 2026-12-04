// No production composition imports this entrypoint. Synthetic reader accounts only.
import express from 'express'
import {timingSafeEqual,createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {createGrowthStore} from '../lib/growth/store.js'
import {createProductionMultiResults} from '../lib/growth/multi-production.js'
if(process.env.RAILWAY_SERVICE_ID!=='484c8836-b9f5-4652-9605-950f12c839d1'||process.env.RAILWAY_ENVIRONMENT_ID!=='aa6dd2bb-126f-4b3e-81f5-f2adce232c98')throw Error('Isolated staging required')
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
if(!['QA_MULTI_CA_READER','QA_MULTI_US_READER'].every(k=>/^[a-f0-9]{64}$/.test(process.env[k]||''))||process.env.QA_MULTI_CA_READER===process.env.QA_MULTI_US_READER)throw Error('Separate staging readers required')
const enrollments=[{id:'11111111-1111-4111-8111-111111111111',country:'CA',environment:'sandbox',tenantId:'tenant-ca',label:'Synthetic Canadian business',readers:['reader-ca']},{id:'22222222-2222-4222-8222-222222222222',country:'US',environment:'sandbox',tenantId:'tenant-us',label:'Synthetic U.S. business',readers:['reader-us']}]
const readers=['CA','US'].map(country=>({ownerHash:createHash('sha256').update(country.toLowerCase()+'@synthetic.example.test').digest('hex'),principal:'reader-'+country.toLowerCase(),tenantId:'tenant-'+country.toLowerCase()}))
const store=await createGrowthStore('/data/multi-results/state.json'),app=express()
app.disable('x-powered-by');app.get('/health',(_q,r)=>r.json({mode:'synthetic_two_businesses',publishingEnabled:false,ingestionEnabled:process.env.QA_MULTI_INGEST_ENABLED==='true'}))
const multi=await createProductionMultiResults({store,expectedEnvironment:'sandbox',env:{GROWTH_MULTI_RESULTS_ENABLED:'true',GROWTH_MULTI_RESULTS_INGEST_ENABLED:String(process.env.QA_MULTI_INGEST_ENABLED==='true'),GROWTH_MULTI_RESULTS_ENROLLMENTS:JSON.stringify(enrollments),GROWTH_MULTI_RESULTS_READERS:JSON.stringify(readers),GROWTH_MULTI_RESULTS_CA_SECRET:process.env.QA_MULTI_CA_SECRET,GROWTH_MULTI_RESULTS_US_SECRET:process.env.QA_MULTI_US_SECRET},authenticate:async req=>{
 for(const country of ['CA','US'])if(same(req.headers.authorization,'Bearer '+process.env['QA_MULTI_'+country+'_READER']))return {ok:true,owner:country.toLowerCase()+'@synthetic.example.test'}
 return {ok:false}
}})
app.use(multi.router)
app.get('/',async(_q,r)=>r.type('html').send(await readFile(new URL('../public/workspace-results.html',import.meta.url),'utf8')))
app.get('/workspace-results.js',async(_q,r)=>r.type('js').send(await readFile(new URL('../public/workspace-results.js',import.meta.url),'utf8')))
app.listen(Number(process.env.PORT||3034),'0.0.0.0')
