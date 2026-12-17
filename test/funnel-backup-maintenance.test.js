import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import * as store from '../lib/growth/funnel-production-store.js'
test('maintenance backup reads an existing ledger without changing delivery state or creating storage',async()=>{
 assert.equal(typeof store.readFunnelBackup,'function');const root=await mkdtemp(join(tmpdir(),'funnel-backup-')),dir=join(root,'ledger'),at=Date.now();
 try{await assert.rejects(store.readFunnelBackup(join(root,'missing'),at));await store.provisionFunnelStorage(dir);const db=await store.openFunnelStorage(dir),id=randomUUID();
 const result=db.accept('canada',{schema:1,environment:'production',eventId:id,journeyId:randomUUID(),market:'unknown',businessCountry:'CA',type:'internal_validation',occurredAt:new Date(at).toISOString(),reference:'c'.repeat(64)},at);db.reserve(result.job,at);db.close();
 const before=await readFile(join(dir,'ledger.sqlite')),snapshot=await store.readFunnelBackup(dir,at+1000),after=await readFile(join(dir,'ledger.sqlite'));
 assert.deepEqual(before,after);assert.equal(snapshot.jobs[0].status,'reserved');assert.deepEqual(snapshot.events,[]);assert.equal(snapshot.reservations.length,1);assert.equal(snapshot.meta.clock,at+1000);
 await assert.rejects(store.readFunnelBackup(dir,at-1));
 assert.deepEqual(await store.restoreFunnelSnapshot(snapshot,{directory:join(root,'restored'),at:at+2000}),{restored:true,sendingHeld:true});
 }finally{await rm(root,{recursive:true,force:true})}
})
