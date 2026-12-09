import {archiveSignature,archiveDigest,validArchiveKey,boundedBytes,ARCHIVE_SCOPE,MAX_ARCHIVE} from '../lib/email-suppression/archive-protocol.js'
const fail=status=>new Response(null,{status,headers:{'cache-control':'no-store'}})
export default {async fetch(request,env){
 try{
  const url=new URL(request.url),key=url.searchParams.get('key')
  if(url.pathname!=='/archive'||Array.from(url.searchParams.keys()).join(',')!=='key'||!validArchiveKey(key)||!['GET','PUT'].includes(request.method))return fail(404)
  const time=request.headers.get('x-archive-time'),digest=request.headers.get('x-archive-digest'),signature=request.headers.get('x-archive-signature')
  if(!time||!Number.isFinite(Date.parse(time))||Math.abs(Date.now()-Date.parse(time))>300000||!/^[a-f0-9]{64}$/.test(digest||'')||!/^[a-f0-9]{64}$/.test(signature||''))return fail(401)
  const expected=await archiveSignature(env.ARCHIVE_SECRET,request.method,url.pathname+url.search,time,digest)
  // Compare fixed-length decoded signatures through WebCrypto verification.
  const hmac=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.ARCHIVE_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify'])
  const sig=Uint8Array.from(signature.match(/../g),x=>parseInt(x,16)),message=new TextEncoder().encode([request.method,url.pathname+url.search,time,digest].join('\n'))
  if(!expected||!await crypto.subtle.verify('HMAC',hmac,sig,message))return fail(401)
  if(request.method==='GET'){
   if(digest!==await archiveDigest(new Uint8Array()))return fail(400)
   const object=await env.ARCHIVES.get(key);if(!object||object.size>MAX_ARCHIVE)return fail(404)
   const bytes=new Uint8Array(await object.arrayBuffer());if(await archiveDigest(bytes)!==key.slice(-73,-9))return fail(503)
   return new Response(bytes,{headers:{'content-type':'application/octet-stream','cache-control':'no-store'}})
  }
  const bytes=await boundedBytes(request),actual=await archiveDigest(bytes)
  if(actual!==digest||!key.endsWith('-'+digest+'.json.enc'))return fail(400)
  const value=JSON.parse(new TextDecoder().decode(bytes)),h=value.header
  if(h?.schema!==1||h.source!=='ebenova-outreach-suppression'||h.scope!==ARCHIVE_SCOPE||!Number.isFinite(Date.parse(h.at))||Math.abs(Date.now()-Date.parse(h.at))>300000||typeof value.data!=='string'||!value.data||typeof value.key!=='string'||value.key.length<512||typeof value.iv!=='string'||typeof value.tag!=='string')return fail(400)
  const result=await env.ARCHIVES.put(key,bytes,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'application/octet-stream'}})
  if(!result){const existing=await env.ARCHIVES.get(key);if(!existing||existing.size>MAX_ARCHIVE||await archiveDigest(await existing.arrayBuffer())!==digest)return fail(409)}
  return fail(204)
 }catch{return fail(503)}
}}
