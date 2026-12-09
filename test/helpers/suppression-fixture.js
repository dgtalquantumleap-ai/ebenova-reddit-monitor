import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createSuppressionWorkflow,contentHash} from '../../lib/email-suppression/workflow.js'
const owner='owner@synthetic.test',actor={principal:owner},now=Date.parse('2026-12-09T12:00:00Z')
export async function fixture(t,storeOptions={syncDirectory:async()=>true}){const path=await mkdtemp(join(tmpdir(),'suppression-'));t.after(()=>rm(path,{recursive:true,force:true}));const w=await createSuppressionWorkflow({directory:join(path,'state'),owner,sender:'info@synthetic.test',now:()=>now,backupReadiness:async()=>true,storeOptions:{provision:true,...storeOptions}});return {w,path,actor,owner}}
export async function prepare(w){await w.command(actor,{type:'basis',id:'basis-1',recipient:'buyer@synthetic.test',kind:'express',evidenceRef:'owner-record-1',expiresAt:'2027-01-01T00:00:00Z'});await w.command(actor,{type:'approval',id:'approval-1',recipient:'buyer@synthetic.test',basisId:'basis-1',subjectHash:contentHash('Demo'),bodyHash:contentHash('Hello'),expiresAt:'2026-12-10T00:00:00Z'});await w.command(actor,{type:'outbound',id:'outbound-1',recipient:'buyer@synthetic.test',provider:'resend',providerId:'email-1',messageId:'<outgoing-1@synthetic.test>',evidenceRef:'historical-send-record-1'})}
