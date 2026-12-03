export const SALON_SOURCE=Object.freeze({
  id:'clikiti-salons-2026-q4',edition:'2026-Q4',name:'Clikiti Research',
  dataUrl:'https://clikiti.com/research/salons/2026-q4/data.json',
  reportUrl:'https://clikiti.com/research/salons/2026-q4',
  license:'CC BY 4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/',
  limitations:'Nonrandom audit of 193 US salon/barbershop websites; not owner complaints, Canadian prevalence, lost-sales evidence or proof of demand.',
  attribution:'Adapted from Clikiti Research, salon website audit (193 US sites, October 2026).',
})
export const SALON_TOPICS=Object.freeze({walkin:'Walk-in and appointment questions',policy:'Cancellation policy questions',price:'Service pricing questions',hours:'Opening-hours questions'})
export const OCCUPATION_SOURCE=Object.freeze({id:'onet-salon-tasks-2026',name:'O*NET® OnLine occupational context',license:'CC BY 4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/',rightsUrl:'https://www.onetonline.org/help/license',limitations:'US occupational task descriptions, not owner complaints, Canadian prevalence, individual need or buying intent.',tasks:Object.freeze([
  {code:'39-5012.00',topic:'appointments',title:'Salon appointment scheduling task',url:'https://www.onetonline.org/link/summary/39-5012.00',expected:'Schedule client appointments.',summary:'The US hairdresser occupation includes scheduling client appointments. This is occupational context, not evidence that a business needs automation.'},
  {code:'39-5011.00',topic:'records',title:'Barber client-record task',url:'https://www.onetonline.org/link/summary/39-5011.00',expected:'Keep card files on clientele, recording notes of work done, products used and fees charged after each visit.',summary:'The US barber occupation includes maintaining client records of services and fees. This is occupational context, not proof of a callback problem or demand.'},
])})
