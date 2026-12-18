import {createBusinessApp} from './app.js'
import {createInvitationPolicy} from './invitations.js'
import {createPilotMail} from './pilot-mail.js'

// Closed production preparation only. No synthetic mailbox, email transport,
// automatic enrollment, model access or distribution capability is connected.
export async function createProductionBusiness({env,directory,secureCookies=true}){
 if(env.GROWTH_BUSINESS_WORKSPACES_ENABLED!=='true')return null
 if(env.APP_URL!=='https://ebenova.org'||env.RAILWAY_VOLUME_MOUNT_PATH!=='/data'||env.RAILWAY_REPLICA_COUNT&&env.RAILWAY_REPLICA_COUNT!=='1')throw Error('Production business configuration invalid')
 const pilot=env.GROWTH_BUSINESS_INVITE_PILOT_ENABLED==='true',email=env.GROWTH_BUSINESS_AUTH_EMAIL_ENABLED==='true'
 if(email&&!pilot)throw Error('Sign-in delivery requires the invitation pilot')
 const isEnrolled=createInvitationPolicy(pilot?JSON.parse(env.GROWTH_BUSINESS_PILOT_ENROLLMENTS||'[]'):[])
 const mail=await createPilotMail({directory,scope:'production',origin:env.APP_URL,enabled:pilot&&email,key:env.GROWTH_BUSINESS_PILOT_RESEND_KEY,isEnrolled})
 try{
  const business=await createBusinessApp({directory,origin:env.APP_URL,secureCookies,mode:'production',isEnrolled,...(mail.ready?{deliverLogin:m=>mail.send(m)}:{})})
  return {...business,mailSnapshot:()=>mail.snapshot(),close:async()=>{await business.close();await mail.close()}}
 }catch(e){await mail.close();throw e}
}
