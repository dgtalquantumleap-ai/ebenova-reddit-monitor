(()=>{
 let root,stop='',csrf='';
 const prefix='#stop-funnel-alerts=';
 if(location.hash.startsWith(prefix)){const v=location.hash.slice(prefix.length);if(/^[a-f0-9]{64}$/.test(v))stop=v;history.replaceState(null,'',location.pathname+location.search)}
 const element=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n};
 document.addEventListener('growth-state-loaded',({detail})=>{
  const state=detail.productionFunnel;csrf=detail.csrf;
  if(!state){root?.remove();root=null;return}
  if(!root){root=document.createElement('section');root.className='campaign-brief';document.getElementById('desk').prepend(root)}
  const internal=state.trackingScope==='internal',title=internal?'Internal Ebenova tracking':'Website and signup observations';root.setAttribute('aria-label',title);
  root.replaceChildren(element('h2',title),element('p',internal?'Restricted internal validation only, not customer acquisition. Public visitor tracking and unrelated businesses are excluded.':'Consented observations and newly created accounts. These are not unique visitors, verified customers, payments or activated receptionists.'));
  if(internal)root.append(element('p',`${state.types.internal_validation||0} internal validation observations. Customer signup counts are excluded.`));
  else{root.append(element('p',`${state.types.visit||0} visit observations · ${state.types.signup_clicked||0} signup clicks · ${state.types.signup_started||0} signup starts`));root.append(element('p',`New accounts: Canada ${state.accounts.CA||0} · United States ${state.accounts.US||0} · Country not selected ${state.accounts.unknown||0}`))}
  root.append(element('p',`Internal email: ${state.paused?'paused':state.recoveryHold?'held for recovery review':'bounded delivery enabled only when configured'}. ${state.email.accepted||0} accepted by provider · ${state.email.uncertain||0} uncertain · ${state.email.held||0} held. Provider acceptance does not establish inbox delivery.`));
  if(stop&&!state.paused){const button=element('button','Stop internal signup alert emails');button.type='button';button.onclick=async()=>{button.disabled=true;try{const r=await fetch('/api/growth/funnel-production/pause',{method:'POST',headers:{'content-type':'application/json','x-csrf-token':csrf},body:JSON.stringify({token:stop})});if(!r.ok)throw Error();stop='';root.append(element('p','Internal signup alerts are paused.'));button.remove()}catch{button.disabled=false;root.append(element('p','Unable to stop alerts. Refresh and sign in again.'))}};root.append(button)}
 });
 document.getElementById('logout').addEventListener('click',()=>{root?.remove();root=null;csrf='';stop=''})
})()
