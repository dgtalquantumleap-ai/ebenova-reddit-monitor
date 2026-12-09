import test from 'node:test'
import assert from 'node:assert/strict'
import qs from 'qs'
test('patched qs handles null and shadowed-toString comma-array values without crashing',()=>{
 const options={arrayFormat:'comma',encodeValuesOnly:true}
 assert.doesNotThrow(()=>qs.stringify({a:[null,undefined,'b']},options))
 assert.doesNotThrow(()=>qs.stringify({a:[{toString:1}]},options))
 assert.equal(qs.stringify({a:['one','two']},options),'a=one,two')
 const result=qs.parse('__proto__[polluted]=yes&filter[type]=salon')
 assert.equal({}.polluted,undefined);assert.equal(result.filter.type,'salon')
})
import cron from 'node-cron'
import {Actor} from 'apify'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
test('upgraded scheduler validates existing expressions and can remain stopped without executing work',async()=>{
 for(const expression of ['*/15 * * * *','0 8 * * 1','7 * * * *'])assert.equal(cron.validate(expression),true)
 let calls=0;const task=cron.createTask('0 8 * * 1',()=>{calls++},{timezone:'UTC'})
 try{assert.equal(task.getStatus(),'stopped');assert.equal(calls,0)}finally{await task.destroy()}
})
test('upgraded Actor keeps input and dataset contracts using only isolated local storage',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'sdk-security-compat-')),actor=new Actor({isAtHome:false,storageDir:directory,purgeOnStart:false,logLevel:'ERROR'})
 let initialized=false
 try{
  await actor.init({gracefulShutdown:false,trackChildRuns:false});initialized=true
  await actor.setValue('INPUT',{keywords:['synthetic-only'],generateReplies:false})
  assert.equal((await actor.getInput()).generateReplies,false)
  await actor.pushData({id:'synthetic-only',draft:null})
  const dataset=await actor.openDataset(),data=await dataset.getData()
  assert.equal(data.items.length,1);assert.equal(data.items[0].id,'synthetic-only')
 }finally{if(initialized)await actor.exit({exit:false});await rm(directory,{recursive:true,force:true})}
})
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
test('upgraded MCP SDK and Zod can initialize and list actual tool schemas without invoking a collector',{timeout:10000},async()=>{
 const env=Object.fromEntries(['PATH','SystemRoot','HOME','USERPROFILE','TEMP','TMP'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]))
 const transport=new StdioClientTransport({command:process.execPath,args:['mcp-server.js'],cwd:process.cwd(),env,stderr:'pipe'}),client=new Client({name:'synthetic-security-test',version:'1.0.0'})
 transport.stderr?.on('data',()=>{})
 try{await client.connect(transport);const {tools}=await client.listTools();assert.ok(tools.some(tool=>tool.name==='search_reddit'));assert.ok(tools.every(tool=>tool.inputSchema?.type==='object'))}finally{await client.close();await transport.close()}
})
