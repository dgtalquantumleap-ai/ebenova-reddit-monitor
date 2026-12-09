import {createPublicKey,createPrivateKey,randomBytes,publicEncrypt,privateDecrypt,constants,createCipheriv,createDecipheriv} from 'node:crypto'
import {gzipSync,gunzipSync} from 'node:zlib'
import {mkdir,readdir,open} from 'node:fs/promises'
import {dirname,join} from 'node:path'
import {contentHash,createSuppressionWorkflow} from './workflow.js'
import {replayJournal} from './store.js'
const MAX=16*1024*1024
function key(value,privatePart=false){const k=value?.type?value:privatePart?createPrivateKey(value):createPublicKey(value);if(k.asymmetricKeyType!=='rsa'||k.asymmetricKeyDetails.modulusLength<3072)throw Error('RSA key of at least 3072 bits required');return k}
export function encryptCheckpoint(snapshot,{publicKey,scope,at=new Date().toISOString()}){
 if(!/^[a-z0-9-]{1,80}$/.test(scope))throw Error('Invalid backup scope')
 const plaintext=Buffer.from(JSON.stringify(snapshot));if(plaintext.length>MAX)throw Error('Checkpoint capacity reached')
 const secret=randomBytes(32),iv=randomBytes(12),header={schema:1,source:'ebenova-outreach-suppression',scope,at,digest:contentHash(plaintext)},aad=Buffer.from(JSON.stringify(header))
 try{const cipher=createCipheriv('aes-256-gcm',secret,iv);cipher.setAAD(aad);const ciphertext=Buffer.concat([cipher.update(gzipSync(plaintext)),cipher.final()]);return Buffer.from(JSON.stringify({header,key:publicEncrypt({key:key(publicKey),oaepHash:'sha256',padding:constants.RSA_PKCS1_OAEP_PADDING},secret).toString('base64'),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:ciphertext.toString('base64')}))}finally{secret.fill(0);plaintext.fill(0)}
}
export function decryptCheckpoint(bytes,{privateKey,scope,model}){
 if(!Buffer.isBuffer(bytes)||bytes.length>MAX*2)throw Error('Invalid encrypted checkpoint')
 const e=JSON.parse(bytes),h=e.header;if(h?.schema!==1||h.source!=='ebenova-outreach-suppression'||h.scope!==scope||!Number.isFinite(Date.parse(h.at)))throw Error('Invalid checkpoint scope')
 const secret=privateDecrypt({key:key(privateKey,true),oaepHash:'sha256',padding:constants.RSA_PKCS1_OAEP_PADDING},Buffer.from(e.key,'base64'))
 try{const decipher=createDecipheriv('aes-256-gcm',secret,Buffer.from(e.iv,'base64'));decipher.setAAD(Buffer.from(JSON.stringify(h)));decipher.setAuthTag(Buffer.from(e.tag,'base64'));const plain=gunzipSync(Buffer.concat([decipher.update(Buffer.from(e.data,'base64')),decipher.final()]),{maxOutputLength:MAX});try{if(contentHash(plain)!==h.digest)throw Error('Checkpoint digest mismatch');const snapshot=JSON.parse(plain);replayJournal(snapshot,model);return snapshot}finally{plain.fill(0)}}finally{secret.fill(0)}
}
export async function backupCheckpoint({workflow,storage,publicKey,scope,now=Date.now,timeoutMs=10000}){
 if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>30000)throw Error('Invalid storage timeout')
 const bounded=async operation=>{const controller=new AbortController();let timer;try{return await Promise.race([operation(controller.signal),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('Checkpoint storage timed out'))},timeoutMs)})])}finally{clearTimeout(timer)}}
 const snapshot=await workflow.store.export(),at=new Date(now()).toISOString(),bytes=encryptCheckpoint(snapshot,{publicKey,scope,at}),digest=contentHash(bytes),key=`${scope}/${at.replace(/[:.]/g,'-')}-${digest}.json.enc`
 await bounded(signal=>storage.put(key,bytes,{signal}));const returned=await bounded(signal=>storage.get(key,{signal}))
 if(!Buffer.isBuffer(returned)||contentHash(returned)!==digest)throw Error('Backup readback verification failed')
 return {schema:1,scope,at,key,digest,head:snapshot.head,verified:true}
}
export function backupHealth(receipt,now=Date.now()){
 const age=receipt?now-Date.parse(receipt.at):Infinity
 return {healthy:receipt?.verified===true&&Number.isFinite(age)&&age>=0&&age<=26*3600000}
}
export async function restoreCheckpoint(bytes,{directory,privateKey,scope,owner,sender}){
 // Validate before any filesystem mutation. Never overwrite a live ledger.
 const {journalModel}=await import('./workflow.js'),snapshot=decryptCheckpoint(bytes,{privateKey,scope,model:journalModel({owner,sender})})
 await mkdir(dirname(directory),{recursive:true});try{await mkdir(directory)}catch{throw Error('Restore requires a new empty destination')}
 if((await readdir(directory)).length)throw Error('Restore requires an empty destination')
 const workflow=await createSuppressionWorkflow({directory,owner,sender})
 const handle=await open(join(directory,'.recovery-required'),'wx',0o600)
 try{await handle.writeFile(JSON.stringify({reconciled:false,scope,checkpoint:snapshot.head,archiveDigest:contentHash(bytes),reason:'Reconcile all post-checkpoint stops before any future release'}));await handle.sync()}finally{await handle.close()}
 for(const record of snapshot.entries)await workflow.store.append(()=>record.event)
 return workflow
}
