// Compact owner review. No sender, publisher, model or discovery transport.
(()=>{
 const root=document.getElementById('weekly-review'),content=document.getElementById('weekly-content'),notice=document.getElementById('weekly-message')
 let csrf='',epoch=0,details
 const edits=new Map()
 let pendingIntake
 const introduction=document.querySelector('.intro > p:not([class])'),originalIntroduction=introduction?.textContent
 const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n}
 const say=text=>{notice.textContent=text}
 const link=(label,url)=>{const a=node('a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a}
 async function request(path,body){
  const r=await fetch('/api/growth/'+path,{method:body?'POST':'GET',headers:{'content-type':'application/json','x-csrf-token':csrf},...(body?{body:JSON.stringify(body)}:{})}),data=await r.json()
  if(!r.ok)throw Error(data.error||'Review unavailable. Reload the workspace.');return data
 }
 function legacy(){
  if(details)return
  details=node('details',null,'weekly-details');details.id='weekly-details';details.append(node('summary','More tools, saved posts and results'))
  for(const selector of ['#readiness','#discovery','#campaign-brief','#frontdesk-results','#signal-pilot','.desk-grid','.schedule-section','.audit']){const section=document.querySelector(selector);if(section)details.append(section)}
  root.after(details)
 }
 function prospectCard(p){
  const card=node('article',null,'weekly-card'),status=node('p',p.synthetic?'Synthetic example · not a real prospect':'Researched prospect · interest not established','weekly-status')
  card.append(status,node('h4',p.business),node('p',p.market,'small'),node('p',p.fit),link('Read the source',p.sourceUrl),node('p','Checked '+p.observedAt.slice(0,10)+' · '+p.reviewStatus,'small'))
  if(p.contactEmail)card.append(node('p',p.contactEmail,'small'),link('Contact source',p.contactEvidence.url),node('p','Contact checked '+p.contactEvidence.observedAt.slice(0,10)+'. Review is not sending permission.','small'))
  else card.append(node('p','Contact channel still needs owner review.','small'))
  const draft=node('details');draft.append(node('summary','Read invitation draft'),node('p',p.draft,'weekly-caption'),node('p','Reviewing this draft does not grant permission to contact or send it.','small'));card.append(draft)
  for(const [action,label]of [['reviewed','Mark reviewed'],['dismissed','Not this week']]){
   const button=node('button',label,action==='dismissed'?'secondary':'');button.type='button';button.disabled=action==='reviewed'&&p.reviewStatus==='reviewed'
   let requestId=crypto.randomUUID()
   button.onclick=async()=>{
    card.querySelectorAll('button').forEach(b=>b.disabled=true)
    try{await request('weekly-review/decision',{requestId,id:p.id,version:p.version,action});say(action==='reviewed'?'Review saved. Nothing was sent.':'Prospect dismissed from the new-opportunity queue.');await refresh()}
    catch(error){say(error.message+' Reload the queue before trying a changed decision.');card.querySelectorAll('button').forEach(b=>b.disabled=false)}
   };card.append(button)
  }
  return card
 }
 function postCard(p){
  let clearPreview=()=>{}
  const card=node('article',null,'weekly-card');card.append(node('p',p.synthetic?'Draft · includes synthetic scenarios':'Draft · human review required','weekly-status'),node('h4',p.title))
  const pending=edits.get(p.packId),conflict=!!pending&&pending.version!==p.version
  const label=node('label','Caption'),caption=node('textarea');caption.id='weekly-caption-'+p.packId;caption.value=pending?.body??p.body;caption.maxLength=1500;caption.rows=6;label.htmlFor=caption.id
  const alt=node('p','Alt text: '+(p.altText||'Not prepared'), 'small');card.append(label,caption,alt)
  if(p.sourceCredits)card.append(node('p',p.sourceCredits,'sources'))
  for(const url of p.sourceUrls)card.append(link('Source',url),document.createTextNode(' '))
  const status=node('select');status.setAttribute('aria-label','Review status for '+p.title)
  for(const value of ['draft','reviewed','rejected']){const option=node('option',value);option.value=value;option.selected=value===(pending?.status??p.status);status.append(option)}
  const remember=()=>{edits.set(p.packId,{title:p.title,body:caption.value,status:status.value,version:pending?.version??p.version});clearPreview()}
  caption.oninput=remember;status.onchange=remember
  const save=node('button','Save post review');save.type='button'
  save.disabled=conflict
  save.onclick=async()=>{
   save.disabled=true;const submitted={version:pending?.version??p.version,index:p.index,body:caption.value,status:status.value}
   try{
    const saved=await request('packs/'+encodeURIComponent(p.packId),submitted),latest=edits.get(p.packId)
    if(!latest||(latest.body===submitted.body&&latest.status===submitted.status))edits.delete(p.packId)
    else if(Number.isInteger(saved.version))edits.set(p.packId,{...latest,version:saved.version})
    say('Post review saved. Any newer unsaved text is retained; publication remains disabled.');await refresh();document.dispatchEvent(new Event('weekly-review-saved'))
   }catch(error){say(error.message);save.disabled=false}
  }
  card.append(node('p','Saved status: '+p.status,'small'),status,save)
  if(pending){const discard=node('button','Discard unsaved edits','secondary');discard.type='button';discard.onclick=()=>{edits.delete(p.packId);refresh()};card.append(discard);if(conflict)card.append(node('p','The saved draft changed. Your unsaved text is retained; copy it if needed, then discard these edits to review the current version.','small'))}
  if(p.previewUrl){
   const preview=node('button','Preview branded graphic','secondary'),holder=node('div');preview.type='button'
   clearPreview=()=>{holder.replaceChildren();preview.disabled=false}
   preview.onclick=()=>{
    if(caption.value!==p.body)return say('Save your caption changes before previewing its graphic.')
    const img=node('img');img.src=p.previewUrl;img.alt=p.altText;img.onerror=()=>{holder.replaceChildren(node('p','Preview unavailable. Open the saved post in More tools and try again.','small'));preview.disabled=false}
    holder.replaceChildren(img,node('p','Branded template proposal · no image-provider request.','small'));preview.disabled=true
   };card.append(preview,holder)
  }
  return card
 }
 function render(data){
  content.replaceChildren()
  const intake=document.getElementById('weekly-intake');if(intake)intake.hidden=!data.intakeEnabled
  if(data.intakeEnabled&&!data.readinessConfigured)content.append(node('p','Live readiness checks are not connected. New real businesses are held; no messages can be sent.','weekly-safety'))
  const summary=node('p',`${data.prospects.length} prospects · ${data.posts.length} posts · ${data.heldCount} held for review`,'weekly-summary');content.append(summary)
  const prospects=node('section');prospects.append(node('h3','Businesses to consider'))
  const grid=node('div',null,'weekly-prospects');data.prospects.forEach(p=>grid.append(prospectCard(p)));prospects.append(grid)
  if(!data.prospects.length)prospects.append(node('p','No cleared new prospects. Fresh sources, contact checks and suppression readiness are required. We will not fill this list with guesses.','weekly-empty'))
  content.append(prospects)
  const posts=node('section');posts.append(node('h3','Useful posts to review'));const postGrid=node('div',null,'weekly-posts');data.posts.forEach(p=>postGrid.append(postCard(p)));posts.append(postGrid)
  if(!data.posts.length)posts.append(node('p','No current post drafts. Open More tools to review saved packs or refresh the source material.','weekly-empty'));content.append(posts)
  for(const [id,edit]of edits)if(!data.posts.some(p=>p.packId===id)){
   const retained=node('section',null,'weekly-card');retained.append(node('h3','Unsaved edits retained: '+edit.title),node('p','This post is no longer in the two-post queue. Copy your text before discarding it; nothing has been submitted.'))
   const label=node('label','Retained caption'),textarea=node('textarea');textarea.id='weekly-retained-'+id;label.htmlFor=textarea.id;textarea.value=edit.body;textarea.readOnly=true
   const discard=node('button','Discard retained edits','secondary');discard.type='button';discard.onclick=()=>{edits.delete(id);refresh()};retained.append(label,textarea,discard);content.append(retained)
  }
  const outcomes=node('section',null,'weekly-outcomes');outcomes.append(node('h3','What happened next?'),node('p','Replies: not recorded · Demos: not recorded · Signups and payments: see connected workspace results in More tools. A draft or review is not a customer.'));content.append(outcomes)
  if(data.followups.length){const follow=node('details');follow.append(node('summary',data.followups.length+' already-contacted businesses'));for(const p of data.followups)follow.append(node('p',p.business+' — '+p.contactStatus+'. No automatic follow-up.'));content.append(follow)}
  if(data.held?.length){const held=node('details');held.append(node('summary',data.held.length+' businesses held'))
   for(const p of data.held){held.append(node('h4',p.business+(p.synthetic?' · synthetic example':'')),node('p',p.reason==='suppressed'?'Suppressed. Do not contact.':p.reason==='stale_source'?'Source/contact check needs refreshing.':p.reason==='contact_held'?'Held by contact status.':'Current readiness is unavailable; keep held.','small'),link('Review source',p.sourceUrl))}content.append(held)
  }
 }
 async function refresh(){const version=++epoch;try{const data=await request('weekly-review');if(version===epoch)render(data)}catch(error){if(version===epoch){content.replaceChildren(node('p','Weekly review unavailable. Your saved work remains in More tools.'));say(error.message)}}}
 document.addEventListener('growth-state-loaded',event=>{
  csrf=event.detail.csrf||'';root.hidden=!event.detail.weeklyReviewEnabled
  if(introduction)introduction.textContent=root.hidden?originalIntroduction:'Review up to three prospects and two useful posts, with the evidence and next step beside each.'
  if(root.hidden){epoch++;if(details){while(details.children.length>1)root.parentNode.insertBefore(details.children[1],details);details.remove();details=null}return}
  legacy();refresh()
 })
 const form=document.getElementById('weekly-intake-form')
 const intakeFields=()=>{const get=id=>document.getElementById(id);return {business:get('weekly-business').value.trim(),market:get('weekly-market').value.trim(),sourceUrl:get('weekly-source').value.trim(),contactEmail:get('weekly-contact').value.trim().toLowerCase(),fit:get('weekly-fit').value.trim(),draft:get('weekly-invitation').value.trim()}}
 if(form)form.onsubmit=async event=>{
  event.preventDefault();const get=id=>document.getElementById(id),checked=get('weekly-contact-reviewed').checked
  if(get('weekly-intake-save').disabled)return
  if(!checked)return say('Review the published contact source before saving.')
  const fields=intakeFields(),signature=JSON.stringify(fields)
  if(!pendingIntake||pendingIntake.signature!==signature){const at=new Date().toISOString();pendingIntake={signature,body:{...fields,observedAt:at,contactEvidence:{url:fields.sourceUrl,observedAt:at,basis:'published_business_contact',role:'business_operations',noUnsolicitedStatementObserved:true}}}}
  const submitted=pendingIntake,save=get('weekly-intake-save');save.disabled=true
  try{await request('weekly-review/intake',submitted.body);if(pendingIntake===submitted){if(JSON.stringify(intakeFields())===submitted.signature)form.reset();pendingIntake=null}say('Business saved for review. Any newer form changes are retained; readiness checks may keep it held. Nothing was sent.');await refresh()}
  catch(error){say(error.message+' Your form is retained; an unchanged retry cannot create another business.')}
  finally{save.disabled=false}
 }
})()
