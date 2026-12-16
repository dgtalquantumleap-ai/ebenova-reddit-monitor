import {archiveSignature,archiveDigest,validArchiveKey,boundedBytes} from './archive-protocol.js'
export function createArchiveStorage({url,secret,fetcher=fetch,now=Date.now}){
 let base;try{base=new URL(url)}catch{throw Error('Archive configuration unavailable')}
 if(base.protocol!=='https:'||!base.hostname.endsWith('.workers.dev')||base.username||base.password||base.port||base.search||base.hash||base.pathname!=='/'||!/^[a-f0-9]{64}$/.test(secret||''))throw Error('Archive configuration unavailable')
 const request=async(method,key,body,signal)=>{
  if(!validArchiveKey(key))throw Error('Archive scope mismatch')
  const target=new URL('/archive',base);target.searchParams.set('key',key)
  const time=new Date(now()).toISOString(),digest=await archiveDigest(body||new Uint8Array())
  const signature=await archiveSignature(secret,method,target.pathname+target.search,time,digest)
  const response=await fetcher(target.href,{method,headers:{'x-archive-time':time,'x-archive-digest':digest,'x-archive-signature':signature,'content-type':'application/octet-stream'},...(body?{body}:{}),redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(10000)]):AbortSignal.timeout(10000)})
  if(!response.ok||response.status>=300)throw Error('Archive request unavailable')
  return response
 }
 return {
  put:async(key,bytes,{signal}={})=>{const r=await request('PUT',key,bytes,signal);await r.body?.cancel()},
  get:async(key,{signal}={})=>Buffer.from(await boundedBytes(await request('GET',key,null,signal))),
 }
}
