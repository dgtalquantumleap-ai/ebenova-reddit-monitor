import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFile} from 'node:fs/promises'
const source=await readFile(new URL('../public/funnel-production.js',import.meta.url),'utf8')
function fixture(request=async()=>{throw Error('No automatic request allowed')}){
 const listeners={},all=[]
 const node=(tag,text='')=>{
  const n={tag,textContent:text,children:[],dataset:{},hidden:false,disabled:false,attrs:{},setAttribute(k,v){this.attrs[k]=v},append(...items){for(const item of items){item.parent=this;this.children.push(item)}},prepend(item){item.parent=this;this.children.unshift(item)},replaceChildren(...items){this.children=[];this.append(...items)},remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this)},addEventListener(k,v){this[k]=v},focus(){this.focused=true},querySelector(selector){return flatten(this).find(x=>selector==='ol'?x.tag==='ol':x.tag==='button'&&x.dataset.attentionRefresh)}};all.push(n);return n
 }
 const roots=Object.fromEntries(['desk','logout','login','message'].map(id=>[id,node('section')]))
 const document={createElement:node,getElementById:id=>roots[id],addEventListener:(k,v)=>listeners[k]=v}
 vm.runInNewContext(source,{document,location:{hash:''},history:{replaceState(){}},fetch:request,Date})
 return {roots,load:productionFunnel=>listeners['growth-state-loaded']({detail:{productionFunnel,csrf:'fictional'}}),text:()=>text(roots.desk),refresh:()=>flatten(roots.desk).find(x=>x.tag==='button'&&x.dataset.attentionRefresh),all}
}
const flatten=n=>[n,...n.children.flatMap(flatten)],text=n=>n.textContent+' '+n.children.map(text).join(' ')
const state={trackingScope:'all',types:{},accounts:{},email:{},emailDispatchEnabled:false,attention:{status:'available',generatedAt:'2026-12-18T10:00:00Z',windowDays:7,total:1,inProgress:2,truncated:false,items:[{code:'1234safe',source:'canada',status:'validation_failed',lastStep:'validation_failed',lastObservedAt:'2026-12-18T09:55:00Z',steps:{signup_clicked:true,signup_started:true,validation_failed:true,signup_created:false}}]}}

test('panel explains safe failure, last step, gaps, privacy, email off and explicit refresh without polling',async()=>{
 let calls=0;const ui=fixture(async path=>{calls++;assert.equal(path,'/api/growth/funnel-production/state');return Response.json({...state,attention:{...state.attention,total:0,items:[]}})})
 ui.load(state);assert.equal(calls,0);assert.match(ui.text(),/Needs attention/);assert.match(ui.text(),/Validation failure observed/);assert.match(ui.text(),/Form validation failed/);assert.match(ui.text(),/Account created: not observed/);assert.match(ui.text(),/field and error message are not collected/);assert.match(ui.text(),/dispatch off/)
 await ui.refresh().onclick();assert.equal(calls,1);assert.match(ui.text(),/No signup issues observed/);assert.doesNotMatch(ui.text(),/Validation failure observed/);assert.ok(ui.refresh().focused)
 assert.doesNotMatch(source,/setInterval|setTimeout|innerHTML/)
})
test('refresh failure clears stale items; recovery is limited and no state hides the panel',async()=>{
 const ui=fixture(async()=>new Response('',{status:503}));ui.load(state);await ui.refresh().onclick();assert.match(ui.text(),/not an all-clear/);assert.doesNotMatch(ui.text(),/1234safe/);assert.equal(ui.refresh().disabled,false)
 ui.load({...state,attention:{status:'recovery_limited'}});assert.match(ui.text(),/History is limited after recovery/);assert.doesNotMatch(ui.text(),/No signup issues/)
 ui.load({...state,attention:undefined});assert.doesNotMatch(ui.text(),/Needs attention/);ui.load(undefined);assert.equal(ui.roots.desk.children.length,0)
})
test('expired session and logout during an in-flight refresh remove owner diagnostics',async()=>{
 const expired=fixture(async()=>new Response('',{status:401}));expired.load(state);await expired.refresh().onclick();assert.equal(expired.roots.desk.hidden,true);assert.match(expired.roots.message.textContent,/session expired/);assert.equal(expired.roots.desk.children.length,0)
 let resolve;const ui=fixture(()=>new Promise(r=>resolve=r));ui.load(state);const pending=ui.refresh().onclick();ui.roots.logout.click();resolve(Response.json(state));await pending;assert.equal(ui.roots.desk.children.length,0)
})
test('untrusted-looking values render as text, and mobile styles preserve readable controls',async()=>{
 const ui=fixture();ui.load({...state,attention:{...state.attention,items:[{...state.attention.items[0],code:'<img src=x onerror=alert(1)>'}]}});assert.match(ui.text(),/<img src=x onerror=alert\(1\)>/);assert.ok(!ui.all.some(x=>x.tag==='img'))
 const css=await readFile(new URL('../public/growth-usability.css',import.meta.url),'utf8');assert.match(css,/\.funnel-attention button\{min-height:44px/);assert.match(css,/\.attention-item\{padding:16px/)
})
test('signup-start wording describes first form input, never claims a submitted form',()=>{
 const ui=fixture();ui.load({...state,attention:{...state.attention,items:[{...state.attention.items[0],status:'possibly_left',lastStep:'signup_started'}]}})
 assert.match(ui.text(),/Started filling signup form/);assert.doesNotMatch(ui.text(),/form submitted/);assert.match(ui.text(),/device’s time zone/)
})

test('event verification receipt distinguishes linked completion, gaps and waiting without requests',()=>{
 const ui=fixture();ui.load({...state,attentionVerification:{status:'waiting'}});assert.match(ui.text(),/Verification runs on arrival; no polling or email/)
 ui.load({...state,attentionVerification:{status:'verified',source:'canada',observedAt:'2026-12-18T10:00:00Z'}});assert.match(ui.text(),/Signup completion verified/);assert.match(ui.text(),/not payment or activation/)
 ui.load({...state,attentionVerification:{status:'linkage_limited'}});assert.match(ui.text(),/Full journey verification remains unproven/);assert.doesNotMatch(ui.text(),/Signup completion verified/)
})
