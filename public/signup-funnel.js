// Staging diagnostics only. No analytics cookie, provider, email or polling transport.
(()=>{
 const root=document.getElementById('signup-funnel'),status=document.getElementById('funnel-message'),content=document.getElementById('funnel-content'),form=document.getElementById('funnel-form'),button=document.getElementById('funnel-run')
 let csrf='',busy=false,pending,version=0
 const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n}
 async function request(path,body){const r=await fetch('/api/growth/signup-funnel/'+path,{method:body?'POST':'GET',headers:{'content-type':'application/json','x-csrf-token':csrf},...(body?{body:JSON.stringify(body)}:{})});const data=await r.json();if(!r.ok)throw Error(data.error||'Funnel unavailable');return data}
 function render(data){
  content.replaceChildren()
  for(const market of ['CA','US']){const card=node('article'),counts=node('dl');card.className='funnel-market';card.append(node('h3',market==='CA'?'Canada · synthetic':'United States · synthetic'))
   for(const [key,label]of Object.entries({visits:'Visits',signupClicks:'Signup clicks',signupStarts:'Signup starts',accounts:'Accounts created',payments:'Simulated payments',activations:'Simulated activations',errors:'Journeys with errors'}))counts.append(node('dt',label),node('dd',String(data.markets[market][key])))
   const d=data.dropoff[market];card.append(counts,node('p',`${d.notStarted} observed visits without signup start · ${d.notPaid} accounts without payment · ${d.notActivated} payments without activation. These are missing observations, not proof of abandonment.`));content.append(card)
  }
  const feed=node('div');feed.className='funnel-alerts';feed.append(node('h3','Event-driven staging alerts'))
  if(!data.alerts.length)feed.append(node('p','No staging alerts yet. Run a fictional journey below.'))
  for(const alert of data.alerts.slice(-12).reverse())feed.append(node('p',`${alert.market} · ${alert.kind} · ${alert.stage.replaceAll('_',' ')} · ${alert.at} · simulated, no email sent`))
  feed.append(node('p',`${data.remainingRehearsals} test journeys remaining. Real website traffic and email alerts are not connected.`));content.append(feed)
 }
 async function refresh(){const epoch=++version;try{const data=await request('state');if(epoch===version)render(data)}catch(e){if(epoch===version)status.textContent=e.message}}
 document.addEventListener('growth-state-loaded',event=>{csrf=event.detail.csrf;root.hidden=!event.detail.signupFunnelEnabled;if(!root.hidden)refresh()})
 document.getElementById('funnel-refresh').onclick=refresh
 document.getElementById('logout').addEventListener('click',()=>{version++;root.hidden=true;content.replaceChildren();csrf='';pending=null})
 form.onsubmit=async event=>{
  event.preventDefault();if(busy)return
  const market=document.getElementById('funnel-market').value,scenario=document.getElementById('funnel-scenario').value,acknowledge=document.getElementById('funnel-ack').checked
  if(!acknowledge){status.textContent='Confirm the synthetic-only test before continuing.';return}
  if(!pending||pending.market!==market||pending.scenario!==scenario)pending={requestId:crypto.randomUUID(),market,scenario,acknowledge:true}
  busy=true;button.disabled=true;status.textContent='Recording a fictional journey. No charge, number or email will be created.'
  try{await request('rehearse',pending);pending=null;await refresh();status.textContent='Staging journey recorded. Alerts appear once; original drafts and live results are unchanged.'}catch(e){status.textContent=e.message+' Retry reuses this request.'}finally{busy=false;button.disabled=false}
 }
})()
