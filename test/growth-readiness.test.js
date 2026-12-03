import {test} from 'node:test'
import assert from 'node:assert/strict'
import {growthReadiness} from '../lib/growth/readiness.js'
import {socialPackage} from '../lib/growth/social-package.js'
const now='2026-12-03T18:00:00.000Z'
const evidence=(observedAt=now,extra={})=>({sourceKind:'licensed_context',observedAt,rightsConfirmed:true,...extra})
const state={evidence:[evidence()],packs:{one:{drafts:[{channel:'facebook',status:'draft'}]}},scheduling:{jobs:{}}}
test('drafts and source context do not establish live publishing readiness',()=>{
 const r=growthReadiness(state,{},now)
 assert.equal(r.sources.current,1);assert.equal(r.content.facebookDrafts,1)
 assert.equal(r.content.reviewedFacebookDrafts,0);assert.equal(r.nextStep.target,'packs')
 assert.equal(r.publishing.enabled,false);assert.equal(r.publishing.status,'blocked')
})
test('stale, future, unlicensed and expired sources cannot satisfy source readiness',()=>{
 for(const item of [evidence('2025-01-01T00:00:00.000Z'),evidence('2027-01-01T00:00:00.000Z'),evidence(now,{rightsConfirmed:false}),evidence(now,{validUntil:now}),evidence(now,{sourceKind:'synthetic'})]){
  const r=growthReadiness({...state,evidence:[item]}, {},now)
  assert.equal(r.sources.current,0);assert.equal(r.nextStep.target,'discovery')
 }
})
test('reviewed content and simulated successes never enable live publication',()=>{
 const r=growthReadiness({...state,packs:{one:{drafts:[{channel:'facebook',status:'reviewed'}]}},scheduling:{jobs:{one:{status:'published_simulated'}}}},{configured:true,identityVerified:true,publishingEnabled:true},now)
 assert.equal(r.content.reviewedFacebookDrafts,1);assert.equal(r.rehearsal.simulations,1)
 assert.equal(r.publishing.enabled,false);assert.equal(r.publishing.status,'blocked')
 assert.match(r.publishing.detail,/identity.*publishing permission/i)
 assert.equal(r.nextStep.target,'schedule-section')
})
test('a reviewed draft with no rehearsal points to the simulation and does not invent approval',()=>{
 const r=growthReadiness({...state,packs:{one:{drafts:[{channel:'facebook',status:'reviewed'}]}}},{},now)
 assert.equal(r.nextStep.target,'schedule-section');assert.match(r.nextStep.label,/rehearse/i)
})
test('empty state is safe and the campaign URL has distinct tracking tags before its anchor',()=>{
 const r=growthReadiness({}, {},now),u=new URL(r.pilot.demoLink)
 assert.equal(r.content.facebookDrafts,0);assert.equal(r.rehearsal.simulations,0)
 assert.equal(u.hostname,'ebenova.net');assert.equal(u.hash,'#demo')
 assert.equal(u.searchParams.get('utm_source'),'facebook');assert.equal(r.pilot.results,'not_recorded')
})
test('projection does not mutate source state or expose provider secrets',()=>{
 const s=structuredClone(state),before=structuredClone(s)
 const r=growthReadiness(s,{token:'must-not-leak',configured:true},now)
 assert.deepEqual(s,before);assert.ok(!JSON.stringify(r).includes('must-not-leak'))
})
test('only an approved readback for the current reviewed draft advances rehearsal',()=>{
 const pack={id:'pack-one',drafts:[{channel:'facebook',body:'A current draft for owners.',status:'reviewed'}]}
 const sourceHash=socialPackage(pack,0).sourceHash
 const job={packId:pack.id,index:0,sourceHash,status:'published_simulated',approval:{principal:'internal-operator'},verifiedAt:now}
 const check=value=>growthReadiness({...state,packs:{[pack.id]:pack},scheduling:{jobs:{job:value}}},{},now)
 assert.equal(check(job).rehearsal.currentVerified,1)
 assert.equal(check(job).nextStep.target,'campaign-brief')
 for(const change of [{packId:'another-pack'},{sourceHash:'old-content'},{status:'cancelled'},{status:'failed'},{approval:null},{verifiedAt:undefined},{verifiedAt:'2027-01-01T00:00:00.000Z'}]){
  const r=check({...job,...change});assert.equal(r.rehearsal.currentVerified,0);assert.equal(r.nextStep.target,'schedule-section')
 }
})
