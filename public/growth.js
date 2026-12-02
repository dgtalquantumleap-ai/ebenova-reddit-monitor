let state,csrf='',pendingRequest=JSON.parse(sessionStorage.getItem('growthPending')||'null')
const $=id=>document.getElementById(id)
const el=(tag,text,className)=>{const node=document.createElement(tag);if(text)node.textContent=text;if(className)node.className=className;return node}
function message(text){$('message').textContent=text}
async function api(path,body){
  const response=await fetch('/api/growth/'+path,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json',...(csrf?{'x-csrf-token':csrf}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})})
  const data=await response.json()
  if(!response.ok){if(response.status===401){$('desk').hidden=true;$('login').hidden=false;$('logout').hidden=true}throw new Error(data.error||'Request failed')}
  return data
}
async function load(){state=await api('state');csrf=state.csrf;$('login').hidden=true;$('desk').hidden=false;$('logout').hidden=false;render()}
function sources(parent,ids,evidence){
  const p=el('p','Sources: '+ids.map(id=>evidence.find(item=>item.id===id)?.title||id).join('; '),'sources');parent.append(p)
}
function render(){
  $('budget').textContent=`${state.attempts} / ${state.providerAttemptLimit} provider attempts used`
  $('ai-status').textContent=state.aiEnabled?'One AI request per pack. No automatic retries.':'AI connection is off. Evidence can be reviewed; no model requests will run.'
  $('generate').disabled=!state.aiEnabled||state.attempts>=5
  const selected=new Set(pendingRequest?JSON.parse(pendingRequest.signature):[...document.querySelectorAll('input[name=evidence]:checked')].map(node=>node.value))
  $('evidence').replaceChildren()
  state.evidence.forEach(item=>{
    const card=el('article',null,'evidence-card'),label=el('label',null,'check'),box=el('input')
    box.type='checkbox';box.name='evidence';box.value=item.id;box.checked=selected.size?selected.has(item.id):item.sourceKind==='owned_website'
    label.append(box,el('strong',item.title));card.append(label,el('p',item.body),el('p',`${item.sourceKind==='synthetic'?'Synthetic · not real demand':item.sourceKind==='owner_note'?'Owner observation · unverified':'Owned website · product fact'} · ${item.observedAt.slice(0,10)}`,'source-kind'))
    if(item.url){const a=el('a','View source');a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';card.append(a)}
    $('evidence').append(card)
  })
  const packs=Object.values(state.packs).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))
  if(packs.length)$('packs').replaceChildren()
  packs.forEach(pack=>{
    const section=el('article',null,'pack');section.append(el('h3','Campaign draft pack'),el('p',`${pack.createdAt.slice(0,16).replace('T',' ')} UTC · ${pack.model} · ${pack.synthetic?'Includes synthetic scenarios · ':''}Claims unverified · Review required`,'pack-meta'))
    pack.themes.forEach(theme=>{section.append(el('h3',theme.title),el('p',(theme.evidenceClass==='hypothetical'?'Hypothetical scenario · not observed demand: ':'Unverified AI interpretation: ')+theme.observation),el('p','Buyer hypothesis: '+theme.hypothesis));sources(section,theme.evidenceIds,pack.evidence)})
    pack.drafts.forEach((draft,index)=>{
      const card=el('section',null,'draft'),label=el('label',`${draft.channel} · ${draft.title}${draft.evidenceClass==='hypothetical'?' · Hypothetical only':''}`),textarea=el('textarea')
      textarea.id=`draft-${pack.id}-${index}`;label.htmlFor=textarea.id;textarea.value=draft.body;textarea.maxLength=1500
      const select=el('select');select.setAttribute('aria-label',`Review status for ${draft.channel}`)
      for(const value of ['draft','reviewed','rejected']){const option=el('option',value);option.value=value;option.selected=value===draft.status;select.append(option)}
      const save=el('button','Save review'),copy=el('button','Copy draft','secondary')
      save.type=copy.type='button'
      save.onclick=async()=>{save.disabled=true;try{await api('packs/'+pack.id,{version:pack.version,index,body:textarea.value,status:select.value});await load();message('Review saved. Content has not been published or sent.')}catch(error){message(error.message);save.disabled=false}}
      copy.onclick=async()=>{try{await navigator.clipboard.writeText(textarea.value);message('Draft copied. Check every claim before using it.')}catch{message('Select the draft text and copy it manually.')}}
      card.append(label,textarea,select,save,document.createTextNode(' '),copy);sources(card,draft.evidenceIds,pack.evidence);section.append(card)
    })
    const brief=el('section',null,'draft');brief.append(el('h3','Website proposal · '+pack.websiteBrief.title),el('p',pack.websiteBrief.body));sources(brief,pack.websiteBrief.evidenceIds,pack.evidence);section.append(brief);$('packs').append(section)
  })
  $('audit').replaceChildren(...state.audit.slice(-25).reverse().map(event=>el('li',`${event.at} · ${event.type}${event.status?' · '+event.status:''}`)))
}
$('login-form').onsubmit=async event=>{event.preventDefault();try{const result=await api('login',{password:$('password').value});csrf=result.csrf;$('password').value='';await load();message('Internal staging workspace opened.')}catch(error){message(error.message)}}
$('logout').onclick=async()=>{try{await api('logout',{});location.reload()}catch(error){message(error.message)}}
$('generate-form').onsubmit=async event=>{
  event.preventDefault();const ids=[...document.querySelectorAll('input[name=evidence]:checked')].map(node=>node.value)
  if(!ids.length)return message('Select at least one evidence item.')
  const signature=JSON.stringify(ids.sort())
  if(!pendingRequest||pendingRequest.signature!==signature)pendingRequest={signature,id:crypto.randomUUID()}
  sessionStorage.setItem('growthPending',JSON.stringify(pendingRequest))
  $('generate').disabled=true;message('Preparing a source-linked draft pack. Nothing will be sent or published.')
  try{await api('generate',{requestId:pendingRequest.id,evidenceIds:ids});pendingRequest=null;sessionStorage.removeItem('growthPending');await load();message('Draft pack ready. Review the sources, wording and every claim.')}catch(error){
    message(error.message);await load().catch(()=>{})
    const outcome=state?.requests?.[pendingRequest?.id]
    if(outcome&&['complete','failed','interrupted'].includes(outcome.status)){pendingRequest=null;sessionStorage.removeItem('growthPending')}
  }
}
$('note-form').onsubmit=async event=>{event.preventDefault();try{
  await api('evidence',{id:'note-'+crypto.randomUUID(),title:$('note-title').value,body:$('note-body').value,sourceKind:$('note-kind').value,observedAt:new Date().toISOString(),rightsConfirmed:$('note-rights').checked})
  $('note-form').reset();await load();message('Evidence note saved. It is not independently verified.')
}catch(error){message(error.message)}}
load().catch(()=>{})
