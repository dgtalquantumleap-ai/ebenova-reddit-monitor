import test from 'node:test'
import assert from 'node:assert/strict'
import {createGrowthApp} from '../lib/growth/server.js'
import {mountSuppressionStaging} from '../lib/email-suppression/staging.js'
import {fixture} from './helpers/suppression-fixture.js'
test('connected suppression validation errors keep both closed flags',async t=>{
 const {w}=await fixture(t),origin='http://localhost:3034',password='synthetic-connected-errors-000000000000',app=createGrowthApp({password,origin,secureCookies:false,acquisitionSuppression:mountSuppressionStaging(w)}),server=app.listen(0,'127.0.0.1')
 await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)))
 const base='http://127.0.0.1:'+server.address().port,login=await fetch(base+'/api/growth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({password})}),cookie=login.headers.get('set-cookie').split(';')[0],{csrf}=await login.json()
 const response=await fetch(base+'/api/growth/acquisition-suppression/command',{method:'POST',headers:{origin,cookie,'x-csrf-token':csrf,'content-type':'application/json'},body:JSON.stringify({type:'basis',recipient:'buyer@synthetic.test'})}),body=await response.json()
 assert.equal(response.status,400);assert.equal(body.sendingEnabled,false);assert.equal(body.canSend,false);assert.ok(body.error)
})
