// Local synthetic staging only. No .env, production volume or provider keys.
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import express from 'express'
import {createGrowthApp} from '../lib/growth/server.js'
import {createGrowthStore} from '../lib/growth/store.js'
import {createGrowthWorkflow} from '../lib/growth/workflow.js'
import {createSchedulingWorkflow} from '../lib/growth/scheduling.js'
import {createEditorialImporter} from '../lib/growth/editorial.js'
import {frontDeskWeek} from '../content/frontdesk-week-one.js'
import {createProductionFunnel,provisionFunnelStorage} from '../lib/growth/funnel-production.js'
const dir=await mkdtemp(join(tmpdir(),'insights-attention-preview-')),ledger=join(dir,'ledger'),store=await createGrowthStore(join(dir,'growth.json')),importer=createEditorialImporter({store})
await importer({workspace:'ebenova-frontdesk',principal:'internal-operator'},frontDeskWeek);await provisionFunnelStorage(ledger)
const funnel=await createProductionFunnel({directory:ledger,env:{GROWTH_FUNNEL_PRODUCTION_SCOPE:'all',GROWTH_FUNNEL_PRODUCTION_INGEST_ENABLED:'true',GROWTH_FUNNEL_ATTENTION_ENABLED:'true',GROWTH_FUNNEL_PRODUCTION_EMAIL_ENABLED:'false',GROWTH_FUNNEL_PRODUCTION_WEBSITE_SECRET:'a'.repeat(64),GROWTH_FUNNEL_PRODUCTION_CANADA_SECRET:'b'.repeat(64),GROWTH_FUNNEL_PRODUCTION_US_SECRET:'c'.repeat(64)},request:async()=>{throw Error('External provider requests forbidden in this preview')}})
const add=async(source,type,minutes,journeyId=randomUUID())=>funnel.accept(source,{schema:1,environment:'production',eventId:randomUUID(),journeyId,market:'CA',businessCountry:type==='signup_created'?'CA':null,type,occurredAt:new Date(Date.now()-minutes*60000).toISOString(),reference:randomUUID().replaceAll('-','').repeat(2)})
const failed=randomUUID(),resolved=randomUUID();await add('website','signup_clicked',55,failed);await add('canada','signup_started',54,failed);await add('canada','validation_failed',50,failed);await add('us','signup_started',40);await add('website','signup_clicked',70);await add('canada','signup_started',2);await add('canada','validation_failed',60,resolved);await add('canada','signup_created',50,resolved)
const port=8767,origin='http://127.0.0.1:'+port,password='synthetic-attention-preview-000000000000'
const app=express();app.get(['/','/growth'],async(_req,res)=>res.type('html').send((await readFile(new URL('../public/growth.html',import.meta.url),'utf8')).replace('Staging · Drafts only','Synthetic staging · Fictional journeys')))
app.use(createGrowthApp({productionFunnel:funnel,workflow:createGrowthWorkflow({store}),scheduler:createSchedulingWorkflow({store}),editorialImport:importer,password,origin,secureCookies:false,liveEnabled:false}))
const server=app.listen(port,'127.0.0.1',()=>console.log(JSON.stringify({syntheticOnly:true,url:origin+'/growth',password,emailDispatch:false,publishingEnabled:false,outreachPaused:true,items:3})))
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{await funnel.close();server.close(()=>process.exit())})
