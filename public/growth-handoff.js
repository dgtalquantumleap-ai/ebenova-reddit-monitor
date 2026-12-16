// Explicit browser-local handoff only. Never imports into a business or grants access.
{
 const key='insights-sample-handoff-v1',get=id=>document.getElementById(id)
 let sample
 try{sample=JSON.parse(sessionStorage.getItem(key)||'null')}catch{}
 if(sample&&typeof sample.name==='string'&&sample.name.length<=80&&typeof sample.caption==='string'&&sample.caption.length<=1500){
  get('sample-handoff').hidden=false
  get('handoff-name').textContent=sample.name||'Fictional business'
  get('handoff-caption').value=sample.caption
  get('handoff-caption').oninput=()=>{
   sample.caption=get('handoff-caption').value.slice(0,1500)
   try{sessionStorage.setItem(key,JSON.stringify(sample));get('handoff-status').textContent='Changes kept in this tab only. Not saved to a business account.'}catch{get('handoff-status').textContent='Storage unavailable. Copy this text before leaving.'}
  }
  get('handoff-clear').onclick=()=>{
   if(!confirm('Remove this local sample? Saved business drafts are unaffected.'))return
   try{sessionStorage.removeItem(key);get('sample-handoff').hidden=true;get('message').textContent='Local sample removed. Saved business drafts are unchanged.'}catch{get('handoff-status').textContent='Unable to remove the local sample. Browser storage is unavailable.'}
  }
 }
}
