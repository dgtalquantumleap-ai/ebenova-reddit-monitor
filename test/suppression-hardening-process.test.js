import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {createJournalStore} from '../lib/email-suppression/store.js'
test('native separate processes serialize accepted events without losing a stop',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'suppression-process-'));t.after(()=>rm(directory,{recursive:true,force:true}));const path=join(directory,'state'),initial={count:0},reduce=s=>({count:s.count+1}),validate=s=>s,store=await createJournalStore(path,{initial,reduce,validate,provision:true}),module=pathToFileURL(resolve('lib/email-suppression/store.js')).href
 const run=label=>new Promise((resolve,reject)=>{const source=`import {createJournalStore} from ${JSON.stringify(module)};let store;for(let i=0;i<300&&!store;i++){try{store=await createJournalStore(process.argv[1],{initial:{count:0},reduce:s=>({count:s.count+1}),validate:s=>s})}catch{await new Promise(r=>setTimeout(r,10))}}if(!store)process.exit(2);for(let n=0;n<5;n++){let saved=false;for(let i=0;i<300&&!saved;i++){try{await store.append(()=>({id:crypto.randomUUID(),type:'stop',at:new Date().toISOString(),actor:'fixture',data:{label:process.argv[2],n}}));saved=true}catch(e){if(!e.message.includes('lock'))throw e;await new Promise(r=>setTimeout(r,10))}}if(!saved)process.exit(3)}`;const c=spawn(process.execPath,['--input-type=module','-e',source,path,label],{stdio:['ignore','pipe','pipe'],windowsHide:true});let error='';c.stderr.on('data',d=>error+=d);c.on('error',reject);c.on('close',code=>code===0?resolve():reject(Error('Child failure '+code+': '+error)))})
 await Promise.all([run('first'),run('second')]);assert.equal((await store.read()).count,10);assert.equal((await store.export()).head.sequence,10)
})
