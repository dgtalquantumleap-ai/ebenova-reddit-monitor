import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createGrowthStore} from '../lib/growth/store.js'
import {createGrowthWorkflow} from '../lib/growth/workflow.js'
import {socialPackage} from '../lib/growth/social-package.js'
import {createImageWorkflow} from '../lib/growth/image-workflow.js'
import {generateOpenAIImage,validatePng} from '../lib/growth/image-provider.js'
import {createGrowthApp} from '../lib/growth/server.js'
import {routeAIWithProviders} from '../lib/ai-router.js'
const actor={workspace:'ebenova-frontdesk',principal:'internal-operator'}
// One-pixel PNG with verified chunk CRCs and a valid compressed scanline.
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=','base64')
const sample={themes:[{title:'Business questions',observation:'Ebenova answers business questions.',hypothesis:'Owners may value callback support.',evidenceIds:['owned-frontdesk']}],drafts:['linkedin','facebook','instagram'].map(channel=>({channel,title:'Help while you work',body:'Ebenova Front Desk can answer business questions and capture callback requests. https://ebenova.net/#demo',evidenceIds:['owned-frontdesk'],visualBrief:{format:'tip_card',headline:'Your shop. Your rules.',concept:'An illustrated salon door with a simple policy sign.',altText:'An example salon door sign describing shop policy.'}})),websiteBrief:{title:'Explain the business',body:'Explain how business information supports answering customer questions.',evidenceIds:['owned-frontdesk']}}
async function setup(provider=async()=>png,enabled=true){const directory=await mkdtemp(join(tmpdir(),'growth-media-')),path=join(directory,'state.json'),store=await createGrowthStore(path);const workflow=createGrowthWorkflow({store,generate:async()=>({ok:true,text:JSON.stringify(sample),model:'synthetic'})});const pack=await workflow.generate(actor,{requestId:'media-seed-001',evidenceIds:['owned-frontdesk']});return {directory,path,store,workflow,pack,media:createImageWorkflow({store,directory:join(directory,'images'),generate:provider,enabled})}}

test('social packages retain copy and credits, use relevant metadata and preserve accessibility descriptions',()=>{
  for(let index=0;index<3;index++){const pack={...sample,id:'pack',version:1,sourceCredits:['credit one','credit two','credit three']},result=socialPackage(pack,index);assert.ok(result.caption.includes(pack.drafts[index].body));assert.ok(result.caption.includes(pack.sourceCredits[index]));assert.equal(result.altText,pack.drafts[index].visualBrief.altText);assert.ok(result.hashtags.length<=3);assert.ok(!result.hashtags.some(tag=>/viral|fyp|trending/i.test(tag)));assert.ok(!result.keywords.some(word=>/guarantee/i.test(word)))}
  assert.equal(socialPackage({...sample,id:'pack',version:1},1).hashtags.length,0)
  const original={...sample,id:'pack',version:1},reviewed=structuredClone(original);reviewed.version=2;reviewed.drafts[0].status='reviewed'
  assert.equal(socialPackage(original,0).sourceHash,socialPackage(reviewed,0).sourceHash)
  reviewed.drafts[0].body+=' Changed caption.';assert.notEqual(socialPackage(original,0).sourceHash,socialPackage(reviewed,0).sourceHash)
})
test('image generation has a named router task with no text-provider fallback',async()=>{
  let fallback=0,calls=0
  const result=await routeAIWithProviders({GROWTH_IMAGE:{name:'synthetic-image',available:()=>true,call:async()=>{calls++;throw new Error('synthetic failure')}},GROQ_FAST:{name:'must-not-call',call:async()=>{fallback++;return 'bad'}}},{task:'growth_social_image',prompt:'Synthetic brief',costCap:async key=>({allowed:key==='GROWTH_IMAGE',used:1,max:2})})
  assert.equal(calls,1);assert.equal(fallback,0);assert.equal(result.ok,false)
})
test('image adapter uses one fixed authenticated generation endpoint and refuses remote URLs, bad PNGs and provider errors',async()=>{
  let options,url;const result=await generateOpenAIImage({key:'synthetic-key',prompt:'Synthetic approved image brief',fetchImpl:async(u,o)=>{url=u;options=o;return new Response(JSON.stringify({data:[{b64_json:png.toString('base64')}]}),{headers:{'content-type':'application/json'}})}})
  assert.deepEqual(result,png);assert.equal(url,'https://api.openai.com/v1/images/generations');assert.equal(options.redirect,'error');const body=JSON.parse(options.body);assert.equal(body.model,'gpt-image-2');assert.equal(body.n,1);assert.equal(body.output_format,'png')
  for(const response of [new Response('private error detail',{status:401}),new Response(JSON.stringify({data:[{url:'https://unreviewed.test/image.png'}]}),{headers:{'content-type':'application/json'}}),new Response(JSON.stringify({data:[{b64_json:Buffer.from('not a PNG').toString('base64')}]}),{headers:{'content-type':'application/json'}})])await assert.rejects(generateOpenAIImage({key:'synthetic-key',prompt:'Synthetic brief',fetchImpl:async()=>response}),/unavailable|invalid/i)
})
test('PNG validation rejects fabricated headers, missing pixel data, CRC corruption and trailing payloads',()=>{
  const fake=Buffer.alloc(45);png.subarray(0,24).copy(fake);fake.write('IEND',37)
  assert.throws(()=>validatePng(fake),/invalid/i)
  const corrupt=Buffer.from(png);corrupt[corrupt.length-5]^=1;assert.throws(()=>validatePng(corrupt),/invalid/i)
  assert.throws(()=>validatePng(Buffer.concat([png,Buffer.from('payload')])),/invalid/i)
  assert.doesNotThrow(()=>validatePng(png))
})
test('disabled images and unauthorized or stale requests never reserve or call a provider',async()=>{
  let calls=0;const s=await setup(async()=>{calls++;return png},false),input={requestId:'image-off-001',packId:s.pack.id,index:0,version:s.pack.version}
  await assert.rejects(s.media.generate(actor,input),/disabled/);assert.equal((await s.store.read()).media.attempts,0);assert.equal(calls,0)
  const live=createImageWorkflow({store:s.store,directory:join(s.directory,'images'),enabled:true,generate:async()=>{calls++;return png}})
  await assert.rejects(live.generate({...actor,workspace:'other'},input),/workspace/);await assert.rejects(live.generate(actor,{...input,version:999}),/version/);assert.equal(calls,0)
})
test('concurrent image retries reserve once, save privately, verify integrity and survive restart without text-budget use',async()=>{
  let release,started;const entered=new Promise(resolve=>{started=resolve}),wait=new Promise(resolve=>{release=resolve});let calls=0;const s=await setup(async()=>{calls++;started();await wait;return png}),input={requestId:'image-once-001',packId:s.pack.id,index:0,version:s.pack.version}
  const pending=s.media.generate(actor,input);await entered;await assert.rejects(s.media.generate(actor,input),/progress/);release();const asset=await pending
  assert.equal((await s.media.generate(actor,input)).id,asset.id);assert.equal((await s.media.generate(actor,{...input,requestId:'image-reopen-001'})).id,asset.id);assert.equal(calls,1)
  assert.deepEqual(await s.media.read(actor,asset.id),png);const saved=await createGrowthStore(s.path),reopened=createImageWorkflow({store:saved,directory:join(s.directory,'images'),enabled:true,generate:async()=>{throw new Error('must not call')}})
  assert.equal((await reopened.generate(actor,input)).id,asset.id);assert.equal((await saved.read()).attempts,1);assert.equal((await saved.read()).media.attempts,1)
  await writeFile(join(s.directory,'images',asset.id+'.png'),'corrupted');await assert.rejects(reopened.read(actor,asset.id),/integrity/)
})
test('image failures stay spent, cap cannot reset, and edits require a new source hash',async()=>{
  const s=await setup(async()=>{throw new Error('secret key details')});for(let i=0;i<2;i++)await assert.rejects(s.media.generate(actor,{requestId:'image-fail-00'+i,packId:s.pack.id,index:i,version:1}),/unavailable/)
  await assert.rejects(s.media.generate(actor,{requestId:'image-over-003',packId:s.pack.id,index:2,version:1}),/budget/)
  const raw=JSON.parse(await readFile(s.path,'utf8'));assert.ok(!JSON.stringify(raw).includes('secret key details'));raw.media.attempts=0;await writeFile(s.path,JSON.stringify(raw));await assert.rejects(createGrowthStore(s.path),/state/)
})

test('image endpoints require sign-in and CSRF, serve a private PNG, and mark edited-source images stale',async t=>{
  const s=await setup(),origin='http://localhost:3000',app=createGrowthApp({workflow:s.workflow,media:s.media,password:'test-only-password-for-media-00000000',origin,secureCookies:false})
  const http=app.listen(0,'127.0.0.1');await new Promise(resolve=>http.once('listening',resolve));t.after(()=>new Promise(resolve=>http.close(resolve)))
  const url='http://127.0.0.1:'+http.address().port
  assert.equal((await fetch(url+'/api/growth/images/00000000-0000-4000-8000-000000000000')).status,401)
  const login=await fetch(url+'/api/growth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({password:'test-only-password-for-media-00000000'})}),cookie=login.headers.get('set-cookie').split(';')[0],{csrf}=await login.json()
  const input={requestId:'image-http-001',packId:s.pack.id,index:0,version:1},post=(path,body,extra={})=>fetch(url+path,{method:'POST',headers:{origin,cookie,'content-type':'application/json','x-csrf-token':csrf,...extra},body:JSON.stringify(body)})
  assert.equal((await post('/api/growth/images/generate',input,{'x-csrf-token':''})).status,403)
  const response=await post('/api/growth/images/generate',input);assert.equal(response.status,200);const asset=await response.json()
  const image=await fetch(url+'/api/growth/images/'+asset.id,{headers:{cookie}});assert.equal(image.headers.get('content-type'),'image/png');assert.equal(image.headers.get('cache-control'),'no-store');assert.deepEqual(Buffer.from(await image.arrayBuffer()),png)
  await s.workflow.edit(actor,s.pack.id,{version:1,index:0,body:'Updated business-question and callback copy for this saved draft.',status:'draft'})
  const updated=await(await fetch(url+'/api/growth/state',{headers:{cookie}})).json();assert.notEqual(updated.packs[s.pack.id].socialPackages[0].sourceHash,asset.sourceHash)
  assert.equal(updated.media.attempts,1);assert.equal(updated.attempts,1);assert.equal(updated.distributionEnabled,false)
  assert.ok(!JSON.stringify(updated).includes('test-only-password'))
})

test('disabled hosted image route returns before quota changes and interrupted requests cannot auto-retry',async()=>{
  const s=await setup(),state=JSON.parse(await readFile(s.path,'utf8')),at=new Date().toISOString(),sourceHash=socialPackage(s.pack,0).sourceHash
  const {createHash}=await import('node:crypto'),inputHash=createHash('sha256').update(JSON.stringify({packId:s.pack.id,index:0,version:1,sourceHash})).digest('hex')
  state.media={attempts:1,assets:{},runs:{'image-interrupted-001':{status:'running',inputHash,packId:s.pack.id,index:0,sourceVersion:1,sourceHash,at}}};state.audit.push({type:'image.reserved',at,requestId:'image-interrupted-001'})
  await writeFile(s.path,JSON.stringify(state));const reopened=await createGrowthStore(s.path),media=createImageWorkflow({store:reopened,directory:join(s.directory,'images'),enabled:true,generate:async()=>{throw new Error('must not call')}})
  await assert.rejects(media.generate(actor,{requestId:'image-interrupted-001',packId:s.pack.id,index:0,version:1}),/interrupted/)
  assert.equal((await reopened.read()).media.attempts,1)
})

test('template previews are content-bound and private, leave provider budgets untouched, and work with live generation disabled',async t=>{
  let calls=0;const s=await setup(async()=>{calls++;return png},false),sourceHash=socialPackage(s.pack,0).sourceHash
  assert.equal(typeof s.media.template,'function')
  const graphic=await s.media.template(actor,{packId:s.pack.id,index:0,sourceHash})
  assert.deepEqual(validatePng(graphic),{width:1080,height:1350});assert.equal(calls,0)
  assert.equal((await s.store.read()).media.attempts,0);assert.equal((await s.store.read()).attempts,1)
  await assert.rejects(s.media.template({...actor,workspace:'other'},{packId:s.pack.id,index:0,sourceHash}),/workspace/)
  await assert.rejects(s.media.template(actor,{packId:s.pack.id,index:0,sourceHash:'0'.repeat(64)}),/conflict/)
  const origin='http://localhost:3000',app=createGrowthApp({workflow:s.workflow,media:s.media,password:'test-only-password-for-media-00000000',origin,secureCookies:false})
  const http=app.listen(0,'127.0.0.1');await new Promise(resolve=>http.once('listening',resolve));t.after(()=>new Promise(resolve=>http.close(resolve)))
  const url='http://127.0.0.1:'+http.address().port,path=`/api/growth/templates/${s.pack.id}/0/${sourceHash}`
  assert.equal((await fetch(url+path)).status,401)
  const login=await fetch(url+'/api/growth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({password:'test-only-password-for-media-00000000'})}),cookie=login.headers.get('set-cookie').split(';')[0]
  const result=await fetch(url+path,{headers:{cookie}});assert.equal(result.status,200);assert.equal(result.headers.get('content-type'),'image/png');assert.equal(result.headers.get('cache-control'),'no-store')
  assert.deepEqual(Buffer.from(await result.arrayBuffer()),graphic)
  await s.workflow.edit(actor,s.pack.id,{version:1,index:0,body:'Updated business information for a saved template preview.',status:'draft'})
  assert.equal((await fetch(url+path,{headers:{cookie}})).status,409)
})

test('Cloudflare live configuration requires its own token, account and spending gate before quota reservation',async()=>{
  const s=await setup(),input={requestId:'cloudflare-off-001',packId:s.pack.id,index:0,version:1}
  for(const config of [{providerName:'cloudflare',accountId:'a'.repeat(32),key:'synthetic-key'},{providerName:'cloudflare',accountId:'invalid',key:'synthetic-key',spendApproved:true},{providerName:'unknown',key:'synthetic-key',spendApproved:true}]){
    const media=createImageWorkflow({store:s.store,directory:join(s.directory,'images'),enabled:true,...config})
    assert.equal(media.enabled,false);await assert.rejects(media.generate(actor,input),/disabled/)
  }
  assert.equal((await s.store.read()).media.attempts,0)
})

test('Cloudflare background-to-branded-asset pipeline reserves once across retries and retains provenance on restart',async()=>{
  const {createRequire}=await import('node:module'),require=createRequire(new URL('../lib/growth/image-template.js',import.meta.url)),sharp=require('sharp')
  const background=await sharp({create:{width:64,height:64,channels:3,background:'#254c46'}}).jpeg().toBuffer()
  const s=await setup();let calls=0
  const media=createImageWorkflow({store:s.store,directory:join(s.directory,'images'),enabled:true,providerName:'cloudflare',accountId:'a'.repeat(32),key:'synthetic-test-only',spendApproved:true,fetchImpl:async()=>{calls++;return Response.json({success:true,result:{image:background.toString('base64')}})}})
  const input={requestId:'cloudflare-once-001',packId:s.pack.id,index:0,version:1},asset=await media.generate(actor,input)
  assert.equal(asset.provider,'cloudflare_flux_schnell');assert.equal(asset.status,'review_required');assert.equal(asset.width,1080);assert.ok(asset.altText.includes(s.pack.drafts[0].visualBrief.headline))
  assert.equal((await media.generate(actor,input)).id,asset.id);assert.equal(calls,1)
  assert.deepEqual(validatePng(await media.read(actor,asset.id)),{width:1080,height:1350})
  const reopened=await createGrowthStore(s.path);assert.equal((await reopened.read()).media.assets[asset.id].provider,'cloudflare_flux_schnell');assert.equal((await reopened.read()).media.attempts,1);assert.equal((await reopened.read()).attempts,1)
})

test('existing multiline visual headlines survive reload and remain readable in the workspace and template',async t=>{
  const s=await setup(),raw=JSON.parse(await readFile(s.path,'utf8')),headline='Your shop.\n\tYour rules.'
  raw.packs[s.pack.id].drafts[0].visualBrief.headline=headline;await writeFile(s.path,JSON.stringify(raw))
  const store=await createGrowthStore(s.path),workflow=createGrowthWorkflow({store}),media=createImageWorkflow({store,directory:join(s.directory,'images')})
  const origin='http://localhost:3000',app=createGrowthApp({workflow,media,password:'test-only-password-for-media-00000000',origin,secureCookies:false})
  const http=app.listen(0,'127.0.0.1');await new Promise(resolve=>http.once('listening',resolve));t.after(()=>new Promise(resolve=>http.close(resolve)))
  const url='http://127.0.0.1:'+http.address().port,login=await fetch(url+'/api/growth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({password:'test-only-password-for-media-00000000'})}),cookie=login.headers.get('set-cookie').split(';')[0]
  const response=await fetch(url+'/api/growth/state',{headers:{cookie}});assert.equal(response.status,200)
  const state=await response.json(),content=state.packs[s.pack.id].socialPackages[0]
  assert.equal(content.graphic.headline,'Your shop. Your rules.');assert.equal(state.packs[s.pack.id].drafts[0].visualBrief.headline,headline)
  const rendered=await media.template(actor,{packId:s.pack.id,index:0,sourceHash:content.sourceHash})
  assert.deepEqual(validatePng(rendered),{width:1080,height:1350});assert.equal((await store.read()).media.attempts,0)
})
