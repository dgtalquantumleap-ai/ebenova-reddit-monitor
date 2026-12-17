import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {generateKeyPairSync,randomUUID,createPrivateKey} from 'node:crypto'
import express from 'express'
import * as ledger from '../lib/growth/funnel-production-store.js'
import {createProductionGrowthGateway} from '../lib/growth/production.js'
import {signGrowthBackupRequest,openGrowthBackup} from '../lib/growth/backup.js'

test('paused retention removes old raw events without reconciling reserved delivery or resetting budgets',async()=>{
 const root=await mkdtemp(join(tmpdir(),'paused-funnel-')),dir=join(root,'ledger'),at=Date.now(),old=at-8*ledger.DAY
 try{
  await ledger.provisionFunnelStorage(dir);const writer=await ledger.openFunnelStorage(dir)
  const e={schema:1,environment:'production',eventId:randomUUID(),journeyId:randomUUID(),market:'unknown',businessCountry:null,type:'signup_created',occurredAt:new Date(old).toISOString(),reference:'a'.repeat(64)}
  const job=writer.accept('canada',e,old).job;writer.reserve(job,old);writer.pause();writer.close()
  assert.equal(typeof ledger.maintainFunnelStorage,'function','Paused maintenance must not depend on enabling ingestion')
  await ledger.maintainFunnelStorage(dir,at)
  const s=await ledger.readFunnelBackup(dir,at)
  assert.equal(s.jobs[0].status,'reserved');assert.equal(s.reservations.length,1);assert.equal(s.dedup.length,1);assert.equal(s.meta.paused,1)
  const {DatabaseSync}=await import('node:sqlite'),db=new DatabaseSync(join(dir,'ledger.sqlite'),{readOnly:true})
  try{assert.equal(db.prepare('SELECT count(*) n FROM events').get().n,0)}finally{db.close()}
  const before=await readFile(join(dir,'ledger.sqlite'));await assert.rejects(ledger.maintainFunnelStorage(dir,old));assert.deepEqual(await readFile(join(dir,'ledger.sqlite')),before)
  await assert.rejects(ledger.maintainFunnelStorage(join(root,'missing'),at));await assert.rejects(stat(join(root,'missing')))
  const busy=await ledger.openFunnelStorage(dir);try{await assert.rejects(ledger.maintainFunnelStorage(dir,at+1))}finally{busy.close()}
 }finally{await rm(root,{recursive:true,force:true})}
})

test('closed all-scope gateway backs up the public ledger and never substitutes the internal trial ledger',async t=>{
 const root=await mkdtemp(join(tmpdir(),'public-backup-'));t.after(()=>rm(root,{recursive:true,force:true}))
 const dir=join(root,'funnel-production');await ledger.provisionFunnelStorage(dir);await ledger.provisionFunnelStorage(join(root,'funnel-production-internal'))
 const expected=(await readFile(join(dir,'identity'),'utf8')).trim(),pair=generateKeyPairSync('rsa',{modulusLength:3072}),publicKey=pair.publicKey.export({type:'spki',format:'pem'}).toString(),secret='b'.repeat(64)
 const gateway=await createProductionGrowthGateway({env:{GROWTH_DESK_ENABLED:'true',GROWTH_DESK_OWNER:'owner@example.test',APP_URL:'https://ebenova.org',RAILWAY_VOLUME_MOUNT_PATH:'/data',GROWTH_FUNNEL_PRODUCTION_SCOPE:'all',GROWTH_FUNNEL_PRODUCTION_INGEST_ENABLED:'false',GROWTH_FUNNEL_PRODUCTION_EMAIL_ENABLED:'false',GROWTH_FUNNEL_PRODUCTION_BACKUP_ENABLED:'true',GROWTH_BACKUP_ENABLED:'true',GROWTH_BACKUP_SECRET:secret,GROWTH_BACKUP_PUBLIC_KEY:publicKey},authenticate:async()=>({ok:false}),dataPath:join(root,'state.json')})
 assert.equal(gateway.available,true);t.after(()=>gateway.close());const app=express();app.use(gateway.handle);const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close())
 const url='http://127.0.0.1:'+server.address().port,headers=signGrowthBackupRequest({secret,at:new Date().toISOString(),nonce:'c'.repeat(32)})
 const r=await fetch(url+'/internal/growth-backup',{headers});assert.equal(r.status,200,'Public backup must work with capture and email off')
 const state=openGrowthBackup(Buffer.from(await r.arrayBuffer()),{privateKey:createPrivateKey(pair.privateKey.export({type:'pkcs8',format:'pem'})),scope:'production',maxBytes:8*1024*1024})
 assert.equal(state.funnelProduction.identity,expected);assert.deepEqual(state.funnelProduction.events,[])
 assert.equal((await fetch(url+'/integrations/funnel/v1',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status,404)
})

test('closed gateway runs retention at startup while leaving intake unavailable',async t=>{
 const root=await mkdtemp(join(tmpdir(),'closed-expiry-'));t.after(()=>rm(root,{recursive:true,force:true}));const dir=join(root,'funnel-production');await ledger.provisionFunnelStorage(dir)
 const w=await ledger.openFunnelStorage(dir),at=Date.now()-8*ledger.DAY;w.accept('website',{schema:1,environment:'production',eventId:randomUUID(),journeyId:randomUUID(),market:'CA',businessCountry:null,type:'visit',occurredAt:new Date(at).toISOString(),reference:'d'.repeat(64)},at);w.close()
 const gateway=await createProductionGrowthGateway({env:{GROWTH_DESK_ENABLED:'true',GROWTH_DESK_OWNER:'owner@example.test',APP_URL:'https://ebenova.org',RAILWAY_VOLUME_MOUNT_PATH:'/data',GROWTH_FUNNEL_PRODUCTION_SCOPE:'all',GROWTH_FUNNEL_PRODUCTION_MAINTENANCE_ENABLED:'true'},authenticate:async()=>({ok:false}),dataPath:join(root,'state.json')});t.after(()=>gateway.close())
 const {DatabaseSync}=await import('node:sqlite'),db=new DatabaseSync(join(dir,'ledger.sqlite'),{readOnly:true});try{assert.equal(db.prepare('SELECT count(*) n FROM events').get().n,0,'Stopped intake must not stop retention')}finally{db.close()}
 const app=express();app.use(gateway.handle);const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());const base='http://127.0.0.1:'+server.address().port
 assert.equal((await fetch(base+'/health/signup-funnel-maintenance')).status,200)
 assert.equal((await fetch(base+'/health/signup-funnel-maintenance?detail=1')).status,503)
 assert.equal((await fetch(base+'/health/signup-funnel-maintenance',{method:'POST'})).status,503)
 const originalNow=Date.now;try{Date.now=()=>originalNow()+27*ledger.DAY/24;assert.equal((await fetch(base+'/health/signup-funnel-maintenance')).status,503)}finally{Date.now=originalNow}
 assert.equal((await fetch(base+'/integrations/funnel/v1',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status,404)
})
