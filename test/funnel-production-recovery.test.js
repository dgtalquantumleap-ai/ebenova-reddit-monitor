import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID,generateKeyPairSync} from 'node:crypto'
import {sealGrowthBackup} from '../lib/growth/backup.js'
import {provisionFunnelStorage,openFunnelStorage} from '../lib/growth/funnel-production-store.js'
const at=Date.parse('2026-12-17T10:00:00Z'),DAY=86400000
const event=()=>({schema:1,environment:'production',eventId:randomUUID(),journeyId:randomUUID(),market:'CA',businessCountry:'US',type:'signup_created',occurredAt:new Date(at).toISOString(),reference:'f'.repeat(64)})
test('bounded telemetry archives support retained tombstone capacity without changing the legacy archive limit',()=>{
 const keys=generateKeyPairSync('rsa',{modulusLength:3072,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}}),state={schema:1,workspace:'ebenova-frontdesk',packs:{},funnelProduction:{dedup:Array.from({length:18000},()=>({id:randomUUID(),digest:randomUUID()+randomUUID(),source:'website',at}))}};
 assert.throws(()=>sealGrowthBackup(state,{publicKey:keys.publicKey,scope:'staging'}));const archive=sealGrowthBackup(state,{publicKey:keys.publicKey,scope:'staging',maxBytes:8*1024*1024});assert.ok(archive.length>1024*1024);assert.ok(archive.length<8*1024*1024);
});
test('encrypted recovery preserves reservations, expires raw data and fences all sending after a stale restore',async t=>{
 const mod=await import('../lib/growth/funnel-production-recovery.js').catch(()=>null);assert.ok(mod?.restoreProductionFunnel,'Recovery adapter required')
 const directory=await mkdtemp(join(tmpdir(),'funnel-recovery-'));await provisionFunnelStorage(directory);const store=await openFunnelStorage(directory);t.after(()=>store.close());const e=event(),job=store.accept('canada',e,at).job;store.reserve(job,at);const snapshot=store.snapshot();store.finish(job,randomUUID());
 const keys=generateKeyPairSync('rsa',{modulusLength:3072,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});const state={schema:1,workspace:'ebenova-frontdesk',packs:{},funnelProduction:snapshot};const bytes=sealGrowthBackup(state,{publicKey:keys.publicKey,scope:'staging',at:new Date(at).toISOString()});assert.ok(!bytes.includes(Buffer.from(e.eventId)));
 const target=join(directory,'separate-restore');await mod.restoreProductionFunnel({envelope:bytes,privateKey:keys.privateKey,scope:'staging',directory:target,now:()=>at+DAY});const restored=await openFunnelStorage(target);t.after(()=>restored.close());assert.equal(restored.summary().recoveryHold,true);assert.equal(restored.summary().email.attempts,1);assert.equal(restored.summary().email.uncertain,1);assert.equal(restored.reserve(restored.accept('canada',e,at+DAY).job,at+DAY),null);
 await assert.rejects(mod.restoreProductionFunnel({envelope:bytes,privateKey:keys.privateKey,scope:'staging',directory:target,now:()=>at+DAY}));await assert.rejects(mod.restoreProductionFunnel({envelope:bytes,privateKey:keys.privateKey,scope:'staging',directory:join(directory,'expired'),now:()=>at+8*DAY}));const corrupt=Buffer.from(bytes);corrupt[corrupt.length-20]^=1;await assert.rejects(mod.restoreProductionFunnel({envelope:corrupt,privateKey:keys.privateKey,scope:'staging',directory:join(directory,'corrupt'),now:()=>at+DAY}));
});
