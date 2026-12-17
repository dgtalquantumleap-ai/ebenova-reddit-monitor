import {z} from 'zod'
const identity=z.object({eventId:z.string().uuid(),journeyId:z.string().uuid(),reference:z.string().uuid(),market:z.enum(['CA','US'])}).strict()
// Staging-only adapters: the reader supplies server-owned evidence, not browser claims.
// Real accounts, Stripe and telephony must never be passed to these fixture readers.
export function createFunnelSources({accounts,stripe,provisioning,emit,now=()=>new Date().toISOString()}){
 const event=(input,type,source,at)=>emit({schema:1,...input,mode:'synthetic',type,source,occurredAt:z.string().datetime().parse(at)})
 async function checked(input,reader){const i=identity.parse(input),r=await reader.read(i.reference);return r&&r.id===i.reference&&r.journeyId===i.journeyId&&r.market===i.market&&r.mode==='test'?r:null}
 return {
  async browser(input){const {type,consent,...i}=z.object({...identity.shape,type:z.enum(['visit','signup_clicked','signup_started']),consent:z.boolean()}).strict().parse(input);if(!consent)return null;return event(i,type,'browser_fixture',now())},
  async account(input){const r=await checked(input,accounts);return r?.verified===true?event(input,'signup_created','account_fixture',r.observedAt):null},
  async payment(input){const r=await checked(input,stripe);return r?.status==='paid'?event(input,'payment_succeeded','stripe_fixture',r.observedAt):null},
  async activation(input){const r=await checked(input,provisioning);return r?.status==='active'&&r.receptionistActive===true&&Array.isArray(r.numbers)&&r.numbers.length===1&&r.numbers[0].active===true?event(input,'activation_completed','provisioner_fixture',r.observedAt):null}
 }
}
