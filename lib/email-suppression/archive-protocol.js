// WebCrypto-only protocol shared with the separately deployed, bucket-bound Worker.
export const ARCHIVE_SCOPE='acquisition-production',MAX_ARCHIVE=32*1024*1024
const encoder=new TextEncoder(),hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('')
export const archiveDigest=async b=>hex(await crypto.subtle.digest('SHA-256',b))
export const validArchiveKey=key=>typeof key==='string'&&/^acquisition-production\/\d{4}-\d{2}-\d{2}T[\d-]+Z-[a-f0-9]{64}\.json\.enc$/.test(key)
export async function archiveSignature(secret,method,path,time,digest){
 if(!/^[a-f0-9]{64}$/.test(secret||''))throw Error('Archive configuration unavailable')
 const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 return hex(await crypto.subtle.sign('HMAC',key,encoder.encode([method,path,time,digest].join('\n'))))
}
export async function boundedBytes(response,max=MAX_ARCHIVE){
 if(!response.body||Number(response.headers.get('content-length'))>max)throw Error('Archive body unavailable')
 const r=response.body.getReader(),chunks=[];let length=0
 try{while(true){const {done,value}=await r.read();if(done)break;length+=value.length;if(length>max)throw Error('Archive limit');chunks.push(value)}}finally{await r.cancel().catch(()=>{})}
 const bytes=new Uint8Array(length);let at=0;for(const part of chunks){bytes.set(part,at);at+=part.length}return bytes
}
