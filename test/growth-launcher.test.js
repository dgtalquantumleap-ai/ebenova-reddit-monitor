import {test} from 'node:test'
import assert from 'node:assert/strict'
import {workersForEnvironment} from '../lib/growth/launcher.js'
test('growth staging cannot start production collectors even through the legacy launcher',()=>{
  assert.deepEqual(workersForEnvironment({GROWTH_STAGE_MODE:'staging'}),[{name:'growth',file:'growth-staging.js'}])
  assert.deepEqual(workersForEnvironment({}),[{name:'api',file:'api-server.js'},{name:'v2',file:'monitor-v2.js'}])
})
