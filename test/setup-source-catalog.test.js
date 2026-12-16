import test from 'node:test'
import assert from 'node:assert/strict'
import {setupSourceCatalog} from '../lib/setup-source-catalog.js'
import {VALID_PLATFORMS,PLATFORM_DISABLED,migrateLegacyPlatforms} from '../lib/platforms.js'
test('setup hides unavailable, unapproved and unconfigured sources without changing legacy records or registry',()=>{
 const before=JSON.stringify({VALID_PLATFORMS,PLATFORM_DISABLED}),record={platforms:['reddit','twitter','rss']},catalog=setupSourceCatalog()
 const choices=catalog.filter(p=>p.selectable)
 assert.ok(choices.length>0);assert.ok(choices.every(p=>!p.disabled))
 for(const id of [...Object.keys(PLATFORM_DISABLED),'reddit','rss','telegram'])assert.equal(catalog.find(p=>p.id===id).selectable,false,id)
 assert.ok(choices.some(p=>p.id==='hackernews'))
 assert.deepEqual(migrateLegacyPlatforms(record),['reddit','twitter','rss']);assert.deepEqual(record.platforms,['reddit','twitter','rss'])
 assert.equal(JSON.stringify({VALID_PLATFORMS,PLATFORM_DISABLED}),before)
})
