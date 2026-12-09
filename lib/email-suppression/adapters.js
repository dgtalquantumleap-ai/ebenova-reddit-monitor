import {timingSafeEqual,createHash} from 'node:crypto'
import {z} from 'zod'
import {contentHash} from './workflow.js'
const email=s=>typeof s==='string'?s.trim().toLowerCase():''
const senderAddress=value=>{const text=email(value),match=/^[^<>,\r\n]{1,120}<([^<>,\s]+)>$/.exec(text);return match?match[1]:text}
const digest=s=>createHash('sha256').update(s).digest()
export function createResendAdapter({workflow,verify}){
 if(typeof verify!=='function')throw Error('Raw webhook verifier required')
 return {async receive(raw,headers){
  if(!Buffer.isBuffer(raw)||raw.length>65536)throw Error('Bounded raw webhook body required')
  if(!headers||typeof headers.id!=='string'||headers.id.length>160)throw Error('Webhook identity required')
  const event=await verify(raw,headers),s=await workflow.store.read(),d=event?.data
  if(event?.type==='suppression.removed')return {ignored:true,sendingEnabled:false}
  if(event?.type==='suppression.added'){
   const known=s.outbound.find(x=>x.provider==='resend'&&x.recipient===email(d?.email))
   if(!known)return {ignored:true,sendingEnabled:false}
   const outgoing=d.source_id?s.outbound.find(x=>x.provider==='resend'&&x.providerId===d.source_id&&x.recipient===email(d.email)):null
   return workflow.ingest({source:'resend',id:headers.id,payloadHash:contentHash(raw),outboundId:outgoing?.id||null,kind:'provider_suppressed'})
  }
  // Signature proves the endpoint, not the sender or the business.
  if(!d||senderAddress(d.from)!==s.sender)return {ignored:true,sendingEnabled:false}
  const kinds={'email.sent':'accepted','email.delivered':'delivered','email.bounced':'permanent','email.complained':'complaint','email.delivery_delayed':'temporary','email.failed':'ambiguous','email.suppressed':'provider_suppressed'}
  let kind=kinds[event.type];if(!kind)return {ignored:true,sendingEnabled:false}
  if(event.type==='email.bounced')kind=d.bounce?.type==='Permanent'?'permanent':d.bounce?.type==='Temporary'?'temporary':'ambiguous'
  const recipients=Array.isArray(d.to)?d.to.map(email):[]
  const outgoing=s.outbound.find(x=>x.provider==='resend'&&x.providerId===d.email_id&&recipients.length===1&&x.recipient===recipients[0])
  return workflow.ingest({source:'resend',id:headers.id,payloadHash:contentHash(raw),outboundId:outgoing?.id||null,kind})
 }}
}
export function createMailboxAdapter({workflow,mailbox,secret,reader,resolveLocator,timeoutMs=5000}){
 if(typeof reader!=='function'||(resolveLocator!==undefined&&typeof resolveLocator!=='function')||typeof secret!=='string'||secret.length<32||!mailbox)throw Error('Trusted mailbox reader and private authentication required')
 return {async receive(metadata,token){
  if(typeof token!=='string'||token.length>512||!timingSafeEqual(digest(token),digest(secret)))throw Error('Unauthorized mailbox notification')
  let m
  const controller=new AbortController();let timer
  let msg
  const read=async()=>{
   const input=resolveLocator?await resolveLocator(metadata,{signal:controller.signal}):{mailbox:metadata?.mailbox,uid:metadata?.uid,folder:metadata?.folder}
   controller.signal.throwIfAborted()
   m=z.object({mailbox:z.literal(mailbox),uid:z.string().regex(/^\d{1,20}$/),folder:z.enum(['INBOX','Trash']).default('INBOX'),expectedMessageId:z.string().max(254).optional()}).parse(input)
   return reader({...m,signal:controller.signal})
  }
  try{msg=await Promise.race([read(),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('Mailbox reader timeout'))},timeoutMs)})])}finally{clearTimeout(timer)}
  if(!msg||Buffer.byteLength(JSON.stringify(msg))>65536)throw Error('Mailbox response too large or missing')
  if(msg.mailbox!==mailbox||msg.uid!==m.uid||(msg.folder||'INBOX')!==m.folder||(m.expectedMessageId&&msg.messageId!==m.expectedMessageId))throw Error('Canonical mailbox identity mismatch')
  const s=await workflow.store.read(),dsn=msg.dsn
  let outgoing,kind
  if(dsn){
   outgoing=s.outbound.find(x=>x.provider==='hostinger'&&x.messageId===dsn.originalMessageId&&x.recipient===email(dsn.finalRecipient))
   // trustedDSN is a reader guarantee, never copied from the incoming webhook.
   kind=msg.trustedDSN===true&&dsn.trusted===true&&/^5\.\d\.\d$/.test(dsn.status)?'permanent':'ambiguous'
  }else{
   outgoing=s.outbound.find(x=>x.provider==='hostinger'&&x.messageId===msg.inReplyTo&&x.recipient===email(msg.from))
   const known=s.outbound.some(x=>x.recipient===email(msg.from))
   if(!outgoing&&!known)return {ignored:true,sendingEnabled:false}
   kind=/^\s*(?:please\s+)?(?:stop(?: emailing me)?|unsubscribe|remove me(?: from (?:your|the) list)?)[.!\s]*$/i.test(msg.text||'')?'opt_out':'ambiguous'
  }
  // Message-ID is a native verification guard, not new receipt evidence.
  // Preserve the legacy hash/order so switching contracts cannot poison replay.
  const {messageId:verifiedMessageId,...evidence}=msg
  return workflow.ingest({source:'hostinger',id:m.folder+':'+m.uid,payloadHash:contentHash(JSON.stringify(evidence)),outboundId:kind==='ambiguous'&&dsn?null:outgoing?.id||null,...(!dsn&&!outgoing&&kind==='opt_out'?{recipient:email(msg.from)}:{}),kind})
 }}
}
