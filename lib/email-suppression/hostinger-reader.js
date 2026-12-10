import {z} from 'zod'
import {contentHash} from './workflow.js'
const messageIdentity=z.string().regex(/^<[^<>\s\x00-\x1f\x7f]{1,250}>$/)
const locator=z.object({mailbox:z.string().email(),uid:z.string().regex(/^[1-9]\d{0,14}$/),folder:z.literal('INBOX'),expectedMessageId:messageIdentity.optional(),signal:z.unknown().optional()}).strict()
async function envelope(response){
 if(!response.ok||response.status>=300||!response.body){await response.body?.cancel().catch(()=>{});throw Error('Mailbox read unavailable')}
 const reader=response.body.getReader(),chunks=[];let size=0
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>65536)throw Error('Mailbox read too large');chunks.push(value)}}finally{await reader.cancel().catch(()=>{})}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}
const json=async response=>(await envelope(response)).data
function configuration({resourceId,mailbox,token}){
 if(!/^AC[a-zA-Z0-9]{8,80}$/.test(resourceId||'')||typeof token!=='string'||token.length<32||token.length>4096||/[\r\n]/.test(token)||!z.string().email().safeParse(mailbox).success)throw Error('Mailbox configuration unavailable')
 return `https://api.mail.hostinger.com/api/v1/mailboxes/${encodeURIComponent(resourceId)}/folders/INBOX/messages`
}
// API 1.5 documents substring-only header search. Never select the first hit or
// trust preview fields. This read-only POST searches mail; it does not send it.
// Hostinger does not document a distinct read-only token; deployment/grant is
// separate. A fixed-method transport is not provider-enforced least privilege.
export function createHostingerEventLookup({resourceId,mailbox,token,fetcher=fetch}){
 const base=configuration({resourceId,mailbox,token})
 return async (input,{signal:parentSignal}={})=>{
  const native=z.object({event:z.literal('message.received'),data:z.object({messageId:messageIdentity})}).parse(input)
  const expectedMessageId=native.data.messageId
  const signal=parentSignal?AbortSignal.any([parentSignal,AbortSignal.timeout(5000)]):AbortSignal.timeout(5000)
  signal.throwIfAborted()
  const options={headers:{authorization:'Bearer '+token,accept:'application/json'},redirect:'error',signal}
  const result=await envelope(await fetcher(base+'/search?page=1&perPage=2&sort=-uid',{...options,method:'POST',headers:{...options.headers,'content-type':'application/json'},body:JSON.stringify({header:'Message-ID:'+expectedMessageId})}))
  const p=result?.pagination,hits=result?.data
  if(!Array.isArray(hits)||hits.length!==1||p?.page!==1||p.perPage!==2||p.total!==1||p.totalPages!==1)throw Error('Unique complete mailbox search required')
  const candidate=hits[0],uid=candidate?.uid
  if(!Number.isSafeInteger(uid)||uid<=0||String(uid).length>15||candidate.path!=='INBOX'||candidate.messageId!==expectedMessageId)throw Error('Exact mailbox identity required')
  signal.throwIfAborted()
  const meta=await json(await fetcher(base+'/'+uid,{...options,method:'GET'}))
  if(meta?.uid!==uid||meta.path!=='INBOX'||meta.messageId!==expectedMessageId)throw Error('Canonical mailbox identity mismatch')
  return {mailbox,uid:String(uid),folder:'INBOX',expectedMessageId}
 }
}
// Metadata/text GET only. No SDK with send/delete capabilities.
export function createHostingerReader({resourceId,mailbox,token,workflow,fetcher=fetch}){
 const baseUrl=configuration({resourceId,mailbox,token})
 return async input=>{
  const m=locator.parse(input);if(m.mailbox!==mailbox)throw Error('Mailbox scope mismatch')
  const uid=Number(m.uid);if(!Number.isSafeInteger(uid))throw Error('Mailbox UID unavailable')
  const url=baseUrl+'/'+uid
  const signal=m.signal?AbortSignal.any([m.signal,AbortSignal.timeout(5000)]):AbortSignal.timeout(5000)
  const get=async suffix=>json(await fetcher(url+suffix,{method:'GET',headers:{authorization:'Bearer '+token,accept:'application/json'},redirect:'error',signal}))
  const meta=await get('')
  if(meta?.uid!==uid||meta.path!=='INBOX'||(m.expectedMessageId&&meta.messageId!==m.expectedMessageId))throw Error('Canonical mailbox identity mismatch')
  const from=typeof meta.from?.address==='string'?meta.from.address.trim().toLowerCase():''
  const state=await workflow.store.read(),known=state.outbound.some(x=>x.recipient===from)
  const base={mailbox,uid:m.uid,folder:'INBOX',...(m.expectedMessageId?{messageId:meta.messageId}:{}),from,inReplyTo:typeof meta.inReplyTo==='string'?meta.inReplyTo:null}
  // Do not fetch unrelated bodies. Potential DSNs are untrusted evidence even
  // when fetched canonically: spoofable sender/text must never prove a hard bounce.
  const report=/^(?:mailer-daemon|postmaster)@/i.test(from)
  if(!known&&!report)return {...base,text:''}
  const body=await get('/text')
  if(body?.truncated===true||typeof body?.text!=='string')throw Error('Complete mailbox text required')
  if(m.expectedMessageId){
   const after=await get('')
   if(after?.uid!==uid||after.path!=='INBOX'||after.messageId!==m.expectedMessageId||after.from?.address!==meta.from?.address||after.inReplyTo!==meta.inReplyTo)throw Error('Canonical mailbox identity mismatch')
  }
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
