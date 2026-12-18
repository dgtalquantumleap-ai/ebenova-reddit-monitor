(()=>{
 let root,stop='',csrf='',generation=0;
 const prefix='#stop-funnel-alerts=';
 if(location.hash.startsWith(prefix)){const v=location.hash.slice(prefix.length);if(/^[a-f0-9]{64}$/.test(v))stop=v;history.replaceState(null,'',location.pathname+location.search)}
 const element=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n};
 const names={signup_clicked:'Signup link clicked',signup_started:'Started filling signup form',validation_failed:'Form validation failed',signup_created:'Account created'};
 const sources={website:'Website · signup destination not observed',canada:'Canadian signup service',us:'U.S. signup service'};
 function renderAttention(state){
  const view=state.attention;if(!view)return;
  const panel=element('section'),heading=element('h3','Needs attention'),feedback=element('p'),refresh=element('button','Refresh signup status');
  panel.className='funnel-attention';panel.setAttribute('aria-label','Needs attention');feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');refresh.type='button';
  panel.append(heading,feedback,refresh);root.append(panel);
  if(state.attentionVerification){
   const receipt=state.attentionVerification,text={waiting:'Waiting for the next signup event. Verification runs on arrival; no polling or email.',verified:'Signup completion verified in the recorded journey. Its matching attention issue is cleared.',linkage_limited:'An account was recorded, but earlier signup steps could not be linked. Full journey verification remains unproven.',expired:'The verification window has expired. Historical raw details are not retained beyond seven days.',recovery_limited:'Verification is limited after recovery; no success is claimed.',unavailable:'Signup verification is unavailable; this is not an all-clear.'};
   panel.append(element('p',text[receipt.status]||text.unavailable));
   if(receipt.observedAt)panel.append(element('p',`Signup observed: ${new Date(receipt.observedAt).toLocaleString()}. ${receipt.source==='canada'?'Canadian':'U.S.'} signup service. This verifies recorded telemetry, not payment or activation.`));
  }
  const retry=()=>{refresh.disabled=false;refresh.textContent='Refresh signup status'};
  refresh.onclick=async()=>{
   const current=generation;refresh.disabled=true;refresh.textContent='Checking signup status…';feedback.textContent='Checking the latest recorded steps. No email will be sent.';
   try{
    const r=await fetch('/api/growth/funnel-production/state',{headers:{accept:'application/json'},cache:'no-store'});
    if(current!==generation)return;
    if(r.status===401){root?.remove();root=null;generation++;document.getElementById('desk').hidden=true;document.getElementById('login').hidden=false;document.getElementById('logout').hidden=true;document.getElementById('message').textContent='Your session expired. Sign in again to review signup status.';return}
    if(!r.ok)throw Error();const updated=await r.json();if(current!==generation)return;
    renderFunnel(updated);root.querySelector('button[data-attention-refresh]')?.focus();
   }catch{if(current!==generation)return;panel.querySelector('ol')?.remove();feedback.textContent='Signup status could not be refreshed. Previous items were cleared; this is not an all-clear. Try again.';retry()}
  };
  refresh.dataset.attentionRefresh='true';
  if(view.status!=='available'){
   feedback.textContent=view.status==='recovery_limited'?'History is limited after recovery. Backups deliberately omit raw journey details; restored history cannot show who stopped. New observations and an operator recovery review are needed.':'Signup details are unavailable. This is not an all-clear. Refresh or ask Ebenova to check tracking health.';return
  }
  feedback.textContent=view.total?`${view.total} signup ${view.total===1?'journey needs':'journeys need'} review. ${view.inProgress} more recently active; not yet flagged as incomplete.`:`No signup issues observed in the available history. ${view.inProgress} recently active; not yet flagged as incomplete.`;
  panel.append(element('p',`Last checked: ${new Date(view.generatedAt).toLocaleString()}. Times use your device’s time zone. Based on up to ${view.windowDays} days of consented observations. Refresh to check again.`));
  const list=element('ol');list.className='attention-list';
  for(const item of view.items){
   const card=element('li'),title=element('h4',item.status==='validation_failed'?'Validation failure observed':'Possibly left signup');
   card.className=item.status==='validation_failed'?'attention-item attention-failed':'attention-item';
   card.append(title,element('p',`${sources[item.source]} · Journey ${item.code}`));
   const last=element('p',`Last observed: ${names[item.lastStep]}. `),time=element('time',new Date(item.lastObservedAt).toLocaleString());time.dateTime=item.lastObservedAt;last.append(time);card.append(last);
   card.append(element('p',item.status==='validation_failed'?'A signup validation failure was recorded, with no matching account creation observed. The field and error message are not collected.':'No matching account creation has been observed for at least 30 minutes. The person may have left, changed devices or lost the journey link.'));
   const details=element('details'),steps=element('ul');details.append(element('summary','Review recorded steps and next action'));
   for(const key of ['signup_clicked','signup_started','validation_failed','signup_created'])steps.append(element('li',`${names[key]}: ${item.steps[key]?'observed':'not observed'}`));
   details.append(steps,element('p','Review the signup page for friction and check technical health if several journeys stop at the same step. Do not contact a person from this anonymous observation.'));card.append(details);list.append(card)
  }
  if(view.items.length)panel.append(list);
  if(view.truncated)panel.append(element('p','Showing the first 50 journeys, with validation failures first. The total includes all matching journeys in this history.'));
  panel.append(element('p','Missing steps are not proof of failure. No names, emails or form values are collected here. Unlinked journeys cannot be matched reliably. Checkout, payment and receptionist activation are not covered by this panel.'));
 }
 function renderFunnel(state){
  generation++;
  if(!state){root?.remove();root=null;return}
  if(!root){root=document.createElement('section');root.className='campaign-brief';document.getElementById('desk').prepend(root)}
  const internal=state.trackingScope==='internal',title=internal?'Internal Ebenova tracking':'Website and signup observations';root.setAttribute('aria-label',title);
  root.replaceChildren(element('h2',title),element('p',internal?'Restricted internal validation only, not customer acquisition. Public visitor tracking and unrelated businesses are excluded.':'Consented observations and newly created accounts. These are not unique visitors, verified customers, payments or activated receptionists.'));
  if(internal)root.append(element('p',`${state.types.internal_validation||0} internal validation observations. Customer signup counts are excluded.`));
  else{root.append(element('p',`${state.types.visit||0} visit observations · ${state.types.signup_clicked||0} signup clicks · ${state.types.signup_started||0} signup starts`));root.append(element('p',`New accounts: Canada ${state.accounts.CA||0} · United States ${state.accounts.US||0} · Country not selected ${state.accounts.unknown||0}`))}
  root.append(element('p',`Internal email: ${state.emailDispatchEnabled===false?'dispatch off':state.paused?'paused':state.recoveryHold?'held for recovery review':'bounded delivery enabled only when configured'}. ${state.email.accepted||0} accepted by provider · ${state.email.uncertain||0} uncertain · ${state.email.held||0} held. Provider acceptance does not establish inbox delivery.`));
  renderAttention(state);
  if(stop&&!state.paused){const button=element('button','Stop internal signup alert emails');button.type='button';button.onclick=async()=>{button.disabled=true;try{const r=await fetch('/api/growth/funnel-production/pause',{method:'POST',headers:{'content-type':'application/json','x-csrf-token':csrf},body:JSON.stringify({token:stop})});if(!r.ok)throw Error();stop='';root.append(element('p','Internal signup alerts are paused.'));button.remove()}catch{button.disabled=false;root.append(element('p','Unable to stop alerts. Refresh and sign in again.'))}};root.append(button)}
 }
 document.addEventListener('growth-state-loaded',({detail})=>{csrf=detail.csrf;renderFunnel(detail.productionFunnel)});
 document.getElementById('logout').addEventListener('click',()=>{generation++;root?.remove();root=null;csrf='';stop=''})
})()
