import {createBusinessApp} from './app.js'

// Closed production preparation only. No synthetic mailbox, email transport,
// automatic enrollment, model access or distribution capability is connected.
export async function createProductionBusiness({env,directory,secureCookies=true}){
 if(env.GROWTH_BUSINESS_WORKSPACES_ENABLED!=='true')return null
 if(env.APP_URL!=='https://ebenova.org'||env.RAILWAY_VOLUME_MOUNT_PATH!=='/data'||env.RAILWAY_REPLICA_COUNT&&env.RAILWAY_REPLICA_COUNT!=='1')throw Error('Production business configuration invalid')
 if(env.GROWTH_BUSINESS_AUTH_EMAIL_ENABLED==='true')throw Error('Sign-in delivery is not connected in this closed release')
 return createBusinessApp({directory,origin:env.APP_URL,secureCookies,mode:'production',enrolledEmails:[]})
}
