import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
test('manual alert check sends one idempotent labelled internal email with tracking off; uncertainty cannot retry',async()=>{
 const m=await import('../scripts/check-internal-tracking-email.js'),directory=await mkdtemp(join(tmpdir(),'internal-email-')),env={RAILWAY_SERVICE_ID:'3a546efd-e63b-427b-93ca-2a9b9d01b72b',GROWTH_FUNNEL_PRODUCTION_INGEST_ENABLED:'false',GROWTH_FUNNEL_PRODUCTION_EMAIL_ENABLED:'false',GROWTH_FUNNEL_PRODUCTION_EMAIL_KEY:'re_synthetic_only'},synced=[],sync=async dir=>synced.push(dir);
 try{let calls=0;const runId=randomUUID(),receipt=randomUUID(),request=async(url,o)=>{calls++;assert.ok(synced.length>=2);assert.equal(synced[1],directory);assert.equal(url,'https://api.resend.com/emails');assert.equal(o.redirect,'error');assert.equal(o.headers['idempotency-key'],'internal-tracking-check-'+runId);const b=JSON.parse(o.body);assert.deepEqual(b.to,['info@ebenova.net']);assert.match(b.subject,/QA.*internal tracking/);assert.match(b.text,/Tracking and automatic email dispatch remain off/);return Response.json({id:receipt})};
 const r=await m.runInternalAlertCheck({env,runId,directory,request,sync});assert.equal(r.status,'accepted');assert.equal(r.providerReceipt,receipt);assert.equal(calls,2);await m.runInternalAlertCheck({env,runId,directory,request,sync});assert.equal(calls,2);
 let ambiguous=0;const uncertain=randomUUID(),bad=async()=>{ambiguous++;throw Error('private provider failure')};const failed=await m.runInternalAlertCheck({env,runId:uncertain,directory,request:bad,sync});assert.equal(failed.status,'uncertain');assert.ok(!JSON.stringify(failed).includes('private'));await m.runInternalAlertCheck({env,runId:uncertain,directory,request:bad,sync});assert.equal(ambiguous,1);
 await assert.rejects(m.runInternalAlertCheck({env:{...env,GROWTH_FUNNEL_PRODUCTION_EMAIL_ENABLED:'true'},runId:randomUUID(),directory,request}));assert.equal(calls,2);
 await assert.rejects(m.runInternalAlertCheck({env,runId:randomUUID(),directory,request,sync:async()=>{throw Error('Sync failed')}}));assert.equal(calls,2);
 }finally{await rm(directory,{recursive:true,force:true})}
})
