import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import vm from 'node:vm'
const tick=()=>new Promise(r=>setImmediate(r))
class Element{
 constructor(tag){this.tag=tag;this.children=[];this.value=tag==='select'?'draft':'';this.disabled=false}
 append(...children){this.children.push(...children)}
 replaceChildren(...children){this.children=children}
 setAttribute(){} after(){} querySelectorAll(){return []}
}
const flatten=n=>[n,...(n.children||[]).flatMap(flatten)]
async function fixture(){
 const elements=Object.fromEntries(['weekly-review','weekly-content','weekly-message'].map(id=>[id,new Element('section')])),listeners={}
 let posts=[{packId:'test-pack',index:0,version:1,title:'Test draft example',body:'Original saved caption',status:'draft',altText:'Test graphic',sourceUrls:[],previewUrl:'/bound-old-hash'}],release
 const document={getElementById:id=>elements[id],createElement:tag=>new Element(tag),createTextNode:text=>({text}),querySelector:()=>null,addEventListener:(name,handler)=>listeners[name]=handler,dispatchEvent:()=>{}}
 const fetch=async(path,options)=>{
  if(options.method==='POST'){
   const submitted=JSON.parse(options.body);await new Promise(r=>release=r);posts=[{...posts[0],body:submitted.body,status:submitted.status,version:2}]
   return {ok:true,json:async()=>({version:2})}
  }
  return {ok:true,json:async()=>({prospects:[],posts,heldCount:0,followups:[]})}
 }
 vm.runInNewContext(await readFile(new URL('../public/growth-weekly.js',import.meta.url),'utf8'),{document,fetch,crypto:{randomUUID:()=> 'test-request'},Event:class{}})
 const refresh=async()=>{listeners['growth-state-loaded']({detail:{csrf:'test',weeklyReviewEnabled:true}});await tick()};await refresh()
 return {all:()=>flatten(elements['weekly-content']),refresh,release:()=>release(),removePost:()=>posts=[]}
}
test('editing a caption invalidates its visible saved graphic',async()=>{
 const s=await fixture();s.all().find(n=>n.textContent==='Preview branded graphic').onclick();assert.ok(s.all().some(n=>n.tag==='img'))
 const caption=s.all().find(n=>n.tag==='textarea');caption.value='Changed unsaved caption';caption.oninput();assert.ok(!s.all().some(n=>n.tag==='img'))
})
test('typing during a pending save preserves the newer caption after the saved response',async()=>{
 const s=await fixture(),caption=s.all().find(n=>n.tag==='textarea');caption.value='Caption version A';caption.oninput()
 const saving=s.all().find(n=>n.textContent==='Save post review').onclick();await tick();caption.value='Caption version B';caption.oninput();s.release();await saving;await tick()
 assert.equal(s.all().find(n=>n.tag==='textarea').value,'Caption version B')
})
test('a pending edit stays recoverable if its post leaves the bounded queue',async()=>{
 const s=await fixture(),caption=s.all().find(n=>n.tag==='textarea');caption.value='Keep my off-queue edit';caption.oninput();s.removePost();await s.refresh()
 assert.ok(s.all().some(n=>n.tag==='textarea'&&n.value==='Keep my off-queue edit'))
})
