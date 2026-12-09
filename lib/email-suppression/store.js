import {mkdir,readFile,readdir,open,rename,unlink,rmdir} from 'node:fs/promises'
import {resolve,dirname,join} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
const queues=new Map(),zero='0'.repeat(64)
export const journalHash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
async function directorySync(path){
 try{const h=await open(path,'r');try{await h.sync()}finally{await h.close()}return true}
 catch(error){if(process.platform==='win32'&&['EPERM','EACCES','EINVAL','EISDIR'].includes(error.code))return false;throw error}
}
export function replayJournal(snapshot,{initial,reduce,validate}){
 if(!snapshot||snapshot.schema!==1||snapshot.initialHash!==journalHash(initial)||!Array.isArray(snapshot.entries)||snapshot.entries.length>100000)throw Error('Invalid journal recovery scope')
 let state=structuredClone(initial),previousHash=zero,sequence=0
 for(const record of snapshot.entries){
  if(!record||Object.keys(record).sort().join(',')!=='event,hash,previousHash,sequence'||record.sequence!==++sequence||record.previousHash!==previousHash)throw Error('Invalid journal sequence')
  const {hash,...content}=record;if(hash!==journalHash(content))throw Error('Invalid journal hash')
  if(!record.event||!/^[-a-zA-Z0-9:._/]{1,120}$/.test(record.event.type)||typeof record.event.id!=='string'||!Number.isFinite(Date.parse(record.event.at)))throw Error('Invalid journal event')
  state=validate(reduce(structuredClone(state),structuredClone(record.event),sequence));previousHash=hash
 }
 if(snapshot.head?.sequence!==sequence||snapshot.head?.hash!==previousHash)throw Error('Journal recovery required: head does not match committed entries')
 return state
}
export async function createJournalStore(directory,{initial,reduce,validate,syncDirectory=directorySync,fault=()=>{}}){
 const path=resolve(directory),journal=join(path,'journal'),lock=path+'.lock',headPath=join(path,'head.json'),markerPath=join(path,'.initialized')
 const key=process.platform==='win32'?path.toLowerCase():path
 let directorySynced=true
 const sync=async p=>{if(await syncDirectory(p)!==true)directorySynced=false}
 await mkdir(dirname(path),{recursive:true});await mkdir(path,{recursive:true});await sync(dirname(path))
 async function exclusive(fn){
  const operation=(queues.get(key)||Promise.resolve()).then(async()=>{
   try{await mkdir(lock)}catch{throw Error('Journal lock unavailable; review stale locks, never steal them')}
   try{return await fn()}finally{await rmdir(lock)}
  })
  const tail=operation.catch(()=>{});queues.set(key,tail)
  try{return await operation}finally{if(queues.get(key)===tail)queues.delete(key)}
 }
 async function write(path,value){
  const temporary=path+'.'+randomUUID()+'.tmp'
  try{const h=await open(temporary,'wx',0o600);try{await h.writeFile(JSON.stringify(value));await h.sync()}finally{await h.close()}await rename(temporary,path);await sync(dirname(path))}
  finally{await unlink(temporary).catch(error=>{if(error.code!=='ENOENT')throw error})}
 }
 async function load(){
  let marker,head,names
  try{marker=JSON.parse(await readFile(markerPath,'utf8'));head=JSON.parse(await readFile(headPath,'utf8'));names=(await readdir(journal)).filter(n=>!n.endsWith('.tmp')).sort()}catch{throw Error('Journal missing or invalid; recovery required')}
  if(marker.initialHash!==journalHash(initial)||names.some(n=>!/^\d{12}\.json$/.test(n)))throw Error('Invalid journal identity or file')
  const entries=[]
  for(let i=0;i<names.length;i++){
   if(names[i]!==String(i+1).padStart(12,'0')+'.json')throw Error('Journal entry missing; recovery required')
   try{entries.push(JSON.parse(await readFile(join(journal,names[i]),'utf8')))}catch{throw Error('Invalid journal entry')}
  }
  const snapshot={schema:1,initialHash:marker.initialHash,head,entries}
  return {snapshot,state:replayJournal(snapshot,{initial,reduce,validate})}
 }
 await exclusive(async()=>{
  try{await readFile(markerPath)}catch(error){
   if(error.code!=='ENOENT')throw error
   if((await readdir(path)).length)throw Error('Journal initialization incomplete; recovery required')
   await mkdir(journal);await sync(path);await write(headPath,{sequence:0,hash:zero});await write(markerPath,{initialHash:journalHash(initial)})
  }
  await load();await sync(path);await sync(journal)
 })
 return {
  path,
  durability:()=>({directorySynced}),
  recoveryRequired:async()=>{try{await readFile(join(path,'.recovery-required'));return true}catch(error){if(error.code==='ENOENT')return false;throw error}},
  read:()=>exclusive(async()=>(await load()).state),
  export:()=>exclusive(async()=>(await load()).snapshot),
  append:build=>exclusive(async()=>{
   const {snapshot,state}=await load(),event=await build(structuredClone(state))
   if(event===null)return state
   if(Buffer.byteLength(JSON.stringify(event))>32768)throw Error('Journal event too large')
   const sequence=snapshot.head.sequence+1,record={sequence,previousHash:snapshot.head.hash,event:structuredClone(event)};record.hash=journalHash(record)
   const next=validate(reduce(structuredClone(state),structuredClone(event),sequence))
   await fault('before_journal');await write(join(journal,String(sequence).padStart(12,'0')+'.json'),record)
   await fault('before_head');await write(headPath,{sequence,hash:record.hash})
   return next
  }),
 }
}
