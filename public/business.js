const $=id=>document.getElementById(id)
const msg=text=>{$('business-message').textContent=text}
let me,workspace,selected=null,dirty=false,busy=false,epoch=0
const pending=new Map()
let sample
try{sample=JSON.parse(sessionStorage.getItem('insights-sample-handoff-v1')||'null')}catch{}
if(!sample||typeof sample.caption!=='string'||!sample.caption.trim()||sample.caption.length>1500||typeof sample.name!=='string'||sample.name.length>80)sample=null

function clearSession(){
 epoch++;me=null;workspace=null;selected=null;dirty=false;pending.clear()
 $('business-login').hidden=false;$('business-logout').hidden=true
 $('business-create').hidden=true;$('business-workspace').hidden=true
 $('business-drafts').replaceChildren()
 for(const id of ['business-workspace-name','business-owner','business-sample-copy','business-count'])$(id).textContent=''
 for(const id of ['business-draft-title','business-draft-body','business-name','business-token'])$(id).value=''
 $('business-review').hidden=true;$('business-sample').hidden=true
 $('business-review-ack').checked=false;$('business-sample-ack').checked=false
}
async function api(path,body){
 const current=epoch
 const r=await fetch('/api/business/'+path,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json',...(me?.csrf?{'x-csrf-token':me.csrf}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),...(typeof AbortSignal!=='undefined'&&AbortSignal.timeout?{signal:AbortSignal.timeout(12000)}:{})})
 if(current!==epoch)throw Error('Your session changed. Sign in again.')
 if(r.status===401&&!path.startsWith('auth/')){if(me||workspace)clearSession();throw Error('Your session expired. Sign in again. Unsaved text was cleared from this screen.')}
 const result=await r.json()
 if(current!==epoch)throw Error('Your session changed. Sign in again.')
 if(!r.ok)throw Error(result.error||'Unable to complete this step')
 return result
}
const controls=['business-request-link','business-finish','business-create-submit','business-save','business-mark-reviewed','business-import','business-new','business-logout']
async function action(fn){
 if(busy)return
 busy=true;for(const id of controls)$(id).disabled=true
 try{await fn()}catch(e){msg(e.name==='TimeoutError'?'The request timed out. Check your connection and retry; a repeated save will not create another draft.':e.message)}
 finally{busy=false;for(const id of controls)$(id).disabled=false}
}
// Keep the exact command identity until acknowledgment: a lost response must
// not create another draft or turn a committed edit into a stale conflict.
async function command(path,input){
 const fingerprint=JSON.stringify([path,input])
 if(!pending.has(fingerprint))pending.set(fingerprint,crypto.randomUUID())
 const result=await api(path,{requestId:pending.get(fingerprint),...input})
 pending.delete(fingerprint);return result
}
function button(text,run){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=text;b.onclick=()=>{if(!busy)run()};return b}
function canLeave(){return !dirty||confirm('Discard the unsaved caption changes?')}
function focusEditor(){$('business-editor-heading').focus?.();$('business-editor-heading').scrollIntoView?.({block:'nearest'})}
function editor(d=null){
 selected=d;dirty=false
 $('business-editor-heading').textContent=d?'Review your saved draft':'Write a draft'
 $('business-draft-title').value=d?.title||'';$('business-draft-title').disabled=!!d
 $('business-draft-body').value=d?.body||''
 $('business-draft-status').textContent=(d?d.status+' · version '+d.version:'New draft')+' · unverified claims · publishing disabled'
 $('business-review').hidden=!d;$('business-review-ack').checked=false
}
function list(){
 const root=$('business-drafts');root.replaceChildren()
 $('business-empty').hidden=workspace.drafts.length>0
 $('business-count').textContent=workspace.drafts.length+' saved '+(workspace.drafts.length===1?'draft':'drafts')
 for(const d of workspace.drafts)root.append(button(d.title+' · '+d.status,()=>{if(canLeave()){editor(d);focusEditor()}}))
}
function saved(d){
 const index=workspace.drafts.findIndex(x=>x.id===d.id)
 if(index<0)workspace.drafts.push(d);else workspace.drafts[index]=d
 list();editor(d)
}
async function load(){
 const identity=await api('me');me=identity
 $('business-login').hidden=true;$('business-logout').hidden=false
 $('business-create').hidden=me.workspaces.length>0;$('business-workspace').hidden=!me.workspaces.length
 if(!me.workspaces.length){$('business-name').focus?.();return}
 workspace=await api('workspaces/'+me.workspaces[0].id)
 $('business-workspace-name').textContent=workspace.name
 $('business-owner').textContent='Signed in as '+me.email+' · only your workspace is shown'
 $('business-sample').hidden=!sample;$('business-sample-copy').textContent=sample?.caption||''
 list();editor(workspace.drafts[0]||null)
}
$('business-login-form').onsubmit=e=>{
 e.preventDefault();return action(async()=>{
  epoch++
  const r=await api('auth/start',{email:$('business-email').value,...(sample?{sample}:{})})
  $('business-link').open=true;msg(r.message)
 })
}
$('business-finish').onclick=()=>action(async()=>{
 let token=$('business-token').value.trim()
 if(token.includes('#token='))token=token.split('#token=')[1]
 epoch++;const result=await api('auth/finish',{token})
 if(result.sample){sample=result.sample;try{sessionStorage.setItem('insights-sample-handoff-v1',JSON.stringify(sample))}catch{}}
 $('business-token').value='';await load();msg('Signed in. Your drafts stay private to your business.')
})
$('business-create-form').onsubmit=e=>{e.preventDefault();return action(async()=>{
 await command('workspaces',{name:$('business-name').value})
 await load();msg('Workspace created. Save your first draft.')
})}
$('business-new').onclick=()=>{if(!busy&&canLeave()){editor();focusEditor()}}
for(const id of ['business-draft-body','business-draft-title'])$(id).oninput=()=>{dirty=true;$('business-review-ack').checked=false}
$('business-draft-form').onsubmit=e=>{e.preventDefault();return action(async()=>{
 if(!workspace)throw Error('Sign in before saving a draft.')
 const path='workspaces/'+workspace.id+'/drafts'+(selected?'/'+selected.id:'')
 const input=selected?{version:selected.version,body:$('business-draft-body').value}:{title:$('business-draft-title').value,body:$('business-draft-body').value,origin:'owner_note'}
 const d=await command(path,input);saved(d);msg('Draft saved. Review is required; nothing was published.')
})}
$('business-mark-reviewed').onclick=()=>action(async()=>{
 if(dirty)throw Error('Save your changes before reviewing the exact saved caption.')
 if(!$('business-review-ack').checked)throw Error('Confirm that you checked the saved caption first.')
 const d=await command('workspaces/'+workspace.id+'/drafts/'+selected.id,{version:selected.version,status:'reviewed',acknowledge:true})
 saved(d);msg('Draft review saved. Publishing remains disabled.')
})
$('business-import').onclick=()=>action(async()=>{
 if(!sample||!$('business-sample-ack').checked)throw Error('Check the sample and acknowledge its limits first.')
 if(!canLeave())return
 const identity=JSON.stringify([workspace.id,sample.caption]),key='business-sample-import-v1'
 let importRequest
 try{importRequest=JSON.parse(sessionStorage.getItem(key)||'null')}catch{}
 const memoryKey='sample:'+identity
 if(importRequest?.identity!==identity){importRequest={identity,requestId:pending.get(memoryKey)||crypto.randomUUID()};pending.set(memoryKey,importRequest.requestId);try{sessionStorage.setItem(key,JSON.stringify(importRequest))}catch{}}
 const d=await api('workspaces/'+workspace.id+'/drafts',{requestId:importRequest.requestId,title:'Imported sample',body:sample.caption,origin:'fictional_sample'})
 saved(d);focusEditor();msg('Sample saved once as an unverified draft in '+workspace.name+'. Nothing was published.')
})
$('business-logout').onclick=()=>{if(!canLeave())return;return action(async()=>{await api('logout',{});clearSession();msg('Signed out. Saved drafts remain private to your business.');$('business-email').focus?.()})}
// Warn before abandoning an edit; never persist private captions in browser storage.
if(typeof window!=='undefined')window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}})
// Email links can open in this already-loaded tab. Consume both initial and
// changed fragments, removing the credential from history before exchange.
function consumeSignInLink(){
 if(!location.hash.startsWith('#token='))return
 const token=location.hash.slice(7);history.replaceState(null,'','/business')
 if(me||workspace)clearSession();else epoch++
 $('business-link').open=true
 if(!/^[a-f0-9]{64}$/.test(token))return msg('This sign-in link is invalid. Request a new link.')
 $('business-token').value=token;msg('Sign-in link loaded. Choose Finish sign-in to continue.')
}
if(typeof window!=='undefined')window.addEventListener('hashchange',consumeSignInLink)
consumeSignInLink()
load().catch(e=>{if(!/session expired|session changed/.test(e.message))msg('Your workspace could not be opened. Sign in, or reload if you were already signed in.')})
