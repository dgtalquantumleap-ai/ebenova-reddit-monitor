// Disconnected, fixed-mailbox read boundary. No sender, storage, logger or SDK.
const BASE='https://api.mail.hostinger.com/api/v1/mailboxes/AC5ed02b232e8efca3454a285c9e86/folders/INBOX/messages'
const ORIGIN='https://ebenova-acquisition-mail-reader.utsutc.workers.dev'
const encoder=new TextEncoder(),hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('')
const validId=x=>typeof x==='string'&&/^<[^<>\s\x00-\x1f\x7f]{1,250}>$/.test(x)
const validUid=x=>Number.isSafeInteger(x)&&x>0&&String(x).length<=15
const secretValid=s=>typeof s==='string'&&s.length>=48&&s.length<=256&&!/[\x00-\x1f\x7f]/.test(s)
const fail=status=>Response.json({error:'Mailbox relay unavailable'},{status,headers:{'cache-control':'no-store'}})
async function bytes(value,max){
 if(!value.body)throw Error('Missing body')
 const reader=value.body.getReader(),parts=[];let size=0
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max)throw Error('Body limit');parts.push(value)}}finally{await reader.cancel().catch(()=>{})}
 const output=new Uint8Array(size);let offset=0;for(const p of parts){output.set(p,offset);offset+=p.length}return output
}
async function signing(secret,time,body){
 const digest=hex(await crypto.subtle.digest('SHA-256',body))
 return {key:await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']),message:encoder.encode(['mailbox-relay-v1','POST','/read',time,digest].join('\n'))}
}
function operation(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Operation')
 const keys=Object.keys(input).sort().join(',')
 if(input.op==='search'&&keys==='messageId,op'&&validId(input.messageId))return {url:BASE+'/search?page=1&perPage=2&sort=-uid',method:'POST',body:JSON.stringify({header:'Message-ID:'+input.messageId})}
 if(['metadata','text'].includes(input.op)&&keys==='op,uid'&&validUid(input.uid))return {url:BASE+'/'+input.uid+(input.op==='text'?'/text':''),method:'GET'}
 throw Error('Operation')
}
function metadata(x){
 if(!validUid(x?.uid)||x.path!=='INBOX'||!validId(x.messageId)||typeof x.from?.address!=='string'||x.from.address.length>254||! /^[^\s@<>\x00-\x1f\x7f]+@[^\s@<>\x00-\x1f\x7f]+\.[^\s@<>\x00-\x1f\x7f]+$/.test(x.from.address)||(x.inReplyTo!=null&&!validId(x.inReplyTo)))throw Error('Metadata contract')
 return {uid:x.uid,path:x.path,messageId:x.messageId,from:{address:x.from.address},inReplyTo:x.inReplyTo??null}
}
function project(input,value){
 if(input.op==='search'){
  const p=value?.pagination
  if(!Array.isArray(value?.data)||value.data.length>2||!p||![p.page,p.perPage,p.total,p.totalPages].every(Number.isSafeInteger)||p.page!==1||p.perPage!==2||p.total<0||p.totalPages<0)throw Error('Search contract')
  return {data:value.data.map(metadata),pagination:{page:p.page,perPage:p.perPage,total:p.total,totalPages:p.totalPages}}
 }
 if(input.op==='metadata')return {data:metadata(value?.data)}
 if(typeof value?.data?.text!=='string'||typeof value.data.truncated!=='boolean')throw Error('Complete text contract required')
 return {data:{text:value.data.text,truncated:value.data.truncated}}
}
export function createMailboxRelay({enabled=false,token,secret,fetcher=fetch,now=Date.now}){
 return async request=>{
  if(enabled!==true)return fail(503)
  const url=new URL(request.url)
  if(url.pathname!=='/read'||url.search||request.method!=='POST')return fail(404)
  if(!secretValid(secret)||typeof token!=='string'||token.length<32||token.length>4096||/[\r\n]/.test(token))return fail(503)
  const time=request.headers.get('x-mailbox-time'),signature=request.headers.get('x-mailbox-signature')
  if(!time||!Number.isFinite(Date.parse(time))||Math.abs(now()-Date.parse(time))>60000||!/^[a-f0-9]{64}$/.test(signature||''))return fail(401)
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return fail(400)
  let input,upstream
  try{
   const raw=await bytes(request,2048),signed=await signing(secret,time,raw)
   const sig=Uint8Array.from(signature.match(/../g),x=>parseInt(x,16))
   if(!await crypto.subtle.verify('HMAC',signed.key,sig,signed.message))return fail(401)
   input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));upstream=operation(input)
  }catch{return fail(400)}
  // Upload time must not extend the authenticated request's acceptance window.
  if(Math.abs(now()-Date.parse(time))>60000)return fail(401)
  try{
   // Workers before 2026-12-22 require a flag for redirect:error. Manual never
   // follows a Location; the status guard below rejects all non-2xx responses.
   const response=await fetcher(upstream.url,{method:upstream.method,headers:{authorization:'Bearer '+token,accept:'application/json',...(upstream.body?{'content-type':'application/json'}:{})},...(upstream.body?{body:upstream.body}:{}),redirect:'manual',signal:AbortSignal.any([request.signal,AbortSignal.timeout(5000)])})
   if(!response.ok||response.status>=300){await response.body?.cancel().catch(()=>{});return fail(503)}
   const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(response,65536)))
   return Response.json(project(input,data),{headers:{'cache-control':'no-store'}})
  }catch{return fail(503)}
 }
}
export function createMailboxRelayTransport({origin,secret,fetcher=fetch,now=Date.now}){
 if(origin!==ORIGIN||!secretValid(secret))throw Error('Mailbox relay configuration unavailable')
 return async(url,options={})=>{
  let input
  if(url===BASE+'/search?page=1&perPage=2&sort=-uid'&&options.method==='POST'){
   const body=JSON.parse(options.body)
   if(Object.keys(body).join(',')!=='header'||typeof body.header!=='string'||!body.header.startsWith('Message-ID:'))throw Error('Mailbox operation rejected')
   input={op:'search',messageId:body.header.slice(11)}
  }else{
   if(typeof url!=='string'||!url.startsWith(BASE)||(options.method||'GET')!=='GET')throw Error('Mailbox operation rejected')
   const match=/^\/([1-9]\d{0,14})(\/text)?$/.exec(url.slice(BASE.length))
   if(!match)throw Error('Mailbox operation rejected')
   input={op:match[2]?'text':'metadata',uid:Number(match[1])}
  }
  operation(input)
  const body=JSON.stringify(input),time=new Date(now()).toISOString(),signed=await signing(secret,time,encoder.encode(body))
  const signature=hex(await crypto.subtle.sign('HMAC',signed.key,signed.message))
  const response=await fetcher(origin+'/read',{method:'POST',headers:{'content-type':'application/json','x-mailbox-time':time,'x-mailbox-signature':signature},body,redirect:'error',signal:options.signal?AbortSignal.any([options.signal,AbortSignal.timeout(5000)]):AbortSignal.timeout(5000)})
  if(!response.ok||response.status>=300){await response.body?.cancel().catch(()=>{});throw Error('Mailbox relay unavailable')}
  try{return new Response(await bytes(response,65536),{headers:{'content-type':'application/json','cache-control':'no-store'}})}catch{throw Error('Mailbox relay unavailable')}
 }
}
