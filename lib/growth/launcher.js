export function workersForEnvironment(env) {
  return env.GROWTH_STAGE_MODE==='staging'
    ? [{name:'growth',file:'growth-staging.js'}]
    : [{name:'api',file:'api-server.js'},{name:'v2',file:'monitor-v2.js'}]
}
