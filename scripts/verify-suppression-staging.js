// Build-time verifier: never pass hosted provider credentials into the tests.
import {spawnSync} from 'node:child_process'
import {readdirSync} from 'node:fs'
const env=Object.fromEntries(['PATH','SystemRoot','TEMP','TMP','HOME','USERPROFILE'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]))
env.NODE_ENV='test'
const tests=readdirSync('test').filter(name=>name.endsWith('.test.js')).sort().map(name=>'test/'+name)
const result=spawnSync(process.execPath,['--test','--test-reporter=spec',...tests],{env,stdio:'inherit',windowsHide:true})
if(result.error)console.error('Isolated staging verifier could not start')
process.exitCode=result.status??1
