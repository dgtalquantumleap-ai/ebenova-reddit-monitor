import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash,generateKeyPairSync} from 'node:crypto'
import {sealGrowthBackup,openGrowthBackup} from '../lib/growth/backup.js'
import {createGrowthStore} from '../lib/growth/store.js'
import {createFrontDeskResults} from '../lib/growth/frontdesk-results.js'
const workspaceId='86fefa18-cb54-4ca7-85ed-2215267afcc1',at='2026-12-04T06:00:00.000Z',actor={workspace:'ebenova-frontdesk',principal:'internal-operator'}
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const signup={schema:2,eventId:'fd-'+hash([workspaceId,'signup_observed','live']),workspaceId,environment:'live',type:'signup_observed',basis:'existing_workspace',registeredAt:null,observedAt:at}
const paid=id=>({schema:1,eventId:'fd-'+hash([workspaceId,id,'checkout_paid','live']),workspaceId,environment:'live',type:'checkout_paid',checkoutId:id,observedAt:at})
test('signup through first payment is order-independent, deduplicated, private and restart safe',async()=>{
 for(const reversed of [false,true]){const path=join(await mkdtemp(join(tmpdir(),'signup-pay-')),'state.json'),store=await createGrowthStore(path),results=await createFrontDeskResults({store,workspaceId,environment:'live',now:()=>at});
 const events=[signup,paid('cs_live_firstpay123')];if(reversed)events.reverse();for(const e of events){await results.accept(e);assert.equal((await results.accept(e)).duplicate,true)}await results.accept(paid('cs_live_secondpay123'));
 const state=await results.list(actor);assert.equal(state.funnel.signupsObserved,1);assert.equal(state.funnel.firstPaymentsVerified,1);assert.equal(state.funnel.status,'first_payment_verified');assert.equal(state.funnel.originalSignupAt,null);assert.equal(state.humanApprovalRequired,true);assert.equal(state.publishingEnabled,false);assert.ok(!JSON.stringify(state).includes(workspaceId));assert.ok(!JSON.stringify(state).includes('cs_live_'));
 const restored=await createFrontDeskResults({store:await createGrowthStore(path),workspaceId,environment:'live',now:()=>at});assert.deepEqual(await restored.list(actor),state);
 const pair=generateKeyPairSync('rsa',{modulusLength:3072}),encrypted=sealGrowthBackup(await store.read(),{publicKey:pair.publicKey.export({type:'spki',format:'pem'}).toString(),scope:'staging'}),recoveryPath=join(await mkdtemp(join(tmpdir(),'funnel-recovery-')),'state.json');await writeFile(recoveryPath,JSON.stringify(openGrowthBackup(encrypted,{privateKey:pair.privateKey,scope:'staging'})));const recovered=await createFrontDeskResults({store:await createGrowthStore(recoveryPath),workspaceId,environment:'live',now:()=>at});assert.deepEqual(await recovered.list(actor),state);assert.equal((await recovered.accept(signup)).duplicate,true);
 await assert.rejects(results.accept({...signup,workspaceId:'11111111-1111-4111-8111-111111111111'}));await assert.rejects(results.accept({...signup,observedAt:'2026-12-04T05:59:59.000Z'}),/conflict/);
 const raw=JSON.parse(await readFile(path,'utf8'));raw.frontDeskResults.events[signup.eventId].event.basis='invented';await writeFile(path,JSON.stringify(raw));await assert.rejects(createGrowthStore(path),/Front Desk/);
 }
})
test('existing workspace is not a new signup or payment and unknown timestamps stay unknown',async()=>{
 const store=await createGrowthStore(join(await mkdtemp(join(tmpdir(),'signup-only-')),'state.json')),results=await createFrontDeskResults({store,workspaceId,environment:'live',now:()=>at});await results.accept(signup);const s=await results.list(actor);assert.equal(s.funnel.status,'awaiting_first_payment');assert.equal(s.live.payments,0);assert.equal(s.funnel.firstPaymentsVerified,0);assert.equal(s.funnel.originalSignupAt,null);assert.equal(s.revenue,null)
})
