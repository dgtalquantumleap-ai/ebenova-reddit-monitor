import {createCipheriv,createDecipheriv,createHash,createHmac,createPublicKey,createPrivateKey,publicEncrypt,privateDecrypt,randomBytes,timingSafeEqual,constants} from 'node:crypto'
import {gzipSync,gunzipSync} from 'node:zlib'
const MAGIC=Buffer.from('GROWB001'),PATH='/internal/growth-backup',MAX=1024*1024
const sha=x=>createHash('sha256').update(x).digest('hex')
function scopeValue(scope){if(!['production','staging'].includes(scope))throw Error('BACKUP_SCOPE_REQUIRED');return scope}
function cleanState(state,maxBytes=MAX){
 const clean=structuredClone(state);if(clean?.schema!==1||clean.workspace!=='ebenova-frontdesk'||!clean.packs)throw Error('BACKUP_STATE_REQUIRED')
 for(const r of Object.values(clean.draftReviews?.runs||{})){delete r.rawDraft;delete r.rawCheck}
 const scan=x=>{if(x&&typeof x==='object')for(const [k,v]of Object.entries(x)){if(/^(rawDraft|rawCheck|api[_-]?key|.*_api_key|password|auth[_-]?token|access[_-]?token|refresh[_-]?token|secret)$/i.test(k))throw Error('BACKUP_FORBIDDEN_FIELD');scan(v)}};scan(clean)
 const bytes=Buffer.from(JSON.stringify(clean));if(bytes.length>4*maxBytes)throw Error('BACKUP_SIZE_LIMIT');return gzipSync(bytes)
}
export function sealGrowthBackup(state,{publicKey,scope,at=new Date().toISOString(),maxBytes=MAX}){
 scopeValue(scope);if(![MAX,8*MAX].includes(maxBytes))throw Error('BACKUP_SIZE_LIMIT');if(typeof publicKey!=='string'||!/^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=\r\n]+-----END PUBLIC KEY-----\s*$/.test(publicKey))throw Error('BACKUP_RECIPIENT_REQUIRED');const recipient=createPublicKey(publicKey);if(recipient.asymmetricKeyType!=='rsa'||(recipient.asymmetricKeyDetails?.modulusLength||0)<3072)throw Error('BACKUP_RECIPIENT_REQUIRED')
 if(!Number.isFinite(Date.parse(at)))throw Error('BACKUP_TIME_REQUIRED')
 const pem=recipient.export({format:'pem',type:'spki'}).toString(),bytes=cleanState(state,maxBytes),key=randomBytes(32),iv=randomBytes(12)
 try{const header=Buffer.from(JSON.stringify({version:1,source:'ebenova-growth',scope,at,keyId:sha(pem),digest:sha(bytes),iv:iv.toString('base64'),wrappedKey:publicEncrypt({key:recipient,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},key).toString('base64')})),length=Buffer.alloc(4);length.writeUInt32BE(header.length);const aad=Buffer.concat([MAGIC,length,header]),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(aad);const result=Buffer.concat([aad,cipher.update(bytes),cipher.final(),cipher.getAuthTag()]);if(result.length>maxBytes)throw Error('BACKUP_SIZE_LIMIT');return result}finally{key.fill(0)}
}
export function openGrowthBackup(envelope,{privateKey,scope,maxBytes=MAX}){
 scopeValue(scope);if(![MAX,8*MAX].includes(maxBytes))throw Error('BACKUP_SIZE_LIMIT');if(envelope.length<40||envelope.length>maxBytes||!envelope.subarray(0,8).equals(MAGIC))throw Error('BACKUP_ENVELOPE_INVALID');const end=12+envelope.readUInt32BE(8);if(end>4096||end>envelope.length-17)throw Error('BACKUP_ENVELOPE_INVALID')
 const h=JSON.parse(envelope.subarray(12,end).toString()),recipient=createPublicKey(privateKey),pem=recipient.export({format:'pem',type:'spki'}).toString();if(h.version!==1||h.source!=='ebenova-growth'||h.scope!==scope||h.keyId!==sha(pem))throw Error('BACKUP_SOURCE_OR_KEY_MISMATCH')
 const key=privateDecrypt({key:privateKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(h.wrappedKey,'base64'))
 try{const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(h.iv,'base64'));decipher.setAAD(envelope.subarray(0,end));decipher.setAuthTag(envelope.subarray(-16));const bytes=Buffer.concat([decipher.update(envelope.subarray(end,-16)),decipher.final()]);if(sha(bytes)!==h.digest)throw Error('BACKUP_DIGEST_MISMATCH');const state=JSON.parse(gunzipSync(bytes,{maxOutputLength:4*maxBytes}).toString());if(state.workspace!=='ebenova-frontdesk'||state.schema!==1)throw Error('BACKUP_STATE_REQUIRED');return state}finally{key.fill(0)}
}
export function signGrowthBackupRequest({secret,at,nonce}){return {'x-growth-backup-time':at,'x-growth-backup-nonce':nonce,'x-growth-backup-signature':createHmac('sha256',secret).update('GET\n'+PATH+'\n'+at+'\n'+nonce).digest('hex')}}
export function createGrowthBackupHandler({readSnapshot,secret,publicKey,scope,enabled=false,now=()=>Date.now(),maxBytes=MAX}){
 let ready=false;try{scopeValue(scope);if(typeof publicKey!=='string'||!/^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=\r\n]+-----END PUBLIC KEY-----\s*$/.test(publicKey))throw Error('BACKUP_RECIPIENT_REQUIRED');const key=createPublicKey(publicKey);ready=enabled&&/^[a-f0-9]{64}$/.test(secret)&&key.asymmetricKeyType==='rsa'&&(key.asymmetricKeyDetails?.modulusLength||0)>=3072}catch{}
 const nonces=new Map();let busy=false
 return async(req,res,next)=>{
  if(req.path!==PATH)return next();res.set('Cache-Control','no-store');if(!ready)return res.status(503).json({error:'Backup unavailable'})
  if(req.method!=='GET'||Object.keys(req.query).length)return res.status(400).json({error:'Invalid backup request'})
  const at=req.get('x-growth-backup-time')||'',nonce=req.get('x-growth-backup-nonce')||'',signature=req.get('x-growth-backup-signature')||'',age=now()-Date.parse(at)
  if(!Number.isFinite(age)||Math.abs(age)>300000||! /^[a-f0-9]{32}$/.test(nonce)||! /^[a-f0-9]{64}$/.test(signature))return res.status(401).json({error:'Backup authentication required'})
  const expected=signGrowthBackupRequest({secret,at,nonce})['x-growth-backup-signature'];if(!timingSafeEqual(Buffer.from(signature,'hex'),Buffer.from(expected,'hex')))return res.status(401).json({error:'Backup authentication required'})
  for(const [n,t]of nonces)if(now()>t)nonces.delete(n);if(nonces.has(nonce))return res.status(409).json({error:'Backup request already used'});if(busy||nonces.size>=12)return res.status(429).json({error:'Backup request limit'})
  nonces.set(nonce,Date.parse(at)+300000);busy=true
  try{const state=await readSnapshot(),bytes=sealGrowthBackup(state,{publicKey,scope,maxBytes,at:new Date(now()).toISOString()});if(state.funnelProduction){res.set('X-Growth-Backup-Contains-Funnel','true');if(/^[a-f0-9-]{36}$/.test(state.funnelProduction.identity||''))res.set('X-Growth-Backup-Ledger-ID',state.funnelProduction.identity)}res.set('Content-Type','application/octet-stream');res.set('Content-Length',String(bytes.length));return res.status(200).send(bytes)}catch{return res.status(503).json({error:'Backup unavailable'})}finally{busy=false}
 }
}
