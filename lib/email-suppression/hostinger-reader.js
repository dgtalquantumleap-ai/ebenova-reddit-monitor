import {z} from 'zod'
import {contentHash} from './workflow.js'
const locator=z.object({mailbox:z.string().email(),uid:z.string().regex(/^[1-9]\d{0,14}$/),folder:z.literal('INBOX'),signal:z.unknown().optional()}).strict()
async function json(response){
 if(!response.ok||response.status>=300||!response.body)throw Error('Mailbox read unavailable')
 const reader=response.body.getReader(),chunks=[];let size=0
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>65536)throw Error('Mailbox read too large');chunks.push(value)}}finally{await reader.cancel().catch(()=>{})}
 return JSON.parse(Buffer.concat(chunks).toString('utf8')).data
}
// API v1.4 metadata/text endpoints only. No SDK with send/delete capabilities.
// Runtime credentials must independently be read-only scoped; code is not a grant.
export function createHostingerReader({resourceId,mailbox,token,workflow,fetcher=fetch}){
 if(!/^AC[a-zA-Z0-9]{8,80}$/.test(resourceId||'')||typeof token!=='string'||token.length<32||token.length>4096||/[\r\n]/.test(token)||typeof mailbox!=='string')throw Error('Mailbox configuration unavailable')
 return async input=>{
  const m=locator.parse(input);if(m.mailbox!==mailbox)throw Error('Mailbox scope mismatch')
  const uid=Number(m.uid);if(!Number.isSafeInteger(uid))throw Error('Mailbox UID unavailable')
  const url=`https://api.mail.hostinger.com/api/v1/mailboxes/${encodeURIComponent(resourceId)}/folders/INBOX/messages/${uid}`
  const signal=m.signal?AbortSignal.any([m.signal,AbortSignal.timeout(5000)]):AbortSignal.timeout(5000)
  const get=async suffix=>json(await fetcher(url+suffix,{method:'GET',headers:{authorization:'Bearer '+token,accept:'application/json'},redirect:'error',signal}))
  const meta=await get('')
  if(meta?.uid!==uid||meta.path!=='INBOX')throw Error('Canonical mailbox identity mismatch')
  const from=typeof meta.from?.address==='string'?meta.from.address.trim().toLowerCase():''
  const state=await workflow.store.read(),known=state.outbound.some(x=>x.recipient===from)
  const base={mailbox,uid:m.uid,folder:'INBOX',from,inReplyTo:typeof meta.inReplyTo==='string'?meta.inReplyTo:null}
  // Do not fetch unrelated bodies. Potential DSNs are untrusted evidence even
  // when fetched canonically: spoofable sender/text must never prove a hard bounce.
  const report=/^(?:mailer-daemon|postmaster)@/i.test(from)
  if(!known&&!report)return {...base,text:''}
  const body=await get('/text')
  if(body?.truncated===true||typeof body?.text!=='string')throw Error('Complete mailbox text required')
  if(report){
   const originalMessageId=/^Original-Message-ID:\s*(<[^\r\n<>]{1,156}>)\s*$/im.exec(body.text)?.[1]||''
   const finalRecipient=/^Final-Recipient:\s*rfc822;\s*([^\s;<>]+)\s*$/im.exec(body.text)?.[1]?.toLowerCase()||''
   const status=/^Status:\s*([245]\.\d\.\d)\s*$/im.exec(body.text)?.[1]||''
   return {...base,text:'',contentDigest:contentHash(body.text),trustedDSN:false,dsn:{originalMessageId,finalRecipient,status,trusted:false}}
  }
  const optout=/^\s*(?:please\s+)?(?:stop(?: emailing me)?|unsubscribe|remove me(?: from (?:your|the) list)?)[.!\s]*$/i.test(body.text)
  return {...base,text:optout?'stop':'',contentDigest:contentHash(body.text)}
 }
}
