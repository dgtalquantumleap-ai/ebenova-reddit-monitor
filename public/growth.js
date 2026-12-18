let state,csrf='',showPackId=null,currentProfile=null,profileDirty=false,pendingRequest=JSON.parse(sessionStorage.getItem('growthPending')||'null')
const $=id=>document.getElementById(id)
const el=(tag,text,className)=>{const node=document.createElement(tag);if(text)node.textContent=text;if(className)node.className=className;return node}
function message(text){$('message').textContent=text}
async function api(path,body){
  const response=await fetch('/api/growth/'+path,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json',...(csrf?{'x-csrf-token':csrf}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})})
  const data=await response.json()
  if(!response.ok){if(response.status===401){$('desk').hidden=true;$('login').hidden=false;$('logout').hidden=true}throw new Error(data.error||'Request failed')}
  return data
}
async function load(){state=await api('state');csrf=state.csrf;if(!state.campaignProfiles)currentProfile=null;else if(!profileDirty)currentProfile=await api('campaign-profiles/'+(currentProfile?.id||'ebenova'));$('login').hidden=true;$('desk').hidden=false;$('logout').hidden=false;render();document.dispatchEvent(new CustomEvent('growth-state-loaded',{detail:{productionFunnel:state.productionFunnel,signupFunnelEnabled:!!state.signupFunnel,weeklyReviewEnabled:state.weeklyReviewEnabled,csrf}}))}
document.addEventListener('weekly-review-saved',()=>load().catch(error=>message(error.message)))
function sources(parent,ids,evidence){
  const p=el('p','Sources: '+ids.map(id=>evidence.find(item=>item.id===id)?.title||id).join('; '),'sources');parent.append(p)
}
function render(){
  renderReadiness()
  renderTracking()
  renderProfiles()
  renderBuyers()
  $('signal-pilot').hidden=!state.signalPipelineEnabled
  const signal=state.signalConnection
  $('signal-status').textContent=signal?`${signal.status} · ${signal.source}. ${signal.status==='complete'?'A separate three-channel pack is saved as drafts with source credits.':signal.status==='running'?'Source check is in progress.':'The attempt is retained. No automatic retry or publication.'}`:'Not connected yet. One source check uses the existing discovery allowance; retries reuse the saved result.'
  $('signal-connect').disabled=!!signal&&signal.status!=='complete'
  $('signal-connect').textContent=signal?.status==='complete'?'Open source-linked draft':'Check O*NET and prepare draft'
  const research=state.evidence.filter(item=>item.sourceKind==='licensed_research').sort((a,b)=>b.provenance.gapPct-a.provenance.gapPct)
  const completed=Object.values(state.discovery?.runs||{}).filter(run=>run.status==='complete').sort((a,b)=>b.result.at.localeCompare(a.result.at))
  $('discover').disabled=$('discover-context').disabled=(state.discovery?.attempts||0)>=3
  const sourcesChecked=[...new Set(completed.map(run=>run.result.source==='clikiti-salons-2026-q4'?'Clikiti website audit':'O*NET® occupational context'))]
  $('discovery-status').textContent=`${sourcesChecked.length?sourcesChecked.join(' + '):'No source checked yet'} · ${state.discovery.attempts}/3 source checks used. Two reviewed publishers available; CC BY 4.0. No social scraping or personal lead records.`
  $('focus').replaceChildren()
  const queue=state.reviewQueue||{items:[],hiddenCount:0,dismissedCount:0}
  $('queue-count').textContent=`${queue.items.length} to consider · ${queue.hiddenCount} lower-ranked ideas held back · ${queue.dismissedCount} dismissed. Ranking is not a sales forecast.`
  if(!queue.items.length)$('focus').append(el('p','Check a permitted source to prepare your next opportunities. Expired or dismissed evidence will not be promoted.'))
  queue.items.forEach((item,index)=>{
    const card=el('article',null,'focus-card');card.append(el('span',`${index+1} · ${item.priority==='research_supported'?'Research-supported angle':'Context-only idea'}`,'source-kind'),el('h3',item.title),el('p',item.reason),el('p','Practical tip: '+item.practicalTip),el('p',item.scope+' Buying intent is not established.','small'),el('p',item.nextAction,'small'))
    sources(card,item.evidenceIds,state.evidence)
    const draft=el('button',item.packId?'Open prepared drafts':'Draft this angle'),skip=el('button','Not now','secondary');draft.type=skip.type='button'
    draft.disabled=!item.packId&&(!state.aiEnabled||state.attempts>=5)
    draft.onclick=()=>{if(item.packId){showPackId=item.packId;render();$('packs').scrollIntoView({behavior:'smooth'})}else prepare(item.evidenceIds,item.id)}
    skip.onclick=async()=>{skip.disabled=true;try{await api('opportunities/dismiss',{id:item.id});await load();message('Angle dismissed. No content was sent or generated.')}catch(error){message(error.message);skip.disabled=false}}
    card.append(draft,document.createTextNode(' '),skip);$('focus').append(card)
  })
  $('budget').textContent=`${state.attempts} / ${state.providerAttemptLimit} provider attempts used`
  $('ai-status').textContent=state.aiEnabled?'One AI request per pack. No automatic retries.':'AI connection is off. Evidence can be reviewed; no model requests will run.'
  $('generate').disabled=!state.aiEnabled||state.attempts>=5
  const selected=new Set(pendingRequest?JSON.parse(pendingRequest.signature):[...document.querySelectorAll('input[name=evidence]:checked')].map(node=>node.value))
  $('evidence').replaceChildren()
  state.evidence.forEach(item=>{
    const card=el('article',null,'evidence-card'),label=el('label',null,'check'),box=el('input')
    box.type='checkbox';box.name='evidence';box.value=item.id;box.checked=selected.size?selected.has(item.id):item.sourceKind==='owned_website'
    label.append(box,el('strong',item.title));card.append(label,el('p',item.body),el('p',`${item.sourceKind==='synthetic'?'Synthetic · not real demand':item.sourceKind==='owner_note'?'Owner observation · unverified':item.sourceKind==='licensed_research'?'Licensed research · US website audit':item.sourceKind==='licensed_context'?'Licensed context · US occupational tasks':'Owned website · product fact'} · ${item.observedAt.slice(0,10)}`,'source-kind'))
    if(item.provenance){card.append(el('p',item.provenance.limitations,'small'));const license=el('a',`Clikiti Research · ${item.provenance.license}`);license.href=item.provenance.licenseUrl;license.target='_blank';license.rel='noopener noreferrer';card.append(license,el('p','Published '+item.provenance.publishedAt.slice(0,10),'small'))}
    if(item.context){card.append(el('p',item.context.limitations,'small'));const license=el('a','O*NET® OnLine · CC BY 4.0');license.href=item.context.rightsUrl;license.target='_blank';license.rel='noopener noreferrer';card.append(license)}
    if(item.url){const a=el('a','View source');a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';card.append(a)}
    $('evidence').append(card)
  })
  const packs=Object.values(state.packs).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||(a.editorial?.day||0)-(b.editorial?.day||0))
  if(packs.length)$('packs').replaceChildren()
  packs.forEach(pack=>{
    const packTitle=pack.editorial?`Day ${pack.editorial.day} · ${pack.editorial.title}`:pack.opportunity?.title||'Campaign draft pack'
    const section=el('article',null,'pack');section.append(el('h3',packTitle),el('p',`${pack.createdAt.slice(0,16).replace('T',' ')} UTC · ${pack.synthetic?'Includes synthetic scenarios · ':''}Claims unverified · Review required`,'pack-meta'))
    if(pack.editorial)section.append(el('p','One-week editorial proposal · Facebook-first with optional channel adaptations. Day numbers suggest an order; no publication date is scheduled.','small'))
    if(pack.signalConnectionId)section.append(el('p','Official-source pilot · template-prepared from O*NET occupational context and owned product facts. No observed complaint or buying intent; review the source credits and claims.','small'))
    if(pack.qualityChecks)section.append(el('p','Practical tip, demo link and copy-pattern checks passed. These checks do not independently verify claims.','small'))
    pack.themes.forEach(theme=>{section.append(el('h3',theme.title),el('p',(theme.evidenceClass==='hypothetical'?'Hypothetical scenario · not observed demand: ':'Unverified interpretation: ')+theme.observation),el('p','Buyer hypothesis: '+theme.hypothesis));sources(section,theme.evidenceIds,pack.evidence)})
    pack.drafts.map((draft,index)=>({draft,index})).sort((a,b)=>(a.draft.channel==='facebook'?0:1)-(b.draft.channel==='facebook'?0:1)).forEach(({draft,index})=>{
      const card=el('section',null,'draft'),label=el('label',`${draft.channel} · ${draft.title}${draft.evidenceClass==='hypothetical'?' · Hypothetical only':''}`),textarea=el('textarea')
      textarea.id=`draft-${pack.id}-${index}`;label.htmlFor=textarea.id;textarea.value=draft.body;textarea.maxLength=1500
      const select=el('select');select.setAttribute('aria-label',`Review status for ${draft.channel}`)
      for(const value of ['draft','reviewed','rejected']){const option=el('option',value);option.value=value;option.selected=value===draft.status;select.append(option)}
      const save=el('button','Save review'),copy=el('button','Copy draft','secondary')
      save.type=copy.type='button'
      save.onclick=async()=>{save.disabled=true;try{await api('packs/'+pack.id,{version:pack.version,index,body:textarea.value,status:select.value});await load();message('Review saved. Content has not been published or sent.')}catch(error){message(error.message);save.disabled=false}}
      copy.onclick=async()=>{try{await navigator.clipboard.writeText(textarea.value+(pack.sourceCredits?.[index]?'\n\n'+pack.sourceCredits[index]:''));message('Draft copied with required research credits. Review every claim before using it.')}catch{message('Copy the draft and the source-credit line below it together.')}}
      card.append(label,textarea,select,save,document.createTextNode(' '),copy);sources(card,draft.evidenceIds,pack.evidence);if(draft.channel==='facebook')section.append(card);else{const other=el('details',null,'channel-details');other.append(el('summary','Adapt for '+draft.channel),card);section.append(other)}
      renderAICopies(card,pack,index,textarea)
      if(draft.visualBrief){card.append(el('h3','Visual brief · '+draft.visualBrief.format.replaceAll('_',' ')),el('p',draft.visualBrief.headline),el('p',draft.visualBrief.concept),el('p','Proposed alt text: '+draft.visualBrief.altText,'small'),el('p','Review the final image against this brief before using it.','small'))}
      if(pack.sourceCredits?.[index])card.append(el('p',pack.sourceCredits[index],'sources'))
      const content=pack.socialPackages?.[index]
      if(content){
        const social=el('section',null,'social-package');social.append(el('h3','Social package'),el('p','Topics: '+content.keywords.join(', '),'small'),el('p',content.hashtags.length?'Suggested hashtags: '+content.hashtags.join(' '):'No hashtags suggested for this Facebook draft.','small'),el('p',content.reachNotice,'small'))
        const copyCaption=el('button','Copy caption + hashtags','secondary'),copyAlt=el('button','Copy alt text','secondary');copyCaption.type=copyAlt.type='button'
        copyCaption.onclick=async()=>{if(textarea.value!==draft.body)return message('Save your draft changes before copying the social package.');try{await navigator.clipboard.writeText(content.caption);message('Caption, hashtags and source credits copied. Nothing was published.')}catch{message('Clipboard unavailable; use the saved caption and credits.')}}
        copyAlt.disabled=!content.altText;copyAlt.onclick=async()=>{try{await navigator.clipboard.writeText(current?.altText||content.altText);message('Alt text copied. Confirm it describes the final image.')}catch{message('Clipboard unavailable.')}}
        social.append(copyCaption,document.createTextNode(' '),copyAlt)
        const assets=Object.values(state.media?.assets||{}).filter(asset=>asset.packId===pack.id&&asset.index===index).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)),current=assets.find(asset=>asset.sourceHash===content.sourceHash)
        if(current){const img=el('img');img.src='/api/growth/images/'+current.id;img.alt=current.altText||content.altText;img.loading='lazy';social.append(img,el('p',`${current.provider==='synthetic_test'?'Synthetic test image':current.provider==='cloudflare_flux_schnell'?'Cloudflare background + Insights branding':'AI image'} · review required. Check spelling, claims, brand and alt text. Downloading does not publish.`,'small'));const download=el('a','Download image');download.href=img.src;download.download='ebenova-'+draft.channel+'-'+current.id+'.png';social.append(download)}
        else if(assets.length)social.append(el('p','A previous image belongs to an older draft. Review it against the current copy before reuse.','small'))
        const button=el('button',current?'Image already prepared':'Generate image');button.type='button';button.dataset.imageAction='true'
        button.disabled=!!current||!content.hasVisualBrief||!state.imageEnabled||(state.media?.attempts||0)>=state.imageAttemptLimit||Object.values(state.media?.runs||{}).some(run=>run.status==='running')
        button.onclick=async()=>{
          if(textarea.value!==draft.body)return message('Save your draft changes before generating its image.')
          const key=`growthImagePending-${pack.id}-${index}-${pack.version}`,requestId=sessionStorage.getItem(key)||crypto.randomUUID();sessionStorage.setItem(key,requestId)
          for(const node of document.querySelectorAll('[data-image-action]'))node.disabled=true
          message('Preparing one image proposal. No automatic retry or publishing.')
          try{await api('images/generate',{requestId,packId:pack.id,index,version:pack.version});sessionStorage.removeItem(key);await load();message('Image saved for review. Nothing was published or sent.')}catch(error){message(error.message);await load().catch(()=>{});if(['complete','failed','interrupted'].includes(state?.media?.runs?.[requestId]?.status))sessionStorage.removeItem(key)}
        }
        social.append(el('p',state.imageEnabled?`${state.media.attempts}/${state.imageAttemptLimit} image attempts used. Separate from text generation; request cap is not a dollar cap.`:`Live image generation is switched off · ${state.media.attempts}/${state.imageAttemptLimit} attempts used. Branded templates remain available.`,'small'),button);card.append(social)
        if(content.graphic){
          if(draft.channel==='facebook'&&state.scheduling){
            const schedule=el('button','Prepare approval preview · simulation','secondary');schedule.type='button';schedule.disabled=draft.status!=='reviewed'
            schedule.onclick=async()=>{if(textarea.value!==draft.body||select.value!==draft.status)return message('Save your review before preparing approval.');schedule.disabled=true;try{await api('facebook-simulation/prepare',{packId:pack.id,index,version:pack.version});await load();$('schedules').scrollIntoView({behavior:'smooth'});message('Exact preview saved. Approval and simulated scheduling are still required.')}catch(error){message(error.message);schedule.disabled=false}}
            social.append(el('p','For scheduling, save this Facebook draft as reviewed first. A clean branded template will be frozen with its caption and credits.','small'),schedule)
          }
          const preview=el('button','Preview branded template','secondary'),template=el('div');preview.type='button'
          preview.onclick=()=>{
            if(textarea.value!==draft.body)return message('Save your changes before previewing the template.')
            const img=el('img');img.src=`/api/growth/templates/${pack.id}/${index}/${content.sourceHash}`;img.alt=content.graphic.altText
            img.onerror=()=>{template.replaceChildren(el('p','Template could not load. Reload the saved draft and try again.','small'));preview.disabled=false}
            const download=el('a','Download template PNG');download.href=img.src;download.download='ebenova-template-'+draft.channel+'.png'
            const alt=el('button','Copy template alt text','secondary');alt.type='button';alt.onclick=async()=>{try{await navigator.clipboard.writeText(content.graphic.altText);message('Template alt text copied; check it against the graphic.')}catch{message('Clipboard unavailable.')}}
            template.replaceChildren(img,el('p','Template-only proposal · review required. No image API call or image quota used. Keep the source credits with its caption.','small'),download,document.createTextNode(' '),alt);preview.disabled=true
          }
          social.append(preview,template)
        }
      }
    })
    const brief=el('section',null,'draft');brief.append(el('h3','Website proposal · '+pack.websiteBrief.title),el('p',pack.websiteBrief.body));sources(brief,pack.websiteBrief.evidenceIds,pack.evidence);section.append(brief)
    if(pack.id===(showPackId||packs[0]?.id))$('packs').append(section)
    else{const history=el('details');history.append(el('summary',pack.editorial?packTitle:`Earlier pack · ${pack.opportunity?.title||pack.createdAt.slice(0,16).replace('T',' ')}`),section);$('packs').append(history)}
  })
  renderSchedules()
  $('audit').replaceChildren(...state.audit.slice(-25).reverse().map(event=>el('li',`${event.at} · ${event.type}${event.status?' · '+event.status:''}`)))
}
function renderAICopies(card,pack,index,originalEditor){
 const ledger=state.draftReview
 if(!ledger)return
 const panel=el('section',null,'ai-copy-panel'),runs=ledger.runs.filter(r=>r.snapshot.packId===pack.id&&r.snapshot.index===index),current=runs.find(r=>r.snapshot.version===pack.version)
 panel.append(el('h3','Create and check a revised draft'),el('p','Creates a separate copy using the saved text and cited sources. The check is advisory; you must review the exact copy. Originals stay in place.','small'))
 const busy=ledger.runs.some(r=>['drafting','checking'].includes(r.status)),button=el('button','Draft and check a copy','secondary')
 button.type='button';button.disabled=!ledger.enabled||ledger.attempts>=ledger.attemptLimit||busy||!!current
 const key='growthAICopy-'+pack.id+'-'+index+'-'+pack.version
 button.onclick=async()=>{
  if(originalEditor.value!==pack.drafts[index].body)return message('Save or discard your original edits before creating a copy.')
  const requestId=sessionStorage.getItem(key)||crypto.randomUUID();sessionStorage.setItem(key,requestId);button.disabled=true
  message('Preparing and checking a separate draft copy. You can refresh later; retries reuse the saved attempt.')
  try{await api('draft-reviews/start',{requestId,packId:pack.id,index,version:pack.version});await load();sessionStorage.removeItem(key);message('AI copy and advisory check saved. Human review is still required.')}
  catch(error){message(error.message);await load().catch(()=>{});if(state?.draftReview?.runs.some(r=>r.requestId===requestId&&!['drafting','checking'].includes(r.status)))sessionStorage.removeItem(key)}
 }
 panel.append(button,el('p',ledger.enabled?`${ledger.attempts}/${ledger.attemptLimit} copy runs used · checker budget US$${ledger.budgetUSD.toFixed(2)}. No automatic retries.`:'AI copies are disabled. Existing drafts and reviews remain available.','small'))
 if(busy){const refresh=el('button','Refresh AI copy status','secondary');refresh.type='button';refresh.onclick=()=>load().catch(error=>message(error.message));panel.append(refresh)}
 for(const run of [...runs].reverse()){
  const result=el('article',null,'ai-copy-result');result.append(el('span',run.status+' · '+run.humanStatus,'badge'),el('p',`Source version ${run.snapshot.version} · ${run.at.slice(0,16).replace('T',' ')} UTC`,'small'))
  if(run.stale)result.append(el('p','The source, evidence or demo link needs attention. This copy cannot receive a new review until the issue is resolved.','notice'))
  if(run.failureCode)result.append(el('p','The attempt stopped ('+run.failureCode.replaceAll('_',' ')+'). Its allowance is retained; there is no automatic retry.','notice'))
  if(run.copy){
   const text=el('textarea');text.value=run.copy.body;text.readOnly=true;text.rows=6;text.setAttribute('aria-label','Separate '+run.snapshot.channel+' AI draft copy');result.append(text,el('p',run.sourceCredits||'Sources are listed below.','sources'));sources(result,run.copy.evidenceIds,run.snapshot.evidence)
   const copy=el('button','Copy AI draft with credits','secondary');copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(run.copy.body+(run.sourceCredits?'\n\n'+run.sourceCredits:''));message('Copy copied. A model check is not permission to publish.')}catch{message('Copy the exact text and credits together.')}};result.append(copy)
  }
  if(run.check){
   result.append(el('h4',run.check.issues.length?'Check: wording needs attention':'Check: no material issues found'),el('p','This is an AI assessment, not independent fact verification. Human approval is required.','small'))
   for(const issue of run.check.issues){const item=el('div',null,'ai-copy-finding');item.append(el('strong',issue.severity+' · '+issue.category.replaceAll('_',' ')),el('blockquote',issue.quote),el('p',issue.reason));sources(item,issue.evidenceIds,run.snapshot.evidence);result.append(item)}
   for(const suggestion of run.check.optionalSuggestions)result.append(el('p','Optional wording suggestion: '+suggestion,'small'))
  }
  if(run.status==='complete'&&!run.stale&&run.check?.humanApprovalRequired){
   const form=el('form'),status=el('select'),notes=el('textarea'),ack=el('input'),ackLabel=el('label',null,'check'),save=el('button','Save human review')
   status.setAttribute('aria-label','Human decision for AI copy');for(const value of ['reviewed','rejected']){const opt=el('option',value==='reviewed'?'Reviewed by me':'Reject this copy');opt.value=value;opt.selected=value===run.humanStatus;status.append(opt)}
   notes.required=true;notes.minLength=8;notes.maxLength=1000;notes.rows=2;notes.placeholder='What did you verify or decide about the warnings?';notes.setAttribute('aria-label','Human review notes');notes.value=run.humanReview?.notes||''
   ack.type='checkbox';ack.required=true;ackLabel.append(ack,document.createTextNode('I checked the exact copy, its sources and any warnings. This review does not publish or schedule it.'))
   form.append(status,notes,ackLabel,save);form.onsubmit=async event=>{event.preventDefault();save.disabled=true;try{await api('draft-reviews/review',{id:run.id,version:run.version,status:status.value,acknowledge:ack.checked,notes:notes.value});await load();message('Your review is saved. Publishing remains disabled.')}catch(error){message(error.message);save.disabled=false}};result.append(form)
  }
  panel.append(result)
 }
 card.append(panel)
}
function renderTracking(){
 const ledger=state.outcomeTracking,root=$('tracking-content');$('tracking-desk').hidden=!ledger;root.replaceChildren()
 if(!ledger)return
 const verified=state.frontDeskResults
 if(verified?.mode==='internal_live_results'){
  const card=el('article',null,'buyer-card');card.append(el('h3','Verified Front Desk checkouts'),el('p','Live receiver configured for the internal Ebenova workspace.','small'),el('p','Verified paid checkouts: '+verified.live.payments),el('p','These results are separate from the rehearsal below. Revenue and campaign attribution are not linked.','small'));root.append(card)
 }
 root.append(el('p',ledger.notice,'small'))
 const form=el('form'),select=el('select'),label=el('label','Approved internal draft to rehearse'),ack=el('input'),ackLabel=el('label',null,'check'),create=el('button','Prepare synthetic campaign')
 select.setAttribute('aria-label','Approved internal draft to rehearse')
 for(const p of ledger.approvedProposals){const option=el('option',p.title);option.value=p.sourceHash;select.append(option)}
 label.append(select);ack.type='checkbox';ack.required=true;ackLabel.append(ack,document.createTextNode('Use this exact draft for a synthetic tracking rehearsal only. Publishing approval is separate.'))
 form.append(label,ackLabel,create)
 const available=()=>{create.disabled=ledger.campaigns.some(c=>c.snapshot.sourceHash===select.value);create.textContent=create.disabled?'Rehearsal campaign already prepared':'Prepare synthetic campaign'}
 select.onchange=available;available()
 form.onsubmit=async event=>{
  event.preventDefault();const proposal=ledger.approvedProposals.find(p=>p.sourceHash===select.value),key='growthTrackingCreate-'+proposal.sourceHash,requestId=sessionStorage.getItem(key)||crypto.randomUUID();sessionStorage.setItem(key,requestId);create.disabled=true
  try{await api('tracking/create',{requestId,profileId:'ebenova',proposalIndex:proposal.index,sourceHash:proposal.sourceHash,acknowledge:ack.checked});sessionStorage.removeItem(key);await load();message('Synthetic campaign reference saved. No post, message or call was made.')}catch(error){message(error.message);available()}
 };root.append(form)
 const labels={interest_reported:'Interest reported',enquiry_received:'Enquiry received',demo_requested:'Demo requested',signup_created:'Signup created',payment_succeeded:'Payment succeeded',activation_completed:'Receptionist activated',appointment_confirmed:'Appointment confirmed',work_completed:'Work completed'}
 for(const c of ledger.campaigns){
  const card=el('article',null,'buyer-card');card.append(el('span','Synthetic only · not real results','badge'),el('h3',c.snapshot.title),el('p','Campaign reference: '+c.id,'small'))
  const preview=el('details');preview.append(el('summary','Exact approved draft snapshot'),el('p',c.snapshot.caption));card.append(preview)
  const counts=el('dl',null,'tracking-counts');for(const [type,label]of Object.entries(labels))counts.append(el('dt',label+' · synthetic journeys'),el('dd',String(c.synthetic.stages[type])))
  card.append(counts,el('p',`Synthetic gross receipts: CA$${(c.synthetic.grossMinor.CAD/100).toFixed(2)} · US$${(c.synthetic.grossMinor.USD/100).toFixed(2)}. These are fixture amounts, not revenue.`,'small'))
  const check=el('input'),checkLabel=el('label',null,'check'),run=el('button',c.synthetic.events?'Replay synthetic journey · check duplicates':'Run synthetic journey');check.type='checkbox';checkLabel.append(check,document.createTextNode('Run fixed synthetic events only; make no provider calls or real business changes.'));run.type='button';run.disabled=true;check.onchange=()=>{run.disabled=!check.checked}
  run.onclick=async()=>{run.disabled=true;try{await api('tracking/rehearse',{id:c.id,acknowledge:check.checked});await load();message('Synthetic journey recorded. Replays reuse existing events and do not change verified Front Desk checkouts.')}catch(error){message(error.message);run.disabled=!check.checked}};card.append(checkLabel,run);root.append(card)
 }
}
function renderProfiles(){
 const root=$('profile-content'),selector=$('profile-selector'),profile=currentProfile
 $('profile-desk').hidden=!state.campaignProfiles
 if(profileDirty&&profile&&root.dataset.profileId===profile.id)return
 root.replaceChildren();selector.replaceChildren()
 if(!profile)return
 root.dataset.profileId=profile.id
 for(const meta of state.campaignProfiles){const option=el('option',meta.name);option.value=meta.id;option.selected=meta.id===profile.id;selector.append(option)}
 selector.onchange=async()=>{
  if(profileDirty){selector.value=profile.id;return message('Save or discard your draft profile edits before switching businesses.')}
  selector.disabled=true
  try{currentProfile=await api('campaign-profiles/'+selector.value);renderProfiles()}catch(error){selector.value=profile.id;message(error.message)}finally{selector.disabled=false}
 }
 root.append(el('h3',profile.name),el('p','Owner confirmation pending · all proposals require human review.','notice'),el('p','Confirm services, area, claims, official link and owner permission before using any campaign. Placeholders are not verified business facts.','small'),el('p','Public website snapshot: '+profile.source.url+' · observed '+profile.source.observedOn+'. '+profile.source.notice,'small'))
 const details=el('details');details.append(el('summary','Edit draft offer and audience'))
 const form=el('form'),inputs={}
 for(const [key,label,max]of [['offer','Proposed offer or service',120],['audience','Intended customer audience',120],['area','Service area',80],['claims','Factual claims proposed for owner review',180],['restrictions','Restrictions and promises to avoid',180],['ctaUrl','Official enquiry link · optional, unverified',250]]){
  const input=el(key==='claims'||key==='restrictions'?'textarea':'input'),fieldLabel=el('label',label);input.setAttribute('aria-label',label);input.value=profile.fields[key];input.maxLength=max;input.required=key!=='ctaUrl';input.minLength=key==='area'?2:8;if(key==='ctaUrl'){input.type='url';input.minLength=0}fieldLabel.append(input);inputs[key]=input;form.append(fieldLabel)
 }
 const notes=el('textarea'),ack=el('input'),ackLabel=el('label',null,'check'),save=el('button','Save draft profile'),discard=el('button','Discard unsaved profile edits','secondary')
 notes.required=true;notes.minLength=8;notes.maxLength=300;notes.placeholder='Explain what is proposed and what still needs owner confirmation.';notes.setAttribute('aria-label','Profile preparation notes');ack.type='checkbox';ack.required=true;ackLabel.append(ack,document.createTextNode('I checked for private data and understand this remains a proposal requiring owner permission and final content review.'))
 discard.type='button';discard.onclick=()=>{profileDirty=false;renderProfiles();message('Unsaved profile edits discarded.')}
 form.append(notes,el('p','Use public business facts only. Exclude customer information, contact details and performance guarantees. Saving does not establish owner approval.','small'),ackLabel,save,document.createTextNode(' '),discard)
 form.oninput=()=>{profileDirty=true;sessionStorage.removeItem('growthProfileRequest-'+profile.id)}
 form.onsubmit=async event=>{
  event.preventDefault();save.disabled=selector.disabled=true;const key='growthProfileRequest-'+profile.id,requestId=sessionStorage.getItem(key)||crypto.randomUUID();sessionStorage.setItem(key,requestId)
  try{await api('campaign-profiles/save',{profileId:profile.id,version:profile.version,requestId,fields:Object.fromEntries(Object.entries(inputs).map(([key,input])=>[key,input.value])),notes:notes.value,acknowledge:ack.checked});sessionStorage.removeItem(key);profileDirty=false;await load();selector.disabled=false;message('Draft profile saved. Owner confirmation and final content approval remain required. Nothing was published.')}catch(error){message(error.message);save.disabled=selector.disabled=false}
 }
 details.append(form);root.append(details)
 for(const proposal of profile.proposals){const card=el('article',null,'buyer-card'),caption=el('textarea');caption.readOnly=true;caption.value=proposal.caption;caption.rows=5;caption.setAttribute('aria-label',profile.name+' · '+proposal.title);card.append(el('span','Draft proposal · not approved','badge'),el('h4',proposal.title),caption,el('p','Visual proposal: '+proposal.visualBrief),el('p',proposal.altText,'small'),el('p',proposal.notice,'small'));root.append(card)}
 const steps=el('ol');profile.nextSteps.forEach(step=>steps.append(el('li',step)));root.append(steps,el('p',profile.measurementNotice,'notice'))
}
function renderBuyers(){
 const root=$('buyer-items'),ledger=state.buyerConversations
 $('buyer-desk').hidden=!ledger
 root.replaceChildren()
 if(!ledger)return
 $('buyer-summary').textContent=`${ledger.items.length}/30 briefs · ${ledger.summary.synthetic} synthetic · ${ledger.summary.realInterested} real interest reports · ${ledger.summary.reportedMeetings} reported meetings. No verified sales or revenue attribution.`
 if(!ledger.items.length)root.append(el('p','Start with a synthetic question to rehearse. Your original posts and model budgets stay in place.','small'))
 const labels={researching:'Researching · no interest recorded',interested:'Affirmative interest reported',demo_shared:'Demo shared · manually reported',meeting_booked:'Meeting booked · manually reported',not_now:'Paused · no follow-up',opted_out:'Opted out · do not contact'}
 const options={researching:['researching','interested','not_now','opted_out'],interested:['interested','demo_shared','not_now','opted_out'],demo_shared:['demo_shared','meeting_booked','not_now','opted_out'],meeting_booked:['meeting_booked','not_now','opted_out'],not_now:['interested','opted_out'],opted_out:[]}
 for(const item of ledger.items){
  const card=el('article',null,'buyer-card');card.append(el('h3',item.label),el('span',labels[item.status],'badge'),el('p',item.outcomeNotice,'notice'),el('p',item.problemHypothesis),el('p',item.nextStep))
  if(item.nextFollowUp)card.append(el('p','Next follow-up review: '+item.nextFollowUp+' · review date only; no scheduled message.','small'))
  for(const [title,body]of [['Interest-first opener',item.opener],['Demo reply · interest recorded',item.demoReply]])if(body){const label=el('label',title),draft=el('textarea');draft.readOnly=true;draft.value=body;draft.rows=4;draft.setAttribute('aria-label',title);label.append(draft);card.append(label)}
  if(!item.demoReply&&!['not_now','opted_out'].includes(item.status))card.append(el('p','Demo reply is held until you record an affirmative response. You do not need to build a custom demo first.','small'))
  const content=el('details');content.append(el('summary','Question → research → FAQ / SEO outline'),el('h4',item.contentBrief.title),el('p',item.contentBrief.notice,'small'))
  const questions=el('ul'),outline=el('ol');item.contentBrief.researchQuestions.forEach(q=>questions.append(el('li',q)));item.contentBrief.outline.forEach(q=>outline.append(el('li',q)));content.append(questions,outline);card.append(content)
  if(options[item.status].length){
   const form=el('form'),select=el('select'),notes=el('textarea'),date=el('input'),ack=el('input'),check=el('label',null,'check'),save=el('button','Record next step')
   select.setAttribute('aria-label','Reported conversation status');for(const value of options[item.status]){const option=el('option',labels[value]);option.value=value;select.append(option)}
   notes.required=true;notes.minLength=8;notes.maxLength=400;notes.rows=2;notes.placeholder='Record the anonymized response or agreed next step.';notes.setAttribute('aria-label','Outcome notes')
   date.type='date';date.value=item.nextFollowUp||'';date.setAttribute('aria-label','Next follow-up review date')
   const dateLabel=el('label','Next follow-up review date · optional');dateLabel.append(date)
   select.onchange=()=>{date.disabled=['not_now','opted_out'].includes(select.value);if(date.disabled)date.value=''}
   ack.type='checkbox';ack.required=true;check.append(ack,document.createTextNode('I confirm this observation or synthetic rehearsal. This record does not send or approve publication.'))
   form.append(select,notes,dateLabel,check,save);form.onsubmit=async event=>{event.preventDefault();save.disabled=true;try{await api('buyers/update',{id:item.id,version:item.version,status:select.value,notes:notes.value,acknowledge:ack.checked,nextFollowUp:date.value||null});await load();message('Next step recorded. No message was sent or scheduled.')}catch(error){message(error.message);save.disabled=false}};card.append(form)
  }
  root.append(card)
 }
}
function renderReadiness(){
 const root=$('readiness'),r=state.readiness
 root.replaceChildren()
 if(!r)return
 root.append(el('h2','Your campaign, at a glance'))
 const grid=el('div',null,'readiness-grid')
 const items=[['Evidence',`${r.sources.current} current source items`,r.sources.detail],['Content',`${r.content.reviewedFacebookDrafts} reviewed of ${r.content.facebookDrafts} Facebook drafts`,'Review the exact wording and image before approval.'],['Rehearsal',`${r.rehearsal.currentVerified} current verified · ${r.rehearsal.simulations} saved simulations`,r.rehearsal.detail],['Live publishing','Blocked · nothing will be published',r.publishing.detail]]
 items.forEach(([title,value,detail],i)=>{const card=el('div',null,'readiness-item'+(i===3?' blocked':''));card.append(el('h3',title),el('strong',value),el('p',detail));grid.append(card)})
 const next=el('div',null,'readiness-next'),link=el('a',r.nextStep.label);link.href='#'+r.nextStep.target
 next.append(el('span','Next step'),link);root.append(grid,next)
 const demo=el('a','Open the tracked Front Desk demo');demo.href=r.pilot.demoLink;demo.target='_blank';demo.rel='noopener noreferrer'
 $('pilot-link').replaceChildren(demo);$('pilot-measurement').textContent=r.pilot.detail
}
function renderSchedules(){
 const root=$('schedules');root.replaceChildren()
 const jobs=state.scheduling?.jobs||[]
 if(!jobs.length)root.append(el('p','No schedules yet. Save a Facebook draft as reviewed, then prepare its approval preview.'))
 for(const j of [...jobs].reverse()){
  const card=el('article',null,'schedule-card'),content=el('div'),img=el('img');img.src='/api/growth/facebook-simulation/images/'+j.id;img.alt=j.altText;img.loading='lazy'
  content.append(el('span',j.status.replaceAll('_',' ')+' · SIMULATED','badge'),el('h3',j.page.name),el('p','Fixed Page ID: '+j.page.id,'small'),el('p',j.caption,'exact-caption'),el('p','Alt text: '+j.altText,'small'),el('p','Snapshot: '+j.snapshotHash.slice(0,16)+' · revision '+j.revision,'small'))
  if(j.approval)content.append(el('p','Approved for '+new Date(j.approval.scheduledFor).toLocaleString()+' ('+Intl.DateTimeFormat().resolvedOptions().timeZone+')'),el('p',j.approval.scheduledFor+' UTC timestamp · exact content locked','small'))
  if(j.lastError)content.append(el('p',j.lastError,'notice'))
  if(j.verifiedAt)content.append(el('p','Simulator readback verified: '+j.verifiedAt,'small'))
  const act=(text,action,extra={})=>{const b=el('button',text,'secondary');b.type='button';b.onclick=async()=>{b.disabled=true;try{await api('facebook-simulation/'+action,{id:j.id,revision:j.revision,...extra});await load();message('Simulation updated. No live post, message or ad was created.')}catch(error){message(error.message);await load().catch(()=>{})}};content.append(b,document.createTextNode(' '));return b}
  if(j.status==='awaiting_approval'){
   const form=el('form'),label=el('label','Schedule in your local timezone: '+Intl.DateTimeFormat().resolvedOptions().timeZone),time=el('input'),confirm=el('p','','small'),checkLabel=el('label',null,'check'),check=el('input'),submit=el('button','Approve exact preview · simulation')
   time.type='datetime-local';time.required=true;time.id='schedule-time-'+j.id;label.htmlFor=time.id
   const local=new Date(Date.now()+3600000);local.setMinutes(local.getMinutes()-local.getTimezoneOffset());time.value=local.toISOString().slice(0,16)
   const update=()=>{const d=new Date(time.value);confirm.textContent=Number.isFinite(d.getTime())?'UTC confirmation: '+d.toISOString():'Choose a valid date and time.'};time.onchange=update;update()
   check.type='checkbox';check.required=true;checkLabel.append(check,document.createTextNode('I reviewed the exact image, caption, credits, claims, rights and time above. Approve this simulation only.'))
   form.append(label,time,confirm,el('p','Choose 10 minutes–30 days ahead. Editing the source requires fresh approval.','small'),checkLabel,submit)
   form.onsubmit=async event=>{event.preventDefault();submit.disabled=true;try{await api('facebook-simulation/approve',{id:j.id,revision:j.revision,scheduledFor:new Date(time.value).toISOString(),acknowledge:check.checked});await load();message('Exact preview approved for a simulated schedule. Nothing was sent to Facebook.')}catch(error){message(error.message);submit.disabled=false}}
   content.append(form)
  }
  if(j.status==='approved'){
   act('Simulate successful scheduling','dispatch')
   act('Simulate timeout after acceptance','dispatch',{scenario:'timeout_after_accept'})
   act('Simulate rejection','dispatch',{scenario:'reject'})
  }
  if(['scheduled','uncertain','published_simulated'].includes(j.status))act('Reconcile simulated response','reconcile')
  if(j.status==='scheduled')act('Simulate scheduled-time event','simulateDue')
  if(['awaiting_approval','approved','scheduled'].includes(j.status))act('Cancel simulation','cancel')
  card.append(img,content);root.append(card)
 }
}
$('login-form').onsubmit=async event=>{event.preventDefault();try{const result=await api('login',{[document.body.dataset.loginMode==='insights'?'apiKey':'password']:$('password').value});csrf=result.csrf;$('password').value='';await load();message('Internal growth workspace opened.')}catch(error){message(error.message)}}
$('logout').onclick=async()=>{try{await api('logout',{});location.reload()}catch(error){message(error.message)}}
async function discoverSource(source){
  const key='growthDiscoveryPending-'+source,requestId=sessionStorage.getItem(key)||crypto.randomUUID()
  sessionStorage.setItem(key,requestId);$('discover').disabled=$('discover-context').disabled=true
  message('Checking a reviewed public source. No AI request, publishing or outreach is involved.')
  try{const result=await api('discover',{requestId,source});sessionStorage.removeItem(key);await load();message(`${result.added} new findings saved. Your top opportunities are ready to review.`)}catch(error){message(error.message);await load().catch(()=>{});if(['complete','failed','interrupted'].includes(state?.discovery?.runs?.[requestId]?.status))sessionStorage.removeItem(key)}
}
$('discover').onclick=()=>discoverSource('clikiti-salons-2026-q4')
$('discover-context').onclick=()=>discoverSource('onet-salon-tasks-2026')
$('signal-connect').onclick=async()=>{
  if(state.signalConnection?.status==='complete'){showPackId=state.signalConnection.packId;render();$('packs').scrollIntoView({behavior:'smooth'});return}
  const key='growthOnetConnection',requestId=sessionStorage.getItem(key)||crypto.randomUUID();sessionStorage.setItem(key,requestId);$('signal-connect').disabled=true
  message('Checking the fixed official source and preparing one credited draft pack. No publishing or provider generation.')
  try{const result=await api('signals/onet/connect',{requestId});showPackId=result.packId;await load();$('packs').scrollIntoView({behavior:'smooth'});message('Source-linked drafts ready for review. Existing seven-day content was not changed.')}catch(error){message(error.message);await load().catch(()=>{})}
}
$('generate-form').onsubmit=async event=>{
  event.preventDefault();const ids=[...document.querySelectorAll('input[name=evidence]:checked')].map(node=>node.value)
  if(!ids.length)return message('Select at least one evidence item.')
  await prepare(ids)
}
async function prepare(ids,opportunityId){
  const signature=JSON.stringify(ids.sort())
  if(!pendingRequest||pendingRequest.signature!==signature||pendingRequest.opportunityId!==opportunityId)pendingRequest={signature,id:crypto.randomUUID(),...(opportunityId?{opportunityId}:{})}
  sessionStorage.setItem('growthPending',JSON.stringify(pendingRequest))
  $('generate').disabled=true;message('Preparing a source-linked draft pack. Nothing will be sent or published.')
  try{const pack=await api('generate',{requestId:pendingRequest.id,evidenceIds:ids,...(opportunityId?{opportunityId}:{})});showPackId=pack.id;pendingRequest=null;sessionStorage.removeItem('growthPending');await load();$('packs').scrollIntoView({behavior:'smooth'});message('Draft pack ready. Review the sources, wording and every claim.')}catch(error){
    message(error.message);await load().catch(()=>{})
    const outcome=state?.requests?.[pendingRequest?.id]
    if(outcome&&['complete','failed','interrupted'].includes(outcome.status)){pendingRequest=null;sessionStorage.removeItem('growthPending')}
  }
}
$('note-form').onsubmit=async event=>{event.preventDefault();try{
  await api('evidence',{id:'note-'+crypto.randomUUID(),title:$('note-title').value,body:$('note-body').value,sourceKind:$('note-kind').value,observedAt:new Date().toISOString(),rightsConfirmed:$('note-rights').checked})
  $('note-form').reset();await load();message('Evidence note saved. It is not independently verified.')
}catch(error){message(error.message)}}
$('buyer-form').addEventListener('input',()=>sessionStorage.removeItem('growthBuyerRequest'))
$('buyer-form').onsubmit=async event=>{
 event.preventDefault();const button=event.currentTarget.querySelector('button'),key='growthBuyerRequest',requestId=sessionStorage.getItem(key)||crypto.randomUUID();sessionStorage.setItem(key,requestId);button.disabled=true
 try{await api('buyers/create',{requestId,label:$('buyer-label').value,businessType:$('buyer-type').value,topic:$('buyer-topic').value,question:$('buyer-question').value,sourceKind:$('buyer-source').value,acknowledge:$('buyer-rights').checked});sessionStorage.removeItem(key);$('buyer-form').reset();await load();message('Conversation brief saved for review. No model request, demo build or outreach was made.')}catch(error){message(error.message)}finally{button.disabled=false}
}
load().catch(()=>{})
