import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,createPublicKey} from 'node:crypto'
import express from 'express'
import {sealGrowthBackup,openGrowthBackup,createGrowthBackupHandler,signGrowthBackupRequest} from '../lib/growth/backup.js'
const pair=generateKeyPairSync('rsa',{modulusLength:3072}),publicKey=pair.publicKey.export({type:'spki',format:'pem'}).toString(),secret='a'.repeat(64),at='2026-12-03T09:00:00.000Z'
const state={schema:1,workspace:'ebenova-frontdesk',packs:{one:{drafts:[{body:'Human review required'}]}},draftReviews:{attempts:1,reservedMicrousd:4000,runs:{one:{rawDraft:'UNSAFE_RAW',rawCheck:'PRIVATE_RAW',humanStatus:'draft'}}},audit:[]}
test('encrypts sanitized state without mutating originals, bound to source, scope and recipient',()=>{
 const original=structuredClone(state),bytes=sealGrowthBackup(state,{publicKey,scope:'staging',at});assert.ok(!bytes.includes(Buffer.from('UNSAFE_RAW')));assert.ok(!bytes.includes(Buffer.from('Human review required')))
 const recovered=openGrowthBackup(bytes,{privateKey:pair.privateKey,scope:'staging'});assert.equal(recovered.draftReviews.runs.one.rawDraft,undefined);assert.equal(recovered.draftReviews.runs.one.rawCheck,undefined);assert.equal(recovered.draftReviews.reservedMicrousd,4000);assert.deepEqual(state,original)
 const corrupt=Buffer.from(bytes);corrupt[corrupt.length-18]^=1;assert.throws(()=>openGrowthBackup(corrupt,{privateKey:pair.privateKey,scope:'staging'}));assert.throws(()=>openGrowthBackup(bytes,{privateKey:pair.privateKey,scope:'production'}));assert.throws(()=>sealGrowthBackup({...state,apiKey:'private'},{publicKey,scope:'staging',at}))
})
test('signed snapshot route denies invalid, stale and replayed requests before reading; never mutates or invokes AI',async t=>{
 let reads=0;const app=express();app.use(createGrowthBackupHandler({readSnapshot:async()=>{reads++;return state},secret,publicKey,scope:'staging',enabled:true,now:()=>Date.parse(at)}));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)));const url='http://127.0.0.1:'+server.address().port+'/internal/growth-backup',headers=signGrowthBackupRequest({secret,at,nonce:'b'.repeat(32)})
 assert.equal((await fetch(url)).status,401);assert.equal(reads,0);assert.equal((await fetch(url+'?plaintext=true',{headers})).status,400)
 assert.equal((await fetch(url,{headers:signGrowthBackupRequest({secret,at:'2026-12-02T09:00:00.000Z',nonce:'c'.repeat(32)})})).status,401)
 const r=await fetch(url,{headers});assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');const restored=openGrowthBackup(Buffer.from(await r.arrayBuffer()),{privateKey:pair.privateKey,scope:'staging'});assert.equal(restored.workspace,state.workspace);assert.equal(reads,1);assert.equal((await fetch(url,{headers})).status,409);assert.equal(reads,1)
})
test('disabled or incomplete configuration fails closed without reading state',async()=>{
 for(const config of [{enabled:false},{secret:''},{publicKey:'invalid'}]){let reads=0;const handler=createGrowthBackupHandler({enabled:true,secret,publicKey,scope:'staging',readSnapshot:async()=>{reads++;return state},...config});const req={path:'/internal/growth-backup',method:'GET',query:{},get:()=>''},res={status(n){this.code=n;return this},set(){return this},json(){return this},end(){return this}};await handler(req,res,()=>{});assert.equal(res.code,503);assert.equal(reads,0)}
})
test('private PEM is never accepted as the configured public recipient',()=>{const privatePem=pair.privateKey.export({type:'pkcs8',format:'pem'}).toString();assert.throws(()=>sealGrowthBackup(state,{publicKey:privatePem,scope:'staging',at}),/RECIPIENT/)})
test('future-dated signed request cannot be replayed while its signed window is still valid',async t=>{let clock=Date.parse(at),reads=0;const app=express();app.use(createGrowthBackupHandler({readSnapshot:async()=>{reads++;return state},secret,publicKey,scope:'staging',enabled:true,now:()=>clock}));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)));const url='http://127.0.0.1:'+server.address().port+'/internal/growth-backup',headers=signGrowthBackupRequest({secret,at:'2026-12-03T09:04:00Z',nonce:'e'.repeat(32)});assert.equal((await fetch(url,{headers})).status,200);clock=Date.parse('2026-12-03T09:05:01Z');assert.equal((await fetch(url,{headers})).status,409);assert.equal(reads,1)})
