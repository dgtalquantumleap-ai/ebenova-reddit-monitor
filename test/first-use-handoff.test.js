import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import vm from 'node:vm'
const read=name=>readFile(new URL('../public/'+name,import.meta.url),'utf8')
const handoffKey='insights-sample-handoff-v1'
function mount(code,storage=new Map(),blocked=false){
 const nodes=new Map();let focused='',scrolled='',destination=''
 const document={getElementById:id=>{if(!nodes.has(id))nodes.set(id,{value:id==='sample-business'?'salon':'',textContent:'',hidden:true,focus(){focused=id},scrollIntoView(){scrolled=id},select(){}});return nodes.get(id)}}
 vm.runInNewContext(code,{document,sessionStorage:{getItem:k=>{if(blocked)throw Error();return storage.get(k)||null},setItem:(k,v)=>{if(blocked)throw Error();storage.set(k,v)},removeItem:k=>storage.delete(k)},confirm:()=>true,navigator:{clipboard:{writeText:async()=>{}}},location:{assign:url=>{destination=url}},matchMedia:()=>({matches:true})})
 return {node:id=>document.getElementById(id),focused:()=>focused,scrolled:()=>scrolled,destination:()=>destination}
}
test('sample update focuses the result and explicit handoff carries exact edited text without network',async()=>{
 const code=await read('growth-sample.js'),storage=new Map(),s=mount(code,storage)
 s.node('sample-form').onsubmit({preventDefault(){}})
 assert.equal(s.focused(),'sample-result-title');assert.equal(s.scrolled(),'sample-result-title')
 s.node('sample-caption').value='<script>fictional edited caption</script>';s.node('sample-caption').oninput()
 s.node('sample-continue').onclick()
 assert.equal(s.destination(),'/growth');assert.equal(JSON.parse(storage.get(handoffKey)).caption,'<script>fictional edited caption</script>')
 assert.doesNotMatch(code,/fetch\(|XMLHttpRequest|innerHTML/)
})
test('handoff survives auth reload, stays local/unverified and cannot rewrite saved campaigns',async()=>{
 const code=await read('growth-handoff.js'),storage=new Map([[handoffKey,JSON.stringify({name:'Fictional salon',caption:'An edited sample'})],['unrelated','keep']])
 const s=mount(code,storage);assert.equal(s.node('sample-handoff').hidden,false);assert.equal(s.node('handoff-caption').value,'An edited sample')
 s.node('handoff-caption').value='Second edit';s.node('handoff-caption').oninput()
 assert.equal(mount(code,storage).node('handoff-caption').value,'Second edit')
 s.node('handoff-clear').onclick();assert.equal(storage.get('unrelated'),'keep');assert.equal(storage.has(handoffKey),false)
 assert.doesNotMatch(code,/fetch\(|XMLHttpRequest|innerHTML|localStorage|\/api\//)
})
test('invalid or unavailable local storage fails closed without claiming a transfer',async()=>{
 const sample=mount(await read('growth-sample.js'),new Map(),true);sample.node('sample-continue').onclick();assert.equal(sample.destination(),'')
 assert.match(sample.node('sample-status').textContent,/storage|copy/i)
 const code=await read('growth-handoff.js')
 for(const value of ['bad json',JSON.stringify({caption:42}),JSON.stringify({name:'x',caption:'x'.repeat(1501)})])assert.equal(mount(code,new Map([[handoffKey,value]])).node('sample-handoff').hidden,true)
 assert.equal(mount(code,new Map(),true).node('sample-handoff').hidden,true)
})
test('first-use access and mobile sequence explain pilot boundaries before credentials',async()=>{
 const html=await read('growth.html'),sample=await read('growth-sample.html'),css=await read('growth-usability.css'),home=await read('index.html')
 assert.match(html,/Request pilot access/);assert.match(html,/<summary>.*sign.in.*<\/summary>/i)
 assert.match(html,/not saved to your business account/i);assert.match(html,/growth-handoff.js/)
 assert.match(sample,/id="sample-result-title" tabindex="-1"/);assert.match(sample,/id="sample-continue"/)
 assert.doesNotMatch(css,/order:-1/);assert.ok(home.indexOf('Private owner pilot')<home.indexOf('class="actions"'))
})
