import {Webhook} from 'svix'
// Adapter for official Svix 2.x. Its verify method returns void; parse only
// after it succeeds. Preserve the exact original raw bytes throughout.
export function createSvixVerifier({secrets}){
 if(!Array.isArray(secrets)||secrets.length<1||secrets.length>2)throw Error('One or two webhook secrets required')
 const verifiers=secrets.map(secret=>{if(typeof secret!=='string'||!/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(secret)||Buffer.from(secret.slice(6),'base64').length<16)throw Error('Invalid webhook secret');return new Webhook(secret)})
 return (raw,headers)=>{
  if(!Buffer.isBuffer(raw)||raw.length>65536)throw Error('Bounded raw bytes required')
  const {id,timestamp,signature}=headers||{}
  if(typeof id!=='string'||!/^[-a-zA-Z0-9_]{1,160}$/.test(id)||typeof timestamp!=='string'||!/^\d{1,12}$/.test(timestamp)||typeof signature!=='string'||signature.length>2048)throw Error('Invalid webhook headers')
  let valid=false
  for(const verifier of verifiers){try{verifier.verify(raw,{'svix-id':id,'svix-timestamp':timestamp,'svix-signature':signature});valid=true}catch{/* try the explicitly retained overlap key */}}
  if(!valid)throw Error('Invalid webhook signature or timestamp')
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw))
 }
}
