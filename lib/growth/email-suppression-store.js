import {mkdir,readFile,open,rename,unlink,rmdir} from 'node:fs/promises'
import {dirname,resolve} from 'node:path'
import {randomUUID} from 'node:crypto'
import {emptySuppressionLedger,validateSuppressionLedger} from './email-suppression.js'

// Queue by canonical path, including separately opened handles. A second process
// refuses the filesystem lock rather than reading stale data or stealing it.
const queues=new Map()
export async function createSuppressionStore(file,{mode='staging'}={}){
 if(mode!=='staging')throw Error('Suppression storage requires staging mode')
 const path=resolve(file),lock=path+'.lock',marker=path+'.initialized'
 await mkdir(dirname(path),{recursive:true})
 async function exclusive(fn){
  const operation=(queues.get(path)||Promise.resolve()).then(async()=>{
   try{await mkdir(lock)}catch{throw Error('Suppression storage lock unavailable')}
   try{return await fn()}finally{await rmdir(lock)}
  })
  const tail=operation.catch(()=>{});queues.set(path,tail)
  try{return await operation}finally{if(queues.get(path)===tail)queues.delete(path)}
 }
 async function load(){try{return validateSuppressionLedger(JSON.parse(await readFile(path,'utf8')))}catch{throw Error('Invalid suppression storage state; restore before continuing')}}
 async function save(state){
  const clean=validateSuppressionLedger(state),temporary=path+'.'+randomUUID()+'.tmp'
  try{
   const h=await open(temporary,'wx',0o600)
   try{await h.writeFile(JSON.stringify(clean));await h.sync()}finally{await h.close()}
   await rename(temporary,path)
  }finally{await unlink(temporary).catch(error=>{if(error.code!=='ENOENT')throw error})}
 }
 await exclusive(async()=>{
  try{await readFile(path)}catch(error){
   if(error.code!=='ENOENT')throw error
   let initialized=false
   try{await readFile(marker);initialized=true}catch(error){if(error.code!=='ENOENT')throw error}
   if(initialized)throw Error('Suppression storage missing after initialization; restore before continuing')
   await save(emptySuppressionLedger())
  }
  await load()
  try{const h=await open(marker,'wx',0o600);try{await h.writeFile('synthetic-suppression-v1\n');await h.sync()}finally{await h.close()}}catch(error){if(error.code!=='EEXIST')throw error}
 })
 return {
  read:()=>exclusive(load),
  transact:fn=>exclusive(async()=>{const state=await load();const result=await fn(state);await save(state);return structuredClone(result)}),
 }
}
