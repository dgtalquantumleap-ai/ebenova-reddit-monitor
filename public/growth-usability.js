// Presentation only: keep every existing workflow ID, version check and saved record.
const desk=document.getElementById('desk'),grid=desk?.querySelector('.desk-grid')
if(desk&&grid){
 const research=document.createElement('details'),summary=document.createElement('summary')
 summary.textContent='Campaign details and advanced tools';research.className='advanced-tools';research.append(summary)
 for(const id of ['readiness','tracking-desk','profile-desk','buyer-desk','discovery','campaign-brief','signal-pilot']){const section=document.getElementById(id);if(section)research.append(section)}
 const aside=grid.querySelector('aside');if(aside)research.append(aside)
 desk.insertBefore(grid,desk.querySelector('.workspace-head').nextSibling)
 desk.append(research)
 const schedule=desk.querySelector('.schedule-section');if(schedule)research.append(schedule)
 const budget=document.getElementById('budget');if(budget)research.append(budget)
 const head=desk.querySelector('.workspace-head');if(head)head.hidden=true
}
document.addEventListener('growth-state-loaded',()=>{
 const title=document.querySelector('.review h2');if(title)title.textContent='Your marketing drafts'
})
