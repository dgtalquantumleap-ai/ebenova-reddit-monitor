import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire,isBuiltin} from 'node:module'
const root=new URL('../',import.meta.url),manifest=JSON.parse(readFileSync(new URL('package.json',root)))
test('actual service entrypoints resolve directly used packages without running services or collectors',()=>{
 for(const entry of ['apify-actor.js','api-server.js','monitor.js','monitor-v2.js','mcp-server.js','start-all.js']){
  const url=new URL(entry,root),require=createRequire(url),source=readFileSync(url,'utf8')
  for(const [,specifier]of source.matchAll(/^import\s+.+?\s+from\s+['"]([^'"]+)['"]/gm)){
   if(specifier.startsWith('.')||isBuiltin(specifier))continue
   const name=specifier.startsWith('@')?specifier.split('/').slice(0,2).join('/'):specifier.split('/')[0]
   assert.ok(Object.hasOwn(manifest.dependencies,name),`${entry} must declare its used package ${name}`)
   assert.doesNotThrow(()=>require.resolve(specifier),`${entry} must resolve ${specifier}`)
  }
 }
})
test('selected Actor container runtime agrees with upgraded SDK and root Node22 engine range',()=>{
 const actor=JSON.parse(readFileSync(new URL('.actor/actor.json',root))),docker=readFileSync(new URL(actor.dockerfile,new URL('.actor/',root)),'utf8'),base=Number(/^FROM\s+apify\/actor-node:(\d+)/m.exec(docker)?.[1]),sdk=JSON.parse(readFileSync(new URL('node_modules/apify/package.json',root))),required=Number(/>=\s*(\d+)/.exec(sdk.engines.node)?.[1]),minimum=Number(/>=\s*(\d+)/.exec(manifest.engines.node)?.[1]),exclusiveMax=Number(/<\s*(\d+)/.exec(manifest.engines.node)?.[1])
 assert.ok(Number.isFinite(base));assert.ok(base>=required&&base>=minimum&&base<exclusiveMax,`Actor Node${base} conflicts with SDK ${sdk.engines.node} / root ${manifest.engines.node}`)
})
