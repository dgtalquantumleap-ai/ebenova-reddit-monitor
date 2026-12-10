// One-shot synthetic rehearsal, never imported by a production entrypoint.
import express from 'express'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {readFile,writeFile} from 'node:fs/promises'
import {resolve,join,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createMailboxRelayTransport} from '../lib/email-suppression/mailbox-relay.js'
import {createHostingerReader,createHostingerEventLookup} from '../lib/email-suppression/hostinger-reader.js'
import {createProviderIngress} from '../lib/email-suppression/ingress.js'
import {createSuppressionWorkflow,contentHash} from '../lib/email-suppression/workflow.js'
import {RELAY_SYNTHETIC_IDS as id} from '../workers/acquisition-mailbox-reader.synthetic.js'
const origin='https://ebenova-acquisition-mail-reader.utsutc.workers.dev',owner='owner@synthetic.test',actor={principal:owner}
export async function runRelayOptoutRehearsal({directory,secret,relayFetch=fetch,storeOptions={}}){
 let relayRequests=0
 const transport=createMailboxRelayTransport({origin,secret,fetcher:(url,options)=>{
  assert.equal(url,origin+'/read');assert.ok(++relayRequests<=32,'Synthetic relay request cap')
  return relayFetch(url,options)
 }})
 const options={directory,owner,sender:'info@synthetic.test',storeOptions:{...storeOptions,provision:true}}
 let workflow=await createSuppressionWorkflow(options)
 const expiresAt='2027-01-01T00:00:00Z'
 const request={recipient:id.recipient,approvalId:'relay-approval',subjectHash:contentHash('Synthetic subject'),bodyHash:contentHash('Synthetic body')}
 const commands=[{type:'basis',id:'relay-basis',recipient:id.recipient,kind:'express',evidenceRef:'synthetic-only-no-send',expiresAt},{type:'approval',id:request.approvalId,recipient:id.recipient,basisId:'relay-basis',subjectHash:request.subjectHash,bodyHash:request.bodyHash,expiresAt},{type:'outbound',id:'relay-outbound',recipient:id.recipient,provider:'hostinger',providerId:'synthetic-not-sent',messageId:id.outgoing,evidenceRef:'synthetic-only-no-send'}]
 for(const command of commands){
  const state=await workflow.state(actor),list=state[{basis:'bases',approval:'approvals',outbound:'outbound'}[command.type]],prior=list.find(x=>x.id===command.id)
  if(prior)assert.deepEqual(prior,command);else await workflow.command(actor,command)
 }
 const resumed=await workflow.state(actor)
 assert.equal(resumed.bases.length,1);assert.equal(resumed.approvals.length,1);assert.equal(resumed.outbound.length,1)
 const webhookSecret=randomBytes(32).toString('hex')
 const app=express()
 const config={resourceId:'AC5ed02b232e8efca3454a285c9e86',mailbox:'info@ebenova.net',token:'relay-client-no-provider-credential',fetcher:transport}
 let ingress
 const bind=()=>{ingress=createProviderIngress({workflow,mailbox:config.mailbox,mailboxSecret:webhookSecret,mailboxReader:createHostingerReader({...config,workflow}),mailboxLookup:createHostingerEventLookup(config)})}
 bind();app.use((req,res,next)=>ingress(req,res,next))
 const server=app.listen(0,'127.0.0.1');await new Promise((r,j)=>{server.once('listening',r);server.once('error',j)})
 const url=`http://127.0.0.1:${server.address().port}/providers/hostinger`
 const notify=(messageId=id.messageId,token=webhookSecret)=>fetch(url,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({event:'message.received',data:{messageId}}),signal:AbortSignal.timeout(10000)})
 const status=async promise=>{const response=await promise;await response.arrayBuffer();return response.status}
 try{
  const unauthorizedStatus=await status(notify(id.messageId,'wrong'));assert.equal(unauthorizedStatus,403);assert.equal(relayRequests,0)
  const unmatchedStatus=await status(notify('<unmatched@synthetic.test>'));assert.equal(unmatchedStatus,503)
  assert.equal((await workflow.state(actor)).receipts.length,resumed.receipts.length)
  assert.equal(await status(notify()),202)
  assert.deepEqual(await Promise.all([status(notify()),status(notify())]),[202,202])
  const before=await workflow.state(actor)
  assert.equal(before.receipts.length,1);assert.equal(before.rules.length,1);assert.equal(before.rules[0].reason,'opt_out')
  workflow=await createSuppressionWorkflow({...options,storeOptions:{...storeOptions,provision:false}});bind()
  assert.equal(await status(notify()),202)
  const after=await workflow.state(actor),check=await workflow.check(actor,request)
  assert.deepEqual(after,before);assert.equal(check.eligible,false);assert.equal(check.canSend,false);assert.ok(check.reasons.includes('suppressed'))
  assert.equal(after.recurringOutreach,'paused')
  return {synthetic:true,receipts:after.receipts.length,optOuts:after.rules.length,restartPreserved:true,unauthorizedStatus,unmatchedStatus,relayRequests,canSend:false,emailsSent:0,recurringOutreach:'paused',directorySynced:workflow.store.durability().directorySynced,ledgerHeadHash:(await workflow.store.export()).head.hash}
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const env=process.env
  assert.equal(env.GROWTH_RELAY_OPT_OUT_REHEARSAL,'true')
  assert.equal(env.GROWTH_STAGE_MODE,'staging')
  assert.equal(env.RAILWAY_PROJECT_ID,'e66d82fa-8946-4b97-9b4d-cedfbb15a0d3')
  assert.equal(env.RAILWAY_ENVIRONMENT_ID,'5b93b0c9-1fc2-4d7a-8118-9b1e9b9b65f6')
  assert.equal(env.RAILWAY_SERVICE_ID,'86cdcba0-86c6-45d1-9f8d-82c34d97350c')
  assert.equal(env.RAILWAY_VOLUME_MOUNT_PATH,'/data')
  const statePath=resolve(env.GROWTH_DATA_PATH||'/data/growth/state.json');assert.ok(statePath.startsWith('/data/'))
  const before=await readFile(statePath),directory='/data/relay-optout-synthetic-20261209/ledger'
  let completed
  try{completed=JSON.parse(await readFile(join(dirname(directory),'receipt.json'),'utf8'))}catch(error){if(error.code!=='ENOENT')throw error}
  let proof
  if(completed){
   const reopened=await createSuppressionWorkflow({directory,owner,sender:'info@synthetic.test'}),state=await reopened.state(actor)
   assert.equal(completed.synthetic,true);assert.equal(completed.growthStateUnchanged,true)
   assert.equal((await reopened.store.export()).head.hash,completed.ledgerHeadHash)
   assert.equal(state.receipts.length,1);assert.equal(state.rules.length,1);assert.equal(state.rules[0].reason,'opt_out');assert.equal(state.rules[0].recipient,id.recipient)
   proof={...completed,reopenedWithoutNetwork:true}
  }else proof=await runRelayOptoutRehearsal({directory,secret:env.GROWTH_MAILBOX_RELAY_SECRET})
  assert.deepEqual(await readFile(statePath),before);assert.equal(proof.directorySynced,true)
  proof.growthStateUnchanged=true
  await writeFile(join(dirname(directory),'receipt.json'),JSON.stringify(proof),{mode:0o600})
  console.log('[relay-optout-staging] '+JSON.stringify(proof))
 }catch{console.error('[relay-optout-staging] Failed; no send or live mailbox fallback permitted');process.exitCode=1}
}
