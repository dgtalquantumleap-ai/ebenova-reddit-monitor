import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import vm from 'node:vm'
import {createGrowthApp} from '../lib/growth/server.js'
const read=name=>readFile(new URL('../public/'+name,import.meta.url),'utf8')
test('sample is anonymous and local only; no provider, publish or send action',async()=>{
 const html=await read('growth-sample.html'),js=await read('growth-sample.js')
 assert.match(html,/Fictional example/);assert.match(html,/Human approval/)
 assert.doesNotMatch(js,/fetch\(|XMLHttpRequest|\.innerHTML|\/api\//)
 assert.match(js,/textContent/);assert.match(js,/sessionStorage/)
 assert.match(html,/for="sample-business"/);assert.match(html,/for="sample-caption"/)
})
test('homepage routes to sample and owner workspace without promising automatic acquisition',async()=>{
 const html=await read('index.html')
 assert.match(html,/href="\/growth\/sample"/);assert.match(html,/href="\/growth"/)
 assert.doesNotMatch(html,/automated conversion reporting is not connected/)
})
test('monitor setup has persistent labels and removes immediate-customer claims',async()=>{
 const html=await read('dashboard.html')
 assert.match(html,/htmlFor="business-description"/);assert.match(html,/id="business-description"/)
 assert.match(html,/htmlFor="business-website"/);assert.match(html,/id="business-website"/)
 assert.doesNotMatch(html,/I'll find your next customer in 4 seconds|4-SECOND ANALYSIS/)
 assert.match(html,/Monitor replies/);assert.match(html,/Explore a sample/)
})
test('growth view prioritizes drafts without rewriting stored state',async()=>{
 const js=await read('growth-usability.js')
 assert.match(js,/insertBefore/);assert.match(js,/Campaign details and advanced tools/)
 assert.doesNotMatch(js,/fetch\(|localStorage|\.innerHTML/)
})
test('anonymous sample and all assets are served without opening private state',async t=>{
 const app=createGrowthApp({password:'synthetic-staging-password-at-least-32',origin:'http://localhost',secureCookies:false})
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)))
 const base='http://127.0.0.1:'+server.address().port
 for(const path of ['/growth/sample','/growth-sample.js','/growth-usability.css','/growth-usability.js','/design-preview','/dashboard-base-preview.css','/dashboard-usability.css','/dashboard-preview.css','/mobile.css'])assert.equal((await fetch(base+path)).status,200,path)
 const preview=await (await fetch(base+'/design-preview')).text()
 assert.match(preview,/Read-only staging design preview/);assert.doesNotMatch(preview,/<script|<form|\sonclick=/i)
 assert.match(preview,/<textarea[^>]+readonly/);assert.match(preview,/<button[^>]+disabled/)
 assert.match(preview,/<li>Hacker News<\/li>/);assert.doesNotMatch(preview,/<li>(?:Reddit|Twitter\/X|Quora|Upwork|Amazon Reviews)<\/li>/)
 assert.equal((await fetch(base+'/api/growth/state')).status,401)
 assert.equal((await fetch(base+'/api/growth/send',{method:'POST'})).status,403)
})
test('sample preserves edited caption on reload, renders hostile text safely and resets only its own key',async()=>{
 const code=await read('growth-sample.js'),storage=new Map(),ids=['sample-business','sample-name','sample-policy','sample-caption','sample-why','graphic-name','graphic-question','sample-form','sample-status','sample-copy','sample-reset','sample-continue','sample-result-title']
 const mount=()=>{
  const nodes=Object.fromEntries(ids.map(id=>[id,{value:id==='sample-business'?'salon':'',textContent:'',focus(){},scrollIntoView(){},select(){}}]))
  vm.runInNewContext(code,{document:{getElementById:id=>nodes[id]},sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},confirm:()=>true,navigator:{clipboard:{writeText:async()=>{}}}})
  return nodes
 }
 const first=mount();first['sample-name'].value='<img src=x onerror=alert(1)>';first['sample-form'].onsubmit({preventDefault(){}})
 assert.equal(first['graphic-name'].textContent,'<img src=x onerror=alert(1)>')
 first['sample-caption'].value='My edited caption';first['sample-caption'].oninput()
 storage.set('unrelated-workspace','do not change');const second=mount();assert.equal(second['sample-caption'].value,'My edited caption')
 second['sample-reset'].onclick();assert.equal(storage.get('unrelated-workspace'),'do not change');assert.notEqual(second['sample-caption'].value,'My edited caption')
})
