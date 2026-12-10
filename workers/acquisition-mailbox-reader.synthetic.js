// Separate, expiring staging fixture. No live provider transport or token use.
import {createMailboxRelay} from '../lib/email-suppression/mailbox-relay.js'
export const RELAY_SYNTHETIC_IDS=Object.freeze({uid:9901209,messageId:'<relay-optout-20261209@synthetic.test>',outgoing:'<relay-outbound-20261209@synthetic.test>',recipient:'buyer@synthetic.test'})
const base='https://api.mail.hostinger.com/api/v1/mailboxes/AC5ed02b232e8efca3454a285c9e86/folders/INBOX/messages'
export function createSyntheticRelay(env){
 const until=Date.parse(env.SYNTHETIC_UNTIL),remaining=until-Date.now()
 const enabled=env.RELAY_ENABLED==='true'&&remaining>0&&remaining<=30*60*1000
 const meta={uid:RELAY_SYNTHETIC_IDS.uid,path:'INBOX',messageId:RELAY_SYNTHETIC_IDS.messageId,from:{address:RELAY_SYNTHETIC_IDS.recipient},inReplyTo:RELAY_SYNTHETIC_IDS.outgoing}
 return createMailboxRelay({enabled,token:'synthetic-fixture-no-provider-token-20261209',secret:env.MAILBOX_RELAY_SECRET,fetcher:async(url,options)=>{
  if(Date.now()>=until)return new Response(null,{status:503})
  if(url===base+'/search?page=1&perPage=2&sort=-uid'&&options.method==='POST'){
   const match=JSON.parse(options.body).header==='Message-ID:'+meta.messageId
   return Response.json({data:match?[meta]:[],pagination:{page:1,perPage:2,total:match?1:0,totalPages:match?1:0}})
  }
  if(options.method==='GET'&&url===base+'/'+meta.uid)return Response.json({data:meta})
  if(options.method==='GET'&&url===base+'/'+meta.uid+'/text')return Response.json({data:{text:'Please remove me from your list.',truncated:false}})
  return new Response(null,{status:404})
 }})
}
export default {fetch:(request,env)=>createSyntheticRelay(env)(request)}
