import {socialPackage} from './social-package.js'
// Read-only projection. Simulator outcomes and Page identity never authorize publishing.
export function growthReadiness(state,connection={},now=new Date().toISOString()){
 const instant=Date.parse(now)
 const current=(state.evidence||[]).filter(e=>['licensed_research','licensed_context'].includes(e.sourceKind)&&e.rightsConfirmed===true&&Date.parse(e.observedAt)<=instant&&instant-Date.parse(e.observedAt)<=90*86400000&&(!e.validUntil||Date.parse(e.validUntil)>instant)).length
 const drafts=Object.values(state.packs||{}).flatMap(p=>p.drafts||[]).filter(d=>d.channel==='facebook'&&d.status!=='rejected')
 const reviewed=drafts.filter(d=>d.status==='reviewed').length
 const simulations=Object.values(state.scheduling?.jobs||{}).length
 const rehearsed=Object.values(state.scheduling?.jobs||{}).filter(j=>{
  const pack=state.packs?.[j.packId],draft=pack?.drafts?.[j.index]
  return draft?.channel==='facebook'&&draft.status==='reviewed'&&!!j.approval&&['scheduled','published_simulated'].includes(j.status)&&Date.parse(j.verifiedAt)<=instant&&j.sourceHash===socialPackage(pack,j.index).sourceHash
 }).length
 const publishing={enabled:false,status:'blocked',detail:connection.identityVerified?'Page identity checked; this does not verify publishing permission. A reviewed live publishing adapter is not installed.':'Facebook is not connected for publishing. Resolve Meta access, authorize the intended Page and verify publishing permissions before release.'}
 let nextStep={label:'Review the Facebook release checklist',target:'campaign-brief'}
 if(!current)nextStep={label:'Review permitted source evidence',target:'discovery'}
 else if(!reviewed)nextStep={label:'Choose a draft and save your review',target:'packs'}
 else if(!rehearsed)nextStep={label:'Rehearse exact-content approval',target:'schedule-section'}
 return {sources:{current,detail:'Research and occupational context are content inputs, not identified customers.'},content:{facebookDrafts:drafts.length,reviewedFacebookDrafts:reviewed},rehearsal:{simulations,currentVerified:rehearsed,detail:'Rehearsals are simulated, including any successful readback.'},publishing,nextStep,pilot:{name:'Ebenova Front Desk · walk-ins',demoLink:'https://ebenova.net/?utm_source=facebook&utm_medium=organic_social&utm_campaign=frontdesk_walkins_20261203#demo',results:'not_recorded',detail:'UTM tags prepared. Analytics capture and conversion attribution are not verified. Record actual enquiries, demos, signups and paid activations separately.'}}
}
