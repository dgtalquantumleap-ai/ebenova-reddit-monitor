import {createInvitationPolicy} from './lib/business/invitations.js'
import {createPilotMail} from './lib/business/pilot-mail.js'
import {createObservedFunnel,observedReceiver} from './lib/growth/observed-funnel.js'
import {createAttentionStaging} from './lib/growth/attention-staging.js'
import {createFunnelEmail} from './lib/growth/funnel-email.js'
import {createSignupFunnel} from './lib/growth/signup-funnel.js'
import {createRealSignInDelivery} from './lib/business/email-delivery.js'
import {createBusinessApp} from './lib/business/app.js'
import {createGrowthStore} from './lib/growth/store.js'
import {createGrowthWorkflow} from './lib/growth/workflow.js'
import {createGrowthApp} from './lib/growth/server.js'
import {validateRuntime} from './lib/growth/runtime.js'
import {dirname,join} from 'node:path'
import {createImageWorkflow} from './lib/growth/image-workflow.js'
import {createFacebookConnection} from './lib/growth/facebook-connection.js'
import {createSchedulingWorkflow} from './lib/growth/scheduling.js'
import {createEditorialImporter} from './lib/growth/editorial.js'
import {createSignalPipeline} from './lib/growth/signal-pipeline.js'
import {createDraftReviewWorkflow} from './lib/growth/draft-review.js'
import {createGrowthBackupHandler} from './lib/growth/backup.js'
import {createStagingWeeklyReview} from './lib/growth/weekly-review.js'
import {createBuyerConversations} from './lib/growth/buyer-conversations.js'
import {createCampaignProfiles} from './lib/growth/campaign-profiles.js'
import {createOutcomeTracking} from './lib/growth/outcome-tracking.js'
import {createFrontDeskResults,createFrontDeskResultHandler} from './lib/growth/frontdesk-results.js'
import {createSuppressionStore} from './lib/growth/email-suppression-store.js'
import {createEmailSuppression} from './lib/growth/email-suppression.js'
import {createSuppressionWorkflow} from './lib/email-suppression/workflow.js'
import {mountSuppressionStaging} from './lib/email-suppression/staging.js'
import {createHmac} from 'node:crypto'
validateRuntime(process.env)
const store=await createGrowthStore(process.env.GROWTH_DATA_PATH||'/data/growth/state.json')
// Separate synthetic ledger, never merged into original drafts or client state.
// Reuse the existing private staging sign-in only; no new provider credential.
const suppressionSecret=createHmac('sha256',process.env.GROWTH_ACCESS_PASSWORD||'').update('email-suppression-simulation-v1').digest('hex')
const emailSuppression=createEmailSuppression({store:await createSuppressionStore(join(dirname(process.env.GROWTH_DATA_PATH||'/data/growth/state.json'),'email-suppression.json')),secret:suppressionSecret,outreachPaused:true,mode:'staging',sendingEnabled:false})
let acquisitionSuppression
try{
 // Explicit synthetic first provisioning only. The sibling identity witness
 // prevents a missing/deleted ledger from being provisioned again on restart.
 acquisitionSuppression=mountSuppressionStaging(await createSuppressionWorkflow({directory:join(dirname(process.env.GROWTH_DATA_PATH||'/data/growth/state.json'),'acquisition-suppression'),owner:'owner@synthetic.test',sender:'info@synthetic.test',storeOptions:{provision:true}}))
}catch{
 console.error('[growth] Acquisition suppression unavailable; its checks remain closed')
}
const businessMailbox=new Map()
const businessDirectory=join(dirname(process.env.GROWTH_DATA_PATH||'/data/growth/state.json'),'business-workspaces')
const invitationPilot=process.env.GROWTH_BUSINESS_INVITE_PILOT_ENABLED==='true'
const invitationPolicy=createInvitationPolicy(invitationPilot?JSON.parse(process.env.GROWTH_BUSINESS_PILOT_ENROLLMENTS||'[]'):[],{scope:'staging'})
const pilotMail=await createPilotMail({directory:businessDirectory,scope:'staging',origin:process.env.GROWTH_ORIGIN,enabled:invitationPilot&&process.env.GROWTH_BUSINESS_AUTH_EMAIL_ENABLED==='true',key:process.env.GROWTH_BUSINESS_PILOT_RESEND_KEY,isEnrolled:invitationPolicy})
const realSignIn=await createRealSignInDelivery({directory:businessDirectory,origin:process.env.GROWTH_ORIGIN,key:process.env.GROWTH_BUSINESS_RESEND_KEY,enabled:!invitationPilot&&process.env.GROWTH_BUSINESS_REAL_SIGNIN_ENABLED==='true'})
const business=await createBusinessApp({directory:businessDirectory,origin:process.env.GROWTH_ORIGIN,secureCookies:process.env.GROWTH_LOCAL_HTTP!=='true',allowedEmails:['owner-a@example.invalid','owner-b@example.invalid'],...(invitationPilot?{isEnrolled:invitationPolicy}:{}),realRecipient:pilotMail.ready||realSignIn.ready?'info@ebenova.net':undefined,deliverLogin:async message=>{if(message.email.endsWith('@example.invalid'))businessMailbox.set(message.email,{...message,expiresAt:Date.now()+600000});else if(invitationPilot)await pilotMail.send(message);else await realSignIn.send(message)}}).catch(async error=>{await realSignIn.close();await pilotMail.close();throw error})
const workflow=createGrowthWorkflow({store})
const providerName=process.env.GROWTH_IMAGE_PROVIDER||'openai'
const media=createImageWorkflow({store,directory:join(dirname(process.env.GROWTH_DATA_PATH||'/data/growth/state.json'),'images'),enabled:process.env.GROWTH_IMAGES_ENABLED==='true',providerName,key:providerName==='cloudflare'?process.env.GROWTH_CLOUDFLARE_AI_TOKEN:process.env.GROWTH_IMAGE_API_KEY,accountId:process.env.GROWTH_CLOUDFLARE_ACCOUNT_ID,spendApproved:process.env.GROWTH_IMAGE_SPEND_APPROVED==='true'})
const facebook=createFacebookConnection({token:process.env.GROWTH_FACEBOOK_PAGE_TOKEN})
const scheduler=createSchedulingWorkflow({store})
const draftReview=createDraftReviewWorkflow({store,enabled:process.env.GROWTH_DRAFT_CHECK_ENABLED==='true'&&!!process.env.GROQ_API_KEY&&!!process.env.DEEPSEEK_API_KEY})
const backup=createGrowthBackupHandler({readSnapshot:async()=>({...await store.read(),businessWorkspaces:await business.snapshot(),businessSignInDelivery:await realSignIn.snapshot(),businessPilotMail:await pilotMail.snapshot()}),enabled:process.env.GROWTH_BACKUP_ENABLED==='true',secret:process.env.GROWTH_BACKUP_SECRET,publicKey:process.env.GROWTH_BACKUP_PUBLIC_KEY,scope:'staging'})
if(process.env.GROWTH_FRONTDESK_LIVE_ENABLED==='true'&&process.env.GROWTH_FRONTDESK_SANDBOX_ENABLED==='true')throw Error('Only one explicit Front Desk result environment may be enabled')
const resultEnvironment=process.env.GROWTH_FRONTDESK_LIVE_ENABLED==='true'?'live':'sandbox'
const resultWorkspace=resultEnvironment==='live'?process.env.GROWTH_FRONTDESK_LIVE_WORKSPACE:process.env.GROWTH_FRONTDESK_SANDBOX_WORKSPACE
const frontDeskResults=resultWorkspace?await createFrontDeskResults({store,workspaceId:resultWorkspace,environment:resultEnvironment}):undefined
// Explicit internal live or sandbox scope; no provider credential or public publishing access.
const frontDeskResultHandler=createFrontDeskResultHandler({results:frontDeskResults,enabled:process.env.GROWTH_FRONTDESK_SANDBOX_ENABLED==='true'||process.env.GROWTH_FRONTDESK_LIVE_ENABLED==='true',secret:resultEnvironment==='live'?process.env.GROWTH_FRONTDESK_LIVE_SECRET:process.env.GROWTH_FRONTDESK_SANDBOX_SECRET})
const weeklyReview=await createStagingWeeklyReview({store,env:process.env})
const signupFunnel=await createSignupFunnel({store})
const observedFunnel=await createObservedFunnel({store,unsubscribeToken:process.env.GROWTH_FUNNEL_UNSUBSCRIBE_TOKEN,send:createFunnelEmail({enabled:process.env.GROWTH_FUNNEL_EMAIL_ENABLED==='true',key:process.env.GROWTH_FUNNEL_RESEND_KEY,unsubscribeToken:process.env.GROWTH_FUNNEL_UNSUBSCRIBE_TOKEN})})
const observedHandler=process.env.GROWTH_FUNNEL_OBSERVED_ENABLED==='true'?observedReceiver({funnel:observedFunnel,keys:{website:process.env.GROWTH_FUNNEL_WEBSITE_SECRET,signup:process.env.GROWTH_FUNNEL_SIGNUP_SECRET}}):undefined
const app=createGrowthApp({productionFunnel:createAttentionStaging(process.env),observedFunnel,observedHandler,signupFunnel,business,businessMailbox,workflow,weeklyReview,weeklyIntakeEnabled:process.env.GROWTH_WEEKLY_REAL_INTAKE_ENABLED==='true',frontDeskResults,frontDeskResultHandler,outcomeTracking:createOutcomeTracking({store}),campaignProfiles:createCampaignProfiles({store}),buyerConversations:createBuyerConversations({store}),draftReview,backup,media,facebook,scheduler,emailSuppression,acquisitionSuppression,editorialImport:createEditorialImporter({store}),signalPipeline:createSignalPipeline({store,workflow}),password:process.env.GROWTH_ACCESS_PASSWORD,origin:process.env.GROWTH_ORIGIN,secureCookies:process.env.GROWTH_LOCAL_HTTP!=='true',liveEnabled:process.env.GROWTH_LIVE_AI_ENABLED==='true'&&!!process.env.GROQ_API_KEY})
const server=app.listen(Number(process.env.PORT||3034),process.env.GROWTH_BIND||'0.0.0.0',()=>console.log('[growth] Draft-only staging ready; no collectors or distribution workers'))
process.on('SIGTERM',()=>server.close(async()=>{await business.close();await realSignIn.close();await pilotMail.close();process.exit(0)}))
