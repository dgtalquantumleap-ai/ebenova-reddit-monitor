import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile,unlink,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createJournalStore} from '../lib/email-suppression/store.js'
const initial={scope:'ebenova-acquisition',owner:'fixture-owner',revision:0,stops:[]}
const reduce=(s,e,sequence)=>{s.stops.push(e.data.recipient);s.revision=sequence;return s}
const validate=s=>{assert.equal(s.scope,initial.scope);assert.equal(s.owner,initial.owner);assert.equal(s.revision,s.stops.length);return s}
async function setup(extra={}){const path=join(await mkdtemp(join(tmpdir(),'journal-')),'ledger');return {path,store:await createJournalStore(path,{initial,reduce,validate,...extra})}}
const entry=recipient=>({id:crypto.randomUUID(),type:'stop',at:new Date().toISOString(),actor:'fixture-owner',data:{recipient}})

test('journal persists a hash chain and replays two handles without losing stops',async()=>{
 const {path,store}=await setup(),other=await createJournalStore(path,{initial,reduce,validate})
 await Promise.all([store.append(()=>entry('a@example.test')),other.append(()=>entry('b@example.test'))])
 assert.equal((await other.read()).stops.length,2)
 const snapshot=await store.export();assert.equal(snapshot.entries.length,2);assert.equal(snapshot.head.sequence,2)
})

test('missing acknowledged journal or initialized state fails closed',async()=>{
 const {path,store}=await setup();await store.append(()=>entry('a@example.test'))
 await unlink(join(path,'journal','000000000001.json'))
 await assert.rejects(store.read(),/journal|recovery|missing/i)
 await assert.rejects(createJournalStore(path,{initial,reduce,validate}),/journal|recovery|missing/i)
})

test('partial commit after journal sync cannot yield an allow state or silently reset',async()=>{
 let fail=true;const {path,store}=await setup({fault:phase=>{if(fail&&phase==='before_head')throw Error('simulated disk full')}})
 await assert.rejects(store.append(()=>entry('a@example.test')),/disk full/);fail=false
 await assert.rejects(store.read(),/recovery/i)
 const raw=JSON.parse(await readFile(join(path,'journal','000000000001.json'),'utf8'));assert.equal(raw.event.data.recipient,'a@example.test')
})

test('stale lock and tampered entry fail closed rather than deleting evidence',async()=>{
 const {path,store}=await setup();await store.append(()=>entry('a@example.test'))
 const p=join(path,'journal','000000000001.json'),raw=JSON.parse(await readFile(p,'utf8'));raw.event.data.recipient='changed@example.test';await writeFile(p,JSON.stringify(raw))
 await assert.rejects(store.read(),/journal|hash/i)
 const other=await setup();await mkdir(other.path+'.lock');await assert.rejects(other.store.read(),/lock/i)
})

test('Linux confirms directory sync; unsupported filesystems expose an unverified durability capability',async()=>{
 const {store}=await setup();assert.equal(store.durability().directorySynced,process.platform!=='win32')
 const {store:unsupported}=await setup({syncDirectory:async()=>false});assert.equal(unsupported.durability().directorySynced,false)
})
