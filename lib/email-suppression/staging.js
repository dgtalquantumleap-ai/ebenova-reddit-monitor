// Only compose this behind the private staging session. No external ingress or send route.
export function mountSuppressionStaging(workflow){
 const owner=workflow.model.initial.owner,actor={principal:owner}
 const synthetic=input=>{if(!input||typeof input.recipient!=='string'||!/@[^@]+\.(?:test|invalid)$/.test(input.recipient))throw Error('Synthetic staging recipient required');return input}
 return {state:()=>workflow.state(actor),command:input=>workflow.command(actor,synthetic(input)),check:input=>workflow.check(actor,synthetic(input))}
}
