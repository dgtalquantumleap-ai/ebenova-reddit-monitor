import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

test('dashboard semantic text pairs exceed normal-text contrast in default, selected and hover states',async()=>{
 const css=await readFile(new URL('../public/dashboard-usability.css',import.meta.url),'utf8')
 const colors=Object.fromEntries([...css.matchAll(/--(ui-[\w-]+):\s*(#[a-f\d]{6})/gi)].map(m=>[m[1],m[2]]))
 const luminance=color=>{const [r,g,b]=color.slice(1).match(/../g).map(n=>parseInt(n,16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b}
 for(const [fg,bg]of [['ui-text','ui-canvas'],['ui-muted','ui-canvas'],['ui-muted','ui-surface'],['ui-card-text','ui-card'],['ui-card-muted','ui-card'],['ui-card-meta','ui-card'],['ui-card-muted','ui-card-selected'],['ui-card-meta','ui-card-selected'],['ui-on-primary','ui-primary'],['ui-on-primary','ui-primary-hover']]){
  assert.ok(colors[fg]&&colors[bg],`${fg} and ${bg} exist`)
  const a=luminance(colors[fg]),b=luminance(colors[bg]),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05)
  assert.ok(ratio>=4.5,`${fg} on ${bg}: ${ratio.toFixed(2)}:1`)
 }
})
