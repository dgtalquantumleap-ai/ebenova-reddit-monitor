import { mkdir, readFile, rename, open } from 'node:fs/promises'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { WORKSPACE,validateEvidence } from './domain.js'
import { seeds } from './seeds.js'

export async function createGrowthStore(path,{now=()=>new Date().toISOString()}={}) {
  await mkdir(dirname(path),{recursive:true})
  let state
  try { state=JSON.parse(await readFile(path,'utf8')) } catch(error) {
    if(error.code!=='ENOENT') throw new Error('Invalid growth state; restore storage before starting')
    state={schema:1,workspace:WORKSPACE,evidence:structuredClone(seeds),packs:{},requests:{},attempts:0,audit:[]}
  }
  if(state.schema!==1 || state.workspace!==WORKSPACE || !Array.isArray(state.evidence) || !Array.isArray(state.audit) || !state.requests || !state.packs || !Number.isInteger(state.attempts) || state.attempts<0) throw new Error('Invalid growth state')
  state.evidence.forEach(validateEvidence)
  async function persist(next) {
    const temporary=`${path}.${randomUUID()}.tmp`
    const handle=await open(temporary,'wx',0o600)
    try {await handle.writeFile(JSON.stringify(next));await handle.sync()} finally {await handle.close()}
    await rename(temporary,path)
  }
  for(const request of Object.values(state.requests)) if(request.status==='running') {
    request.status='interrupted';state.audit.push({type:'generation.interrupted',at:now()})
  }
  await persist(state)
  let queue=Promise.resolve()
  return {
    async read(){await queue;return structuredClone(state)},
    transact(fn){
      const operation=queue.then(async()=>{
        const next=structuredClone(state)
        const result=await fn(next)
        await persist(next);state=next;return structuredClone(result)
      })
      queue=operation.catch(()=>{})
      return operation
    },
  }
}
