import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import vm from 'node:vm'
const source=await readFile(new URL('../public/growth.js',import.meta.url),'utf8')
const node=(tag,text='')=>({tag,textContent:text||'',children:[],append(...items){this.children.push(...items)},replaceChildren(...items){this.children=items},setAttribute(){}})
const text=n=>n.textContent+' '+n.children.map(text).join(' ')
test('standalone internal funnel explains observed signup and awaiting payment without exposing identifiers',()=>{
 const start=source.indexOf('function renderFrontDeskResults('),end=source.indexOf('\nfunction ',start+1);assert.ok(start>=0&&end>start);
 const root=node('section'),section=node('section'),state={frontDeskResults:{mode:'internal_live_results',funnel:{signupsObserved:1,firstPaymentsVerified:0,status:'awaiting_first_payment',originalSignupAt:null}}},context=vm.createContext({state,el:node,$:id=>id==='frontdesk-results-content'?root:section});
 vm.runInContext(source.slice(start,end)+';renderFrontDeskResults()',context);assert.match(text(root),/Awaiting first verified payment/);assert.match(text(root),/Original signup date is unknown/);assert.match(text(root),/Existing internal workspace observed: 1/);assert.match(text(root),/Human approval remains required/);
 state.frontDeskResults.funnel.firstPaymentsVerified=1;state.frontDeskResults.funnel.status='first_payment_verified';vm.runInContext('renderFrontDeskResults()',context);assert.match(text(root),/First payment verified/);
})
