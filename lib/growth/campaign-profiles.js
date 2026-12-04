import {z} from 'zod'
import {createHash} from 'node:crypto'
import {authorize} from './domain.js'

const profileId=z.enum(['ebenova','perfect-touch','stilt-heights'])
const text=(max,min=8)=>z.string().trim().min(min).max(max).refine(value=>!/[\x00-\x1f\x7f]|https?:|www\.|\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b|\b[^\s@]+@[^\s@]+\.[^\s@]+\b|(?:\+?\d[\s().-]*){10,}|guarantee|\d+\s*%|\b(?:double|triple|quadruple|revenue|sales|profits?|earnings|rankings?|ROI)\b/i.test(value),'Remove private details, links and unsupported performance claims')
const officialHosts={'ebenova':'ebenova.net','perfect-touch':'perfecttouchyyc.ca','stilt-heights':'stiltheights.com'}
const cta=z.string().max(250).refine(value=>{
 if(value==='')return true
 try{const decoded=decodeURIComponent(value);if(/[\s\x00-\x1f\x7f@\\]/.test(decoded))return false;const u=new URL(value);return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&!u.search&&Object.values(officialHosts).includes(u.hostname)}catch{return false}
},'Use this business’s official HTTPS domain, without contacts, controls, query parameters or credentials').transform(value=>value?new URL(value).href:'')
const Fields=z.object({offer:text(120),audience:text(120),area:text(80,2),claims:text(180),restrictions:text(180),ctaUrl:cta}).strict()
const Input=z.object({profileId,version:z.number().int().min(0),requestId:z.string().regex(/^[a-zA-Z0-9-]{8,80}$/),fields:Fields,notes:text(300),acknowledge:z.literal(true)}).strict().refine(value=>!value.fields.ctaUrl||new URL(value.fields.ctaUrl).hostname===officialHosts[value.profileId],'CTA must belong to the selected business')
const Revision=z.object({requestId:z.string().regex(/^[a-zA-Z0-9-]{8,80}$/),version:z.number().int().positive(),at:z.string().datetime(),principal:z.literal('internal-operator'),fields:Fields,notes:text(300)}).strict()
const Record=z.object({id:profileId,revisions:z.array(Revision).min(1).max(50)}).strict()
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const identities={
 ebenova:{name:'Ebenova Front Desk',kind:'AI front desk',defaults:{offer:'Answers to business questions and callback capture',audience:'Salon and barbershop owners',area:'Canada and the United States, subject to setup readiness',claims:'Answers use business-approved information; callback requests can be handed to staff.',restrictions:'Booking requires an enabled supported connection and provider confirmation.',ctaUrl:'https://ebenova.net/#demo'}},
 'perfect-touch':{name:'Perfect Touch YYC',kind:'Client pilot candidate',defaults:{offer:'Classic haircuts, beard trims and hot towel shaves',audience:'People looking for haircut and grooming services',area:'Calgary, Alberta',claims:'The website lists haircut and grooming services and an appointment page.',restrictions:'Confirm current services, prices and availability with the team before making plans.',ctaUrl:'https://perfecttouchyyc.ca/book-appointment/'}},
 'stilt-heights':{name:'Stilt Heights',kind:'Client pilot candidate',defaults:{offer:'Home cleaning, deep cleaning and move-in or move-out cleaning',audience:'People planning cleaning for a home or property',area:'Calgary, Alberta; confirm coverage with the team',claims:'The website lists cleaning services and offers custom enquiry review.',restrictions:'Scope, quotes, coverage and booking outcomes require confirmation.',ctaUrl:'https://stiltheights.com/#contact'}},
}
function project(id,revision){
 const identity=identities[id],fields=revision?.fields||identity.defaults,version=revision?.version||0
 const offer=fields.offer||'[Confirm the service with the owner]',audience=fields.audience||'[Confirm the intended customer]',area=fields.area||'[Confirm the service area]',claims=fields.claims||'[Confirm which factual claims may be used]',action=fields.ctaUrl||'[Confirm an official enquiry or booking link]'
 const proposals=id==='ebenova'?[
  ['Answer questions while the team works','When your team is with a client, routine questions still arrive. Explore how Ebenova Front Desk answers using your approved business information. '+action,'A clean branded question-and-answer card.'],
  ['Make callback requests easier to hand off','A useful callback request includes why someone called and what help they need. Explore Front Desk callback capture and staff handoff. '+action,'A simple callback handoff checklist.'],
  ['Keep booking promises grounded','An appointment enquiry is not a confirmed booking. Direct booking needs an enabled supported connection and confirmation from the booking system. See the existing demo: '+action,'A simple enquiry-to-confirmation diagram.'],
 ]:[
  ['Answer a first-time customer question',`${identity.name}: questions about ${offer}? Ask the team what is available for ${audience} in ${area}. ${claims} ${action}`,'A simple service-question card using owner-approved branding.'],
  ['Explain the next step',`Planning ${offer}? Before making arrangements, ask ${identity.name} about the next step and any requirements. ${claims} ${action}`,'A three-step service-enquiry card; no invented testimonial.'],
  ['Set expectations before an enquiry',`Choosing help with ${offer}? Tell ${identity.name} what you need and ask which option fits. Availability, prices and outcomes need confirmation. ${action}`,'A short what-to-ask checklist with owner-approved images.'],
 ]
 return {id,name:identity.name,kind:identity.kind,version,fields,status:'owner_confirmation_pending',humanApprovalRequired:true,publishingEnabled:false,source:{url:'https://'+officialHosts[id]+'/',observedOn:'2026-12-03',kind:'public_website_snapshot',notice:'Public website facts, not verified owner permission, current availability or a successful booking. Profile edits are operator proposals.'},
  proposals:proposals.map(([title,body,visualBrief],index)=>{const caption=id==='ebenova'?`${body}\nProposed offer: ${offer}. Audience: ${audience}. Area: ${area}. ${claims} ${fields.restrictions}`:`${body}\n${fields.restrictions}`;return {index,title,caption,visualBrief,altText:`Proposed ${identity.name} information card: ${title}. Check this against the final graphic.`,status:'draft',sourceHash:hash({id,version,fields,index,title,caption,visualBrief}),notice:'Template-prepared proposal. Claims, audience, link, visual and owner permission require review. No post or image was generated by a provider.'}}),
  nextSteps:['Confirm the business owner permits this campaign.','Confirm the offer, audience, service area, factual claims and restrictions.','Check the official enquiry link and existing receptionist setup.','Review each final caption and graphic; approval to publish is separate.'],
  measurement:{enquiries:null,appointments:null,completedWork:null,revenue:null},measurementNotice:'No attribution connection. Keep genuine enquiries, appointments, completed work and revenue separate; no result has been verified.',
 }
}
export function validateCampaignProfileState(state){
 const events=state.audit.filter(e=>e.type==='campaign.profile.saved')
 if(state.campaignProfiles===undefined){if(events.length)throw Error('Invalid campaign profile state: missing ledger');return}
 try{
  const records=z.record(Record).parse(state.campaignProfiles),requestIds=new Set();let count=0
  if(JSON.stringify(records)!==JSON.stringify(state.campaignProfiles))throw Error()
  for(const [id,record]of Object.entries(records)){
   if(id!==record.id)throw Error()
   record.revisions.forEach((r,i)=>{
    if(r.version!==i+1||requestIds.has(r.requestId)||(i&&r.at<record.revisions[i-1].at)||(r.fields.ctaUrl&&new URL(r.fields.ctaUrl).hostname!==officialHosts[id]))throw Error()
    requestIds.add(r.requestId)
    if(events.filter(e=>e.profileId===id&&e.version===r.version&&e.requestId===r.requestId&&e.at===r.at&&e.revisionHash===hash({id,...r})).length!==1)throw Error()
   });count+=record.revisions.length
  }
  if(count!==events.length)throw Error()
 }catch{throw Error('Invalid campaign profile state: revision or audit mismatch')}
}
export function createCampaignProfiles({store,now=()=>new Date().toISOString()}){
 return {
  async list(actor){authorize(actor);const state=await store.read();validateCampaignProfileState(state);return Object.entries(identities).map(([id,v])=>({id,name:v.name,version:state.campaignProfiles?.[id]?.revisions.at(-1)?.version||0,status:'owner_confirmation_pending'}))},
  async get(actor,value){authorize(actor);const id=profileId.parse(value),state=await store.read();validateCampaignProfileState(state);return project(id,state.campaignProfiles?.[id]?.revisions.at(-1))},
  async save(actor,value){
   authorize(actor);const input=Input.parse(value)
   return store.transact(state=>{
    validateCampaignProfileState(state);state.campaignProfiles??={}
    for(const record of Object.values(state.campaignProfiles))for(const revision of record.revisions)if(revision.requestId===input.requestId){
     if(record.id!==input.profileId||revision.version!==input.version+1||JSON.stringify(revision.fields)!==JSON.stringify(input.fields)||revision.notes!==input.notes)throw Error('Profile request conflict')
     return project(record.id,revision)
    }
    const record=state.campaignProfiles[input.profileId]||{id:input.profileId,revisions:[]}
    if(record.revisions.length!==input.version)throw Error('Profile version conflict; reload before saving')
    if(record.revisions.length>=50)throw Error('Profile revision limit reached')
    const revision={requestId:input.requestId,version:input.version+1,at:now(),principal:actor.principal,fields:input.fields,notes:input.notes}
    record.revisions.push(revision);state.campaignProfiles[input.profileId]=record
    state.audit.push({type:'campaign.profile.saved',profileId:input.profileId,version:revision.version,at:revision.at,requestId:revision.requestId,revisionHash:hash({id:record.id,...revision})})
    return project(input.profileId,revision)
   })
  },
 }
}
export function campaignProfileSnapshot(state,id){
 profileId.parse(id);validateCampaignProfileState(state)
 return project(id,state.campaignProfiles?.[id]?.revisions.at(-1))
}
