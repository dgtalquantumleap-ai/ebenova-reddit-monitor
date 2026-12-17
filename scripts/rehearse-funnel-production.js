// Local synthetic rehearsal only. No provider credentials or outbound sends.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {resolve,join} from 'node:path'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import express from 'express'
import {createProductionFunnel,provisionFunnelStorage,signProductionFunnel} from '../lib/growth/funnel-production.js'
const require=createRequire(join(resolve(process.argv[2]||''),'package.json'))
const {PGlite}=require('@electric-sql/pglite'),{createFunnelSource,schema}=require('./pilot/funnelProductionSource.cjs'),{createPilot,schema:accountSchema}=require('./pilot/core.cjs')
const pg=new PGlite(),directory=await mkdtemp(join(tmpdir(),'ebenova-funnel-rehearsal-')),actor={workspace:'ebenova-frontdesk',principal:'internal-operator'},emails=[],keys={website:'a'.repeat(64),canada:'b'.repeat(64),us:'c'.repeat(64)}
const env={GROWTH_FUNNEL_PRODUCTION_INGEST_ENABLED:'true',GROWTH_FUNNEL_PRODUCTION_EMAIL_ENABLED:'true',GROWTH_FUNNEL_PRODUCTION_EMAIL_KEY:'re_synthetic_transport_only',GROWTH_FUNNEL_PRODUCTION_UNSUBSCRIBE_TOKEN:'d'.repeat(64),...Object.fromEntries(Object.entries(keys).map(([k,v])=>['GROWTH_FUNNEL_PRODUCTION_'+k.toUpperCase()+'_SECRET',v]))}
const mail=async(url,o)=>{assert.equal(url,'https://api.resend.com/emails');emails.push(o.headers['idempotency-key']);return Response.json({id:randomUUID()})}
await pg.exec(accountSchema+schema);await provisionFunnelStorage(directory);let receiver=await createProductionFunnel({env,directory,request:mail}),server;
const db={query:(s,p)=>p?pg.query(s,p):pg.exec(s).then(r=>r.at(-1)),transaction:fn=>pg.transaction(tx=>fn({query:(...a)=>tx.query(...a)}))}
try{
 const app=express();app.use((req,res,next)=>receiver.router(req,res,next));server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const local='http://127.0.0.1:'+server.address().port+'/integrations/funnel/v1';let lose=true;const bodies=[];
 const request=async(url,o)=>{assert.equal(url,'https://ebenova.org/integrations/funnel/v1');bodies.push({source:o.headers['x-funnel-source'],body:o.body});const r=await fetch(local,o);if(lose){lose=false;await r.arrayBuffer();throw Error('Synthetic lost acknowledgement')}return r}
 const make=source=>createFunnelSource({db,source,secret:keys[source],handoffSecret:'d'.repeat(64),request});
 for(const country of ['canada','us']){const source=make(country),pilot=createPilot({db,flags:{enrollment:true},recordSignupTelemetry:source.recordSignup}),input={name:'Synthetic '+country,email:randomUUID()+'@example.test',password:'synthetic-test-only-password'};await pilot.signup(input);await assert.rejects(pilot.signup(input));await source.deliver();if(country==='canada'){await db.query("UPDATE pilot_funnel_production_outbox SET retry_at=NOW() WHERE source='canada'");await make(country).deliver()}}
 assert.equal(emails.length,2);await receiver.close();receiver=await createProductionFunnel({env,directory,request:mail});
 const replay=bodies[0],timestamp=String(Math.floor(Date.now()/1000)),signature=signProductionFunnel({...replay,timestamp,secret:keys[replay.source]});await Promise.all(Array.from({length:3},async()=>{const r=await fetch(local,{method:'POST',headers:{'content-type':'application/json','x-funnel-source':replay.source,'x-funnel-time':timestamp,'x-funnel-signature':signature},body:replay.body});assert.equal(r.status,200)}));
 const state=await receiver.readOwnerState(actor);assert.equal(state.accounts.unknown,2);assert.equal(state.email.attempts,2);assert.equal(emails.length,2);assert.equal(new Set(emails).size,2);assert.equal(state.humanApprovalRequired,true);assert.equal(state.publishingEnabled,false);assert.equal(state.outreachPaused,true);
 console.log(JSON.stringify({syntheticAccounts:2,alertJobs:2,reservedAttempts:2,simulatedProviderReceipts:2,duplicateSignupsRejected:2,concurrentReplays:3,receiverRestart:true,producerRestart:true,realEmailsSent:0}));
}finally{await receiver.close();if(server)await new Promise(r=>server.close(r));await pg.close()}
