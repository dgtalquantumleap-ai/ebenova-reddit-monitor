import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {createGrowthStore} from '../lib/growth/store.js'
import {createFrontDeskResults,createFrontDeskResultHandler,signFrontDeskResult} from '../lib/growth/frontdesk-results.js'
import express from 'express'
const workspaceId='11111111-1111-4111-8111-111111111111',secret='b'.repeat(64),at='2026-12-04T03:00:00.000Z',now=()=>at,actor={workspace:'ebenova-frontdesk',principal:'internal-operator'}
const identity=(id,environment)=>'fd-'+createHash('sha256').update(JSON.stringify([workspaceId,id,'checkout_paid',environment])).digest('hex')
async function setup(){const path=join(await mkdtemp(join(tmpdir(),'live-results-')),'state.json'),store=await createGrowthStore(path),results=await createFrontDeskResults({store,workspaceId,environment:'live',now});return {path,store,results}}
test('explicit live results count independently with matching receipts; sandbox and wrong workspace never enter the live ledger',async()=>{
 const {store,results}=await setup(),e={schema:1,eventId:identity('cs_live_example123','live'),workspaceId,environment:'live',type:'checkout_paid',checkoutId:'cs_live_example123',observedAt:at}
 const one=await results.accept(e),two=await results.accept(e);assert.equal(one.eventId,e.eventId);assert.equal(two.duplicate,true)
 const s=await results.list(actor);assert.equal(s.live.payments,1);assert.equal(s.sandbox.checkoutsPaid,0);assert.equal(s.revenue,null);assert.equal(s.attribution,'unattributed')
 await assert.rejects(results.accept({...e,environment:'sandbox'}));await assert.rejects(results.accept({...e,workspaceId:'22222222-2222-4222-8222-222222222222'}))
 await assert.rejects(createFrontDeskResults({store,workspaceId,environment:'sandbox',now}),/environment|scope/)
})
test('signed live connection probe is acknowledged without a payment, audit or provider request',async t=>{
 const {store,results}=await setup(),before=await store.read(),app=express();app.use(createFrontDeskResultHandler({results,enabled:true,secret,now}));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close())
 const body=JSON.stringify({kind:'connection_probe',workspaceId,environment:'live',nonce:'33333333-3333-4333-8333-333333333333'}),timestamp=String(Date.parse(at)/1000)
 const r=await fetch(`http://127.0.0.1:${server.address().port}/integrations/frontdesk/results`,{method:'POST',headers:{'content-type':'application/json','x-ebenova-timestamp':timestamp,'x-ebenova-signature':signFrontDeskResult({body,timestamp,secret})},body})
 assert.equal(r.status,200);const reply=await r.json();assert.equal(reply.kind,'connection_probe');assert.equal(reply.accepted,true);assert.equal(reply.nonce,'33333333-3333-4333-8333-333333333333');assert.deepEqual(await store.read(),before)
})
