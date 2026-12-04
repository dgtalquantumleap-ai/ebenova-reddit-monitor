import {z} from 'zod'
import {createHash} from 'node:crypto'
import {authorize} from './domain.js'
import {DEMO_URL} from './review-queue.js'

const text=max=>z.string().trim().min(8).max(max).refine(value=>!/[\x00-\x1f\x7f]|https?:|www\.|\b[^\s@]+@[^\s@]+\.[^\s@]+\b|(?:\+?\d[\s().-]*){10,}/i.test(value),'Use an anonymized paraphrase without contact details, links or control characters')
const id=z.string().regex(/^[a-zA-Z0-9-]{8,80}$/)
const status=z.enum(['researching','interested','demo_shared','meeting_booked','not_now','opted_out'])
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value,'Invalid date')
const Input=z.object({requestId:id,label:text(80),businessType:z.enum(['salon','barbershop']),topic:z.enum(['hours','booking','callbacks']),question:text(300),sourceKind:z.enum(['owner_note','synthetic']),acknowledge:z.literal(true)}).strict()
const Update=z.object({id,version:z.number().int().positive(),status,notes:text(400),acknowledge:z.literal(true),nextFollowUp:date.nullable().optional()}).strict()
const Event=z.object({at:z.string().datetime(),principal:z.literal('internal-operator'),version:z.number().int().positive(),status,notes:text(400),nextFollowUp:date.nullable()}).strict()
const Record=z.object({id,input:Input,createdAt:z.string().datetime(),history:z.array(Event).min(1).max(102)}).strict()
const fingerprint=input=>createHash('sha256').update(JSON.stringify(input)).digest('hex')
const transitions={researching:['researching','interested','not_now','opted_out'],interested:['interested','demo_shared','not_now','opted_out'],demo_shared:['demo_shared','meeting_booked','not_now','opted_out'],meeting_booked:['meeting_booked','not_now','opted_out'],not_now:['interested','opted_out'],opted_out:[]}
const topics={
 hours:{problem:'answering opening-hours questions when staff are busy',question:'What happens when someone asks about your hours while your team is busy?',capability:'answer business questions using your approved hours',research:['Which opening hours and timezone has the owner approved?','What should happen outside those hours?','Who handles exceptions or requests for a callback?']},
 booking:{problem:'handling appointment enquiries without promising an unconfirmed booking',question:'How does your team handle appointment enquiries when everyone is with a client?',capability:'capture appointment enquiries; direct booking needs an enabled, supported connection',research:['Which calendar is authoritative?','Which booking actions are enabled and supported?','What evidence confirms a booking succeeded before telling the customer?']},
 callbacks:{problem:'passing callback requests to the right person with enough context',question:'How do you keep track of callback requests while the team is busy?',capability:'capture why someone called and hand off a callback request',research:['What information does staff need before calling back?','Who owns the callback and what timing may be promised?','How will staff confirm the request was resolved?']},
}
function project(record){
 const last=record.history.at(-1),config=topics[record.input.topic],stopped=['not_now','opted_out'].includes(last.status),synthetic=record.input.sourceKind==='synthetic'
 return {id:record.id,...record.input,createdAt:record.createdAt,...last,humanApprovalRequired:true,publishingEnabled:false,
  outcomeNotice:synthetic?'Synthetic rehearsal only; not a real prospect or business outcome.':'Manually reported observation; interest and outcomes are not independently verified.',
  problemHypothesis:`This ${record.input.businessType} may benefit from help with ${config.problem}. Confirm the need with the owner.`,
  opener:stopped?null:`Hi, I’m Olumide from Ebenova. ${config.question} Ebenova Front Desk can ${config.capability}. Would a short example be useful?`,
  demoReply:!stopped&&['interested','demo_shared','meeting_booked'].includes(last.status)?`Thanks for your interest. Here is our existing Front Desk demo: ${DEMO_URL} We can discuss your business rules and supported setup before making any activation promises.`:null,
  contentBrief:{title:record.input.question,notice:'Owner-provided or synthetic question. This is a research and FAQ proposal, not a verified answer, SEO ranking claim or publication approval.',researchQuestions:config.research,outline:['State the business-approved answer to this one question.','Explain the rule, exceptions and what the customer should do next.','Give a clearly labelled illustrative example; do not invent customer results.','Check the facts with the owner, cite permitted evidence and review before use.']},
  nextStep:stopped?'No follow-up draft. Respect the recorded pause or opt-out.':last.status==='researching'?'Review the opener. Record interest only after an affirmative response.':last.status==='interested'?'Review the existing demo reply; a custom demo can wait until fit is confirmed.':'Record the next agreed action; never infer a sale from a click.',
 }
}
export function validateBuyerConversationState(state){
 const events=state.audit.filter(event=>['buyer.created','buyer.updated'].includes(event.type))
 if(state.buyerConversations===undefined){if(events.length)throw Error('Invalid buyer state: missing ledger');return}
 try{
  const entries=z.record(Record).parse(state.buyerConversations)
  if(Object.keys(entries).length>30)throw Error()
  let count=0
  for(const [key,r]of Object.entries(entries)){
   if(key!==r.id||r.id!==r.input.requestId||r.history[0].status!=='researching'||r.createdAt!==r.history[0].at)throw Error()
   r.history.forEach((e,i)=>{
    if(e.version!==i+1||(i&&(!transitions[r.history[i-1].status].includes(e.status)||e.at<r.history[i-1].at))||(['not_now','opted_out'].includes(e.status)&&e.nextFollowUp!==null)||(i===100&&!['not_now','opted_out'].includes(e.status))||(i===101&&e.status!=='opted_out'))throw Error()
    if(events.filter(a=>a.id===r.id&&a.type===(i?'buyer.updated':'buyer.created')&&Object.keys(e).every(key=>a[key]===e[key])&&(i||a.inputHash===fingerprint(r.input))).length!==1)throw Error()
   });count+=r.history.length
  }
  if(count!==events.length)throw Error()
 }catch{throw Error('Invalid buyer state: ledger or audit mismatch')}
}
export function createBuyerConversations({store,now=()=>new Date().toISOString()}){
 return {
  async list(actor){authorize(actor);const state=await store.read();validateBuyerConversationState(state);const items=Object.values(state.buyerConversations||{}).map(project).sort((a,b)=>(a.nextFollowUp||'9999').localeCompare(b.nextFollowUp||'9999')||b.at.localeCompare(a.at));return {items,humanApprovalRequired:true,publishingEnabled:false,summary:{synthetic:items.filter(x=>x.sourceKind==='synthetic').length,realInterested:items.filter(x=>x.sourceKind!=='synthetic'&&['interested','demo_shared','meeting_booked'].includes(x.status)).length,reportedMeetings:items.filter(x=>x.sourceKind!=='synthetic'&&x.status==='meeting_booked').length}}},
  async create(actor,value){
   authorize(actor);const input=Input.parse(value)
   return store.transact(state=>{
    validateBuyerConversationState(state);state.buyerConversations??={}
    const old=Object.hasOwn(state.buyerConversations,input.requestId)?state.buyerConversations[input.requestId]:null
    if(old){if(JSON.stringify(old.input)!==JSON.stringify(input))throw Error('Buyer request conflict');return project(old)}
    if(Object.keys(state.buyerConversations).length>=30)throw Error('Buyer brief limit reached')
    const at=now(),event={at,principal:actor.principal,version:1,status:'researching',notes:'Question saved for human review; no outreach sent.',nextFollowUp:null}
    const r={id:input.requestId,input,createdAt:at,history:[event]};state.buyerConversations[r.id]=r
    state.audit.push({type:'buyer.created',id:r.id,inputHash:fingerprint(input),...event});return project(r)
   })
  },
  async update(actor,value){
   authorize(actor);const input=Update.parse(value)
   return store.transact(state=>{
    validateBuyerConversationState(state);const r=state.buyerConversations&&Object.hasOwn(state.buyerConversations,input.id)?state.buyerConversations[input.id]:null
    if(!r)throw Error('Buyer brief unavailable')
    const last=r.history.at(-1)
    if(last.version!==input.version)throw Error('Buyer version conflict; reload before saving')
    if(!transitions[last.status].includes(input.status))throw Error('Invalid buyer transition; record interest before sharing a demo')
    if(r.history.length>=100&&(!['not_now','opted_out'].includes(input.status)||(r.history.length>=101&&input.status!=='opted_out')))throw Error('Buyer history limit reached; pause or opt out instead')
    const nextFollowUp=input.nextFollowUp??null
    if(nextFollowUp&&(nextFollowUp<now().slice(0,10)||['not_now','opted_out'].includes(input.status)))throw Error('Invalid follow-up date for this status')
    const event={at:now(),principal:actor.principal,version:last.version+1,status:input.status,notes:input.notes,nextFollowUp}
    r.history.push(event);state.audit.push({type:'buyer.updated',id:r.id,...event});return project(r)
   })
  },
 }
}
