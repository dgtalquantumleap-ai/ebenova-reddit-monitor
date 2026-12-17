import test from 'node:test'
import assert from 'node:assert/strict'
import {createFunnelSources} from '../lib/growth/signup-funnel-sources.js'
import {randomUUID} from 'node:crypto'
test('source adapters verify account, test payment and exactly-one-number activation rather than accept claimed browser success',async()=>{
 const identity={eventId:randomUUID(),journeyId:randomUUID(),reference:randomUUID(),market:'CA'},at='2026-12-16T23:00:00.000Z',events=[]
 let record={id:identity.reference,journeyId:identity.journeyId,market:'CA',observedAt:at,verified:false,mode:'test',status:'unpaid',numbers:[]}
 const sources=createFunnelSources({accounts:{read:async()=>record},stripe:{read:async()=>record},provisioning:{read:async()=>record},emit:async e=>{events.push(e);return {accepted:true}}})
 assert.equal(await sources.browser({...identity,type:'visit',consent:false}),null)
 await assert.rejects(sources.browser({...identity,type:'payment_succeeded',consent:true}))
 assert.equal(await sources.account(identity),null);assert.equal(await sources.payment(identity),null);assert.equal(await sources.activation(identity),null);assert.equal(events.length,0)
 record={...record,verified:true,status:'paid'};await sources.account(identity);await sources.payment(identity)
 record={...record,status:'active',numbers:[{id:randomUUID(),active:true},{id:randomUUID(),active:true}]};assert.equal(await sources.activation(identity),null)
 record={...record,numbers:[{id:randomUUID(),active:true}],receptionistActive:true};await sources.activation(identity)
 assert.deepEqual(events.map(e=>e.type),['signup_created','payment_succeeded','activation_completed']);assert.ok(events.every(e=>e.mode==='synthetic'&&!('numbers'in e)&&!('verified'in e)))
 record={...record,market:'US'};assert.equal(await sources.activation(identity),null)
 record={...record,market:'CA',mode:'live'};assert.equal(await sources.activation(identity),null)
})
