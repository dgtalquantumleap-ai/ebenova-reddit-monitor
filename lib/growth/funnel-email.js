import {z} from 'zod'
const Alert=z.object({id:z.string().regex(/^[a-f0-9]{64}$/),market:z.enum(['CA','US','unknown']),kind:z.literal('signup')}).strict()
// Only internal staging notices; the observed workflow reserves its durable cap first.
export function createFunnelEmail({enabled=false,key,unsubscribeToken,request=fetch}={}){
 if(!enabled)return undefined
 if(!/^re_[A-Za-z0-9_-]{10,}$/.test(key||'')||!/^[a-f0-9]{64}$/.test(unsubscribeToken||''))throw Error('Dedicated staging email configuration required')
 return async input=>{
  const alert=Alert.parse(input),response=await request('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),headers:{Authorization:'Bearer '+key,'content-type':'application/json','Idempotency-Key':'observed-alert-'+alert.id},body:JSON.stringify({from:'Ebenova Insights Staging <signin@ebenova.net>',to:['info@ebenova.net'],subject:'[Staging] Front Desk workspace created',text:`The actual staging signup handler committed one new fictional workspace. Market: ${alert.market}. This is a staging observation, not a real customer, payment or activation.\n\nReview: https://insights-growth-staging-staging.up.railway.app/growth\n\nTo stop these internal staging alerts, sign in and use the alert controls: https://insights-growth-staging-staging.up.railway.app/growth#stop-funnel-alerts=${unsubscribeToken}`})})
  const text=await response.text();if(!response.ok||text.length>2048)throw Error('Staging alert outcome unconfirmed');return {id:z.string().uuid().parse(JSON.parse(text).id)}
 }
}
