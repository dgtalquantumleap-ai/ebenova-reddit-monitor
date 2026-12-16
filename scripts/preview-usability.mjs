import express from 'express'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createGrowthApp} from '../lib/growth/server.js'
import {createGrowthStore} from '../lib/growth/store.js'
import {createGrowthWorkflow} from '../lib/growth/workflow.js'
import {createEditorialImporter} from '../lib/growth/editorial.js'
import {frontDeskWeek} from '../content/frontdesk-week-one.js'
import {WORKSPACE} from '../lib/growth/domain.js'
import {setupSourceCatalog} from '../lib/setup-source-catalog.js'
const directory=await mkdtemp(join(tmpdir(),'insights-usability-'))
const store=await createGrowthStore(join(directory,'state.json'))
await createEditorialImporter({store})({workspace:WORKSPACE,principal:'internal-operator'},frontDeskWeek)
const app=express()
// Disposable read-only API fixtures for exercising the legacy React layout.
app.get('/v1/me',(_req,res)=>res.json({email:'owner@example.invalid',plan:'starter',isOnboarded:false,growthDeskAvailable:false}))
app.get('/v1/monitors',(_req,res)=>res.json({monitors:[]}))
app.get('/v1/presets',(_req,res)=>res.json({presets:[
 {id:'synthetic-barbershop',label:'Example barbershop',emoji:'✂️',description:'Fictional appointment and haircut enquiries.',keywords:[{term:'barbershop appointments'}],platforms:['reddit','hackernews','quora']},
 {id:'synthetic-cleaning',label:'Example cleaning business',emoji:'🧹',description:'Fictional cleaning service questions.',keywords:[{term:'cleaning quote'}],platforms:['hackernews']}
]}))
app.get('/v1/platforms',(_req,res)=>res.json({platforms:setupSourceCatalog()}))
app.use('/v1',(_req,res)=>res.status(403).json({error:'Read-only synthetic preview; no provider or monitor writes'}))
app.get('/dashboard',(_req,res)=>res.sendFile(join(process.cwd(),'public/dashboard.html')))
app.use(express.static(join(process.cwd(),'public')))
app.use(createGrowthApp({workflow:createGrowthWorkflow({store}),password:'synthetic-preview-password-1234567890',origin:'http://localhost:3038',secureCookies:false}))
app.listen(3038,'127.0.0.1',()=>console.log('Synthetic usability preview: http://localhost:3038/site-preview — no providers or distribution'))
