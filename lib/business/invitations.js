import {z} from 'zod'

// Enrollment never sends mail. Operators configure a short-lived pilot list;
// a requested link and every subsequent request still check its expiry.
export function createInvitationPolicy(entries=[],{now=()=>Date.now(),scope='production'}={}){
 const parsed=z.array(z.object({email:z.string().trim().toLowerCase().email().max(254),expiresAt:z.string().datetime()}).strict()).max(5).parse(entries)
 if(!['production','staging'].includes(scope)||new Set(parsed.map(e=>e.email)).size!==parsed.length)throw Error('Invalid invitation policy')
 for(const e of parsed){
  const expires=Date.parse(e.expiresAt)
  if(expires>now()+30*86400000)throw Error('Pilot enrollment must expire within thirty days')
  if(scope==='production'&&e.email.endsWith('@example.invalid'))throw Error('Synthetic production enrollment rejected')
  if(scope==='staging'&&e.email!=='info@ebenova.net'&&!e.email.endsWith('@example.invalid'))throw Error('Staging recipient is not approved')
 }
 return email=>parsed.some(e=>e.email===email&&Date.parse(e.expiresAt)>now())
}
