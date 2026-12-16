import {VALID_PLATFORMS,PLATFORM_LABELS,PLATFORM_EMOJIS,isPlatformDisabled} from './platforms.js'

// New-setup presentation only. Never rewrites a monitor or changes worker dispatch.
// Reddit access has not been approved for this product. RSS/Telegram require
// feed/channel configuration that the generic setup form does not collect.
const setupExclusions=new Set(['reddit','rss','telegram'])
export function setupSourceCatalog(){
 return VALID_PLATFORMS.map(id=>({id,label:PLATFORM_LABELS[id]||id,emoji:PLATFORM_EMOJIS[id]||'•',disabled:isPlatformDisabled(id)?'Unavailable for new setup':null,selectable:!isPlatformDisabled(id)&&!setupExclusions.has(id)}))
}
