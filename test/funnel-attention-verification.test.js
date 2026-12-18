import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {verifyNextSignup} from '../lib/growth/funnel-attention-verification.js'
import {createProductionFunnel,provisionFunnelStorage} from '../lib/growth/funnel-production.js'
const at=Date.parse('2026-12-18T10:00:00Z'),after=new Date(at).toISOString(),journey=randomUUID(),actor={workspace:'ebenova-frontdesk',principal:'internal-operator'}
const row=(type,offset=1000,source='canada',id=journey)=>({source,received:at+offset,event:{schema:1,environment:'production',eventId:randomUUID(),journeyId:id,market:'CA',businessCountry:source==='us'?'US':'CA',type,occurredAt:new Date(at+offset).toISOString(),reference:'d'.repeat(64)}})
const view=rows=>verifyNextSignup(rows,{after,now:at+5000})

test('next signup ignores old delivery and internal validation; requires exact native journey linkage',()=>{
 assert.equal(view([row('signup_created',-1),row('internal_validation')]).status,'waiting')
 assert.equal(view([row('signup_created',1000,'us'),row('signup_started')]).status,'linkage_limited')
 const receipt=view([row('signup_started'),row('validation_failed',2000),row('signup_created',3000)])
 assert.equal(receipt.status,'verified');assert.equal(receipt.validationFailureObserved,true);assert.equal(receipt.matchingIssueCleared,true)
 assert.ok(!JSON.stringify(receipt).includes(journey));assert.ok(!JSON.stringify(receipt).includes('d'.repeat(64)))
})
test('first observed signup wins; replay, expiry, recovery and corruption never invent success',()=>{
 const first=row('signup_created',2000),later=row('signup_created',4000,'us',randomUUID())
 assert.equal(view([later,first]).source,'canada');assert.equal(view([first,first,later]).status,'linkage_limited')
 assert.equal(verifyNextSignup([first],{after,now:at+7*86400000}).status,'expired')
 assert.equal(verifyNextSignup([],{after,now:at+5000,recoveryHold:true}).status,'recovery_limited')
 assert.throws(()=>view([{...first,event:{private:'not trusted'}}]))
})
test('event hook remains off by default and verifies on arrival without email, replay or restart duplication',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'attention-verification-'));await provisionFunnelStorage(directory)
 const env={GROWTH_FUNNEL_PRODUCTION_SCOPE:'all',GROWTH_FUNNEL_PRODUCTION_INGEST_ENABLED:'true',GROWTH_FUNNEL_ATTENTION_ENABLED:'true',GROWTH_FUNNEL_PRODUCTION_EMAIL_ENABLED:'false',GROWTH_FUNNEL_PRODUCTION_WEBSITE_SECRET:'a'.repeat(64),GROWTH_FUNNEL_PRODUCTION_CANADA_SECRET:'b'.repeat(64),GROWTH_FUNNEL_PRODUCTION_US_SECRET:'c'.repeat(64)}
 let time=at+5000,calls=0;const observed=[]
 const options={directory,now:()=>time,request:async()=>{calls++;throw Error('No provider allowed')},onAttentionVerification:r=>observed.push(r)}
 const off=await createProductionFunnel({...options,env});assert.equal((await off.readOwnerState(actor)).attentionVerification,undefined);await off.close()
 env.GROWTH_FUNNEL_ATTENTION_VERIFY_AFTER=after
 const f=await createProductionFunnel({...options,env});t.after(()=>f.close())
 const start=row('signup_started'),failed=row('validation_failed',2000),created=row('signup_created',3000)
 await f.accept('canada',start.event);await f.accept('canada',failed.event);await f.accept('canada',created.event)
 await f.accept('canada',created.event);await f.accept('canada',{...created.event,eventId:randomUUID()})
 assert.equal(observed.length,1);assert.equal(observed[0].status,'verified');assert.equal(calls,0)
 const before=await f.snapshot(),state=await f.readOwnerState(actor);assert.equal(state.attentionVerification.status,'verified');assert.equal(state.attention.total,0);assert.equal(state.email.attempts,0);assert.deepEqual(await f.snapshot(),before)
 await f.close();const restarted=await createProductionFunnel({...options,env});t.after(()=>restarted.close());await restarted.accept('canada',created.event)
 assert.equal(observed.length,1);assert.equal((await restarted.readOwnerState(actor)).attentionVerification.status,'verified')
 time+=8*86400000;await restarted.expire();assert.equal((await restarted.readOwnerState(actor)).attentionVerification.status,'expired')
})
