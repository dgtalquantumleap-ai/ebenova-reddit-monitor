import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import vm from 'node:vm'
const source=await readFile(new URL('../public/growth.js',import.meta.url),'utf8')
const node=(tag,text='')=>({tag,textContent:text||'',children:[],append(...items){this.children.push(...items)},replaceChildren(...items){this.children=items},setAttribute(){}})
const text=n=>n.textContent+' '+n.children.map(text).join(' ')
function renderer(name,state,roots={}){const start=source.indexOf('function '+name+'('),end=source.indexOf('\nfunction ',start+1);assert.ok(start>=0&&end>start);const context=vm.createContext({state,el:node,$:id=>roots[id],document:{createTextNode:value=>node('text',value)}});return vm.runInContext(source.slice(start,end)+';'+name,context)}
const result={mode:'internal_live_results',live:{connection:'configured',payments:0}}
test('configured live result status does not break the existing AI copy panel',()=>{
 const card=node('article'),state={frontDeskResults:result,draftReview:{runs:[],enabled:false,attempts:0,attemptLimit:5,budgetUSD:0.05}};renderer('renderAICopies',state)(card,{id:'synthetic',version:1,drafts:[{body:'Draft text'}]},0,{value:'Draft text'});assert.match(text(card),/Create and check a revised draft/)
})
test('tracking renderer displays live checkouts separately from synthetic campaign controls',()=>{
 const root=node('section'),roots={'tracking-content':root,'tracking-desk':node('section')},state={frontDeskResults:result,outcomeTracking:{notice:'Synthetic only',approvedProposals:[],campaigns:[]}};renderer('renderTracking',state,roots)();assert.match(text(root),/Verified paid checkouts: 0/);assert.match(text(root),/Revenue and campaign attribution are not linked/);assert.match(text(root),/Prepare synthetic campaign/)
})
