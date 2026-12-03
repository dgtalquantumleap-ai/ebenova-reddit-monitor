import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createGrowthStore} from '../lib/growth/store.js'
import {createEditorialImporter} from '../lib/growth/editorial.js'
import {frontDeskWeek} from '../content/frontdesk-week-one.js'
import {graphicSpec} from '../lib/growth/image-template.js'
const actor={workspace:'ebenova-frontdesk',principal:'internal-operator'}
const input=()=>({requestId:'f3271175-e975-40c8-8a21-569eff79f530',entries:Array.from({length:7},(_,i)=>({day:i+1,title:'Useful business questions',pack:{themes:[{title:'Business questions',observation:'Ebenova answers business questions.',hypothesis:'Owners may value clear answers.',evidenceIds:['owned-frontdesk']}],drafts:['linkedin','facebook','instagram'].map(channel=>({channel,title:'Business questions',body:'Answer business questions and capture a callback request. Explore https://ebenova.net/#demo',evidenceIds:['owned-frontdesk'],visualBrief:{format:'single_image',headline:'Clear business answers',concept:'An illustrative branded question card.',altText:'An illustrative business question card.'}})),websiteBrief:{title:'Useful business answers',body:'Publish your business information where customers can find it.',evidenceIds:['owned-frontdesk']}}}))})
async function setup(){const path=join(await mkdtemp(join(tmpdir(),'editorial-')),'state.json'),store=await createGrowthStore(path);return {path,store,importer:createEditorialImporter({store})}}
test('editorial import saves seven draft packs once, preserves budgets and survives restart',async()=>{
 const f=await setup(),value=input();const [a,b]=await Promise.all([f.importer(actor,value),f.importer(actor,value)])
 assert.deepEqual(a,b);assert.equal(a.packIds.length,7)
 const s=await f.store.read();assert.equal(s.attempts,0);assert.deepEqual(s.requests,{});assert.equal(s.media.attempts,0);assert.equal(Object.keys(s.scheduling.jobs).length,0)
 assert.equal(Object.values(s.packs).flatMap(p=>p.drafts).filter(d=>d.status==='draft').length,21)
 const reload=await createGrowthStore(f.path);assert.equal(Object.keys((await reload.read()).packs).length,7)
 value.entries[0].title='Changed editorial title';await assert.rejects(f.importer(actor,value),/conflict/)
})
test('editorial input rejects wrong tenant, missing day, fake citations and extra approvals atomically',async()=>{
 const f=await setup();await assert.rejects(f.importer({...actor,workspace:'other'},input()),/Unauthorized/)
 for(const mutate of [v=>v.entries.pop(),v=>v.entries[1].day=1,v=>v.entries[0].pack.drafts[0].evidenceIds=['invented'],v=>v.entries[0].pack.drafts[0].status='reviewed']){
  const v=input();mutate(v);await assert.rejects(f.importer(actor,v))
 }
 assert.equal(Object.keys((await f.store.read()).packs).length,0)
})
test('editorial ledger deletion or orphaned references fail closed',async()=>{
 const f=await setup();await f.importer(actor,input());const saved=JSON.parse(await readFile(f.path,'utf8'))
 delete saved.editorialImports;await writeFile(f.path,JSON.stringify(saved));await assert.rejects(createGrowthStore(f.path),/editorial/)
})
test('curated week loads as seven draft days and graphic questions match booking and number topics',async()=>{
 const f=await setup();await f.importer(actor,frontDeskWeek)
 const s=await f.store.read(),packs=Object.values(s.packs)
 assert.equal(packs.length,7);assert.equal(new Set(packs.map(p=>p.editorial.day)).size,7)
 assert.ok(packs.every(p=>p.drafts.every(d=>d.status==='draft'&&d.body.includes('https://ebenova.net/#demo'))))
 assert.match(graphicSpec(packs[5].drafts[1]).question,/appointment confirmed/)
 assert.match(graphicSpec(packs[6].drafts[1]).question,/business number/)
})
