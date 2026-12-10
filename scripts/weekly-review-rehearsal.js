// Local synthetic preview only. This is not a provider or production launcher.
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createGrowthStore} from '../lib/growth/store.js'
import {createGrowthWorkflow} from '../lib/growth/workflow.js'
import {createGrowthApp} from '../lib/growth/server.js'
import {createWeeklyReview} from '../lib/growth/weekly-review.js'
import {createEditorialImporter} from '../lib/growth/editorial.js'
import {createImageWorkflow} from '../lib/growth/image-workflow.js'
import {frontDeskWeek} from '../content/frontdesk-week-one.js'

if(process.env.RAILWAY_PROJECT_ID||process.env.NODE_ENV==='production')throw Error('Rehearsal is loopback-only')
const directory=process.env.WEEKLY_REHEARSAL_DIRECTORY||await mkdtemp(join(tmpdir(),'insights-weekly-preview-'))
const store=await createGrowthStore(join(directory,'state.json')),actor={workspace:'ebenova-frontdesk',principal:'internal-operator'}
const weeklyReview=createWeeklyReview({store,suppressionCheck:async p=>p.synthetic&&p.sourceUrl.startsWith('https://salon.example/')?'clear':'unknown'})
await createEditorialImporter({store})(actor,frontDeskWeek)
for(const [id,business,fit]of [
 ['synthetic-barber','Example Barber Studio','Synthetic fit: a small team wants to collect callback requests while serving guests.'],
 ['synthetic-lash','Example Lash Studio','Synthetic fit: staff want a clear answer to opening-hours questions outside staffed phone hours.'],
 ['synthetic-hair','Example Hair Studio','Synthetic fit: the owner wants approved business answers alongside the current booking link.'],
]){
 if((await store.read()).weeklyReview?.prospects[id])continue
 await weeklyReview.curate(actor,{id,business,fit,market:'Calgary, Canada',sourceUrl:'https://salon.example/'+id,observedAt:new Date().toISOString(),contactStatus:'new',draft:'Synthetic invitation: could a ten-minute review of business-question handling and callback capture be useful? This example will not be sent.',synthetic:true})
}
const port=Number(process.env.PORT||3037),password='synthetic-weekly-preview-password-000000'
const app=createGrowthApp({workflow:createGrowthWorkflow({store,generate:async()=>{throw Error('Rehearsal has no AI provider')}}),weeklyReview,weeklyIntakeEnabled:true,password,origin:'http://127.0.0.1:'+port,secureCookies:false,liveEnabled:false,media:createImageWorkflow({store,directory:join(directory,'images'),enabled:false})})
const server=app.listen(port,'127.0.0.1',()=>console.log('SYNTHETIC_WEEKLY_PREVIEW '+JSON.stringify({url:'http://127.0.0.1:'+port+'/growth',directory,password,synthetic:true,publishing:false,sending:false})))
process.on('SIGTERM',()=>server.close(()=>process.exit(0)))
