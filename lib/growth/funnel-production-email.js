import {z} from 'zod'
export function productionFunnelEmail(env,request=fetch){
 if(env.GROWTH_FUNNEL_PRODUCTION_EMAIL_ENABLED!=='true')return undefined
 const key=env.GROWTH_FUNNEL_PRODUCTION_EMAIL_KEY,stop=env.GROWTH_FUNNEL_PRODUCTION_UNSUBSCRIBE_TOKEN;
 if(!/^re_[A-Za-z0-9_-]{10,}$/.test(key||'')||!/^[a-f0-9]{64}$/.test(stop||''))throw Error('Funnel email configuration invalid');
 const internal=env.GROWTH_FUNNEL_PRODUCTION_SCOPE==='internal'
 return async job=>{const response=await request('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),headers:{authorization:'Bearer '+key,'content-type':'application/json','idempotency-key':'funnel-production-'+job.id},body:JSON.stringify({from:'Ebenova Insights <signin@ebenova.net>',to:['info@ebenova.net'],subject:internal?'Internal Ebenova tracking check':'Front Desk signup received',text:`${internal?'An internal Ebenova validation event was received. This is internal validation, not a customer acquisition result.':'A new Front Desk account was created.'} Business country: ${job.market}. This does not establish verified identity, payment or receptionist activation.\n\nReview: https://ebenova.org/growth\n\nTo stop these internal alerts, sign in and confirm: https://ebenova.org/growth#stop-funnel-alerts=${stop}`})});
  const reader=response.body?.getReader();if(!reader||!response.ok)throw Error('Funnel email outcome uncertain');let text='';try{let size=0;const decoder=new TextDecoder();for(;;){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>2048)throw Error('Funnel email outcome uncertain');text+=decoder.decode(r.value,{stream:true})}text+=decoder.decode();return z.string().uuid().parse(JSON.parse(text).id)}finally{await reader.cancel().catch(()=>{})}
 }
}
