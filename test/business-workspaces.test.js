import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {generateKeyPairSync} from 'node:crypto'
import {createBusinessApp} from '../lib/business/app.js'
import {sealGrowthBackup,openGrowthBackup} from '../lib/growth/backup.js'
const origin='https://staging.example.invalid',a='owner-a@example.invalid',b='owner-b@example.invalid'
async function fixture(t,options={}){
 const directory=options.directory||await mkdtemp(join(tmpdir(),'insights-business-')),mail=[],clock={at:Date.now()}
 const service=await createBusinessApp({directory,origin,secureCookies:false,allowedEmails:[a,b],now:()=>clock.at,deliverLogin:async message=>mail.push(message),...options})
 const server=service.app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 t.after(async()=>{await new Promise(r=>server.close(r));await service.close()})
 const url='http://127.0.0.1:'+server.address().port
 const request=(path,{body,cookie='',csrf='',requestOrigin=origin,...rest}={})=>fetch(url+path,{...rest,method:body===undefined?'GET':'POST',headers:{origin:requestOrigin,cookie,'x-csrf-token':csrf,'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})})
 async function login(email){const start=await request('/api/business/auth/start',{body:{email}});assert.equal(start.status,202);const intent=start.headers.get('set-cookie').split(';')[0],token=mail.at(-1).token;const claim=await request('/api/business/auth/finish',{body:{token},cookie:intent});assert.equal(claim.status,200);return {cookie:claim.headers.getSetCookie().find(c=>c.startsWith('insights_business=')).split(';')[0],csrf:(await claim.json()).csrf,intent,token}}
 return {...service,directory,mail,clock,request,login}
}
test('business sign-in requires the delivered token and initiating browser; tokens expire and cannot replay',async t=>{
 const s=await fixture(t)
 assert.equal((await s.request('/api/business/me')).status,401)
 const start=await s.request('/api/business/auth/start',{body:{email:a}});assert.equal(start.status,202);assert.ok(!(await start.text()).includes(s.mail[0].token))
 const intent=start.headers.get('set-cookie').split(';')[0],token=s.mail[0].token
 assert.equal((await s.request('/api/business/auth/finish',{body:{token}})).status,401)
 assert.equal((await s.request('/api/business/auth/finish',{body:{token},cookie:intent,requestOrigin:'https://evil.invalid'})).status,403)
 assert.equal((await s.request('/api/business/auth/finish',{body:{token},cookie:intent})).status,200)
 assert.equal((await s.request('/api/business/auth/finish',{body:{token},cookie:intent})).status,401)
 const later=await s.request('/api/business/auth/start',{body:{email:b}}),laterIntent=later.headers.get('set-cookie').split(';')[0];s.clock.at+=600001
 assert.equal((await s.request('/api/business/auth/finish',{body:{token:s.mail[1].token},cookie:laterIntent})).status,401)
})
test('two businesses cannot read or mutate each other; sample saves once and edited content requires review again',async t=>{
 const s=await fixture(t),A=await s.login(a),B=await s.login(b)
 const create=async(auth,name)=>{const r=await s.request('/api/business/workspaces',{...auth,body:{requestId:'workspace-create',name}});assert.equal(r.status,201);return r.json()}
 const wa=await create(A,'Fictional A Salon'),wb=await create(B,'Fictional B Barbers')
 assert.notEqual(wa.id,wb.id)
 assert.equal((await s.request('/api/business/workspaces/'+wb.id+'/drafts',{...B,body:{requestId:'business-b-draft',title:'Private B',body:'Only Business B owns this caption.',origin:'owner_note'}})).status,201)
 const body={requestId:'sample-handoff-001',title:'Sample policy',body:'Exact edited sample caption.',origin:'fictional_sample'}
 const save=()=>s.request('/api/business/workspaces/'+wa.id+'/drafts',{...A,body})
 const first=await save();assert.equal(first.status,201);const draft=await first.json();assert.equal(draft.status,'draft');assert.equal(draft.claimsVerified,false)
 assert.equal((await(await save()).json()).id,draft.id)
 assert.equal((await s.request('/api/business/workspaces/'+wa.id,{...B})).status,404)
 assert.equal((await s.request('/api/business/workspaces/'+wa.id+'/drafts',{...B,body})).status,404)
 const path='/api/business/workspaces/'+wa.id+'/drafts/'+draft.id
 assert.equal((await s.request(path,{...A,csrf:'wrong',body:{requestId:'edit-one',version:1,body:'Wrong'}})).status,403)
 assert.equal((await s.request(path,{...B,body:{requestId:'edit-one',version:1,body:'Wrong'}})).status,404)
 const review=await s.request(path,{...A,body:{requestId:'review-one',version:1,status:'reviewed',acknowledge:true}});assert.equal(review.status,200)
 const edits=await Promise.all(['new-edit-a','new-edit-b'].map((id,i)=>s.request(path,{...A,body:{requestId:id,version:2,body:'Changed caption '+i}})));assert.deepEqual(edits.map(r=>r.status).sort(),[200,409])
 const state=await(await s.request('/api/business/workspaces/'+wa.id,A)).json();assert.equal(state.drafts.length,1);assert.equal(state.drafts[0].status,'draft');assert.equal(state.humanApprovalRequired,true);assert.equal(state.publishingEnabled,false);assert.equal(state.outreachPaused,true)
 const empty=await(await s.request('/api/business/workspaces/'+wb.id,B)).json();assert.equal(empty.drafts.length,1);assert.equal(empty.drafts[0].body,'Only Business B owns this caption.')
 assert.equal((await s.request(path,{...A,body:{requestId:'forge-extra',version:3,workspaceId:wb.id,status:'published'}})).status,400)
 assert.equal((await s.request('/api/business/publish',{...A,body:{}})).status,404)
})
test('encrypted separate recovery retains both workspaces and draft isolation but restores no sign-in sessions',async t=>{
 const s=await fixture(t),A=await s.login(a),B=await s.login(b)
 const wa=await(await s.request('/api/business/workspaces',{...A,body:{requestId:'create-a',name:'Fictional A'}})).json();const wb=await(await s.request('/api/business/workspaces',{...B,body:{requestId:'create-b',name:'Fictional B'}})).json();await s.request('/api/business/workspaces/'+wb.id+'/drafts',{...B,body:{requestId:'backup-b-draft',title:'B recovery draft',body:'Retain Business B caption',origin:'owner_note'}})
 await s.request('/api/business/workspaces/'+wa.id+'/drafts',{...A,body:{requestId:'save-a',title:'Recovery draft',body:'Retain exact caption',origin:'fictional_sample'}})
 const pair=generateKeyPairSync('rsa',{modulusLength:3072}),publicKey=pair.publicKey.export({type:'spki',format:'pem'}).toString()
 const businessWorkspaces=await s.snapshot(),bytes=sealGrowthBackup({schema:1,workspace:'ebenova-frontdesk',packs:{},businessWorkspaces},{publicKey,scope:'staging'})
 assert.ok(!bytes.includes(Buffer.from('Retain exact caption')))
 const restored=openGrowthBackup(bytes,{privateKey:pair.privateKey,scope:'staging'}).businessWorkspaces
 const directory=await mkdtemp(join(tmpdir(),'business-restored-')),r=await fixture(t,{directory,restore:restored})
 assert.deepEqual(await r.snapshot(),businessWorkspaces)
 assert.equal((await r.request('/api/business/me',A)).status,401)
 const fresh=await r.login(a);assert.equal((await(await r.request('/api/business/workspaces/'+wa.id,fresh)).json()).drafts[0].body,'Retain exact caption')
 const other=await r.login(b);assert.equal((await r.request('/api/business/workspaces/'+wa.id,other)).status,404);assert.equal((await(await r.request('/api/business/workspaces/'+wb.id,other)).json()).drafts[0].body,'Retain Business B caption')
 await assert.rejects(createBusinessApp({directory,origin,allowedEmails:[a,b]}),/lock/i)
 const bad=structuredClone(restored);bad.events[0].actor=b
 await assert.rejects(createBusinessApp({directory:await mkdtemp(join(tmpdir(),'business-bad-')),origin,restore:bad,allowedEmails:[a,b]}),/ledger|audit|hash|invalid/i)
})
test('real recipients, unavailable delivery and excessive sign-in requests fail closed',async t=>{
 const s=await fixture(t)
 assert.equal((await s.request('/api/business/auth/start',{body:{email:'real@ebenova.net'}})).status,202);assert.equal(s.mail.length,0)
 for(let i=0;i<3;i++)assert.equal((await s.request('/api/business/auth/start',{body:{email:a}})).status,202)
 assert.equal((await s.request('/api/business/auth/start',{body:{email:a}})).status,429)
 const closed=await fixture(t,{deliverLogin:undefined});assert.equal((await closed.request('/api/business/auth/start',{body:{email:a}})).status,503)
})

test('persisted ledger detects missing state and rejects changed replay content',async t=>{
 const s=await fixture(t),A=await s.login(a),body={requestId:'stable-create',name:'Fictional A'}
 const one=await(await s.request('/api/business/workspaces',{...A,body})).json()
 assert.equal((await(await s.request('/api/business/workspaces',{...A,body})).json()).id,one.id)
 assert.equal((await s.request('/api/business/workspaces',{...A,body:{...body,name:'Changed'}})).status,409)
 s.clock.at+=1800001;assert.equal((await s.request('/api/business/me',A)).status,401)
})

test('operator-only synthetic mailbox cannot be read with a business cookie',async t=>{
 const {createGrowthApp}=await import('../lib/growth/server.js'),s=await fixture(t),mailbox=new Map([[a,{email:a,url:origin+'/business#token='+('a'.repeat(64)),expiresAt:Date.now()+600000}]])
 const app=createGrowthApp({business:s,businessMailbox:mailbox,password:'synthetic-owner-password-at-least-32',origin,secureCookies:false})
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)));const base='http://127.0.0.1:'+server.address().port
 const A=await s.login(a)
 assert.equal((await fetch(base+'/api/growth/business-test-mailbox',{headers:{cookie:A.cookie}})).status,401)
 const login=await fetch(base+'/api/growth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({password:'synthetic-owner-password-at-least-32'})}),cookie=login.headers.get('set-cookie').split(';')[0]
 const response=await fetch(base+'/api/growth/business-test-mailbox',{headers:{cookie}});assert.equal(response.status,200);assert.equal((await response.json()).messages[0].email,a)
})

test('missing persisted data is not silently reprovisioned after a restart',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'business-missing-')),s=await createBusinessApp({directory,origin,allowedEmails:[a,b]})
 await s.close();const {unlink}=await import('node:fs/promises');await unlink(join(directory,'ledger.json'))
 await assert.rejects(createBusinessApp({directory,origin,allowedEmails:[a,b]}),/Missing business ledger/)
})
test('a failed email transport never leaves a usable sign-in challenge',async t=>{
 let attempted;const s=await fixture(t,{deliverLogin:async m=>{attempted=m;throw Error('offline')}})
 const start=await s.request('/api/business/auth/start',{body:{email:a}});assert.equal(start.status,503)
 const intent=start.headers.get('set-cookie').split(';')[0]
 assert.equal((await s.request('/api/business/auth/finish',{body:{token:attempted.token},cookie:intent})).status,401)
})
test('one browser cannot exhaust sign-in storage using many distinct addresses',async t=>{
 const s=await fixture(t)
 for(let i=0;i<10;i++)assert.equal((await s.request('/api/business/auth/start',{body:{email:'unknown'+i+'@example.invalid'}})).status,202)
 assert.equal((await s.request('/api/business/auth/start',{body:{email:'unknown10@example.invalid'}})).status,429)
})

test('business operations do not rewrite existing campaign packs or budgets',async t=>{
 const {createGrowthStore}=await import('../lib/growth/store.js'),{createEditorialImporter}=await import('../lib/growth/editorial.js'),{frontDeskWeek}=await import('../content/frontdesk-week-one.js')
 const root=await createGrowthStore(join(await mkdtemp(join(tmpdir(),'campaign-preserve-')),'state.json'));await createEditorialImporter({store:root})({workspace:'ebenova-frontdesk',principal:'internal-operator'},frontDeskWeek)
 const before=await root.read(),s=await fixture(t),A=await s.login(a)
 const w=await(await s.request('/api/business/workspaces',{...A,body:{requestId:'separate-create',name:'Fictional salon'}})).json()
 await s.request('/api/business/workspaces/'+w.id+'/drafts',{...A,body:{requestId:'separate-draft',title:'Sample',body:'A fictional caption.',origin:'fictional_sample'}})
 assert.equal(Object.keys(before.packs).length,7);assert.deepEqual(await root.read(),before)
})
test('invalid origin configuration does not leave a writer lock behind',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'business-origin-'))
 await assert.rejects(createBusinessApp({directory,origin:'not a url',allowedEmails:[a]}))
 const good=await createBusinessApp({directory,origin,allowedEmails:[a]});await good.close()
})

test('store command results cannot be used to mutate the saved audit ledger',async()=>{
 const {createBusinessStore,validateLedger}=await import('../lib/business/store.js'),directory=await mkdtemp(join(tmpdir(),'business-output-')),s=await createBusinessStore(directory)
 try{const w=await s.command(a,'workspace',{requestId:'output-create',name:'Fictional A'});w.name='Changed outside the command';const snapshot=await s.snapshot();assert.equal(snapshot.events[0].result.name,'Fictional A');validateLedger(snapshot)}finally{await s.close()}
})

test('history stops accepting edits before its business ledger can exceed the backup allowance',async()=>{
 const {createBusinessStore}=await import('../lib/business/store.js'),s=await createBusinessStore(await mkdtemp(join(tmpdir(),'business-cap-')))
 try{const w=await s.command(a,'workspace',{requestId:'budget-create',name:'Fictional A'});let d=await s.command(a,'draft',{requestId:'budget-draft',title:'Bounded history',body:'Initial caption',origin:'owner_note'},w.id),held=false
 for(let i=0;i<120;i++){try{d=await s.command(a,'edit',{requestId:'budget-edit-'+i,version:d.version,body:('Revision '+i+' ').padEnd(1500,'x')},w.id,d.id)}catch(e){assert.equal(e.status,429);held=true;break}}
 assert.equal(held,true);assert.ok(Buffer.byteLength(JSON.stringify(await s.snapshot()))<=256*1024)
 }finally{await s.close()}
})

test('browser sample code hands its exact caption to the business UI and saves once through real routes',async t=>{
 const vm=await import('node:vm'),{randomUUID}=await import('node:crypto'),s=await fixture(t),A=await s.login(a),storage=new Map(),nodes=new Map()
 const node=id=>{if(!nodes.has(id))nodes.set(id,{value:id==='sample-business'?'salon':'',textContent:'',hidden:false,checked:false,children:[],focus(){},select(){},scrollIntoView(){},append(x){this.children.push(x)},replaceChildren(){this.children=[]}});return nodes.get(id)}
 const document={getElementById:node,createElement:tag=>({tag,textContent:'',children:[],append(x){this.children.push(x)}})},sessionStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},location={hash:'',assign:path=>{location.path=path},reload(){}},shared={document,sessionStorage,location,confirm:()=>true,crypto:{randomUUID},navigator:{clipboard:{writeText:async()=>{}}}}
 vm.runInNewContext(await readFile(new URL('../public/growth-sample.js',import.meta.url),'utf8'),shared)
 node('sample-name').value='Fictional UI Salon';node('sample-form').onsubmit({preventDefault(){}});node('sample-caption').value='Exact caption edited in the sample.';node('sample-caption').oninput();node('sample-business-continue').onclick();assert.equal(location.path,'/business')
 await vm.runInNewContext(await readFile(new URL('../public/business.js',import.meta.url),'utf8'),{...shared,history:{replaceState(){}},fetch:(url,options={})=>s.request(url,{cookie:A.cookie,csrf:options.headers?.['x-csrf-token']||'',...(options.body?{body:JSON.parse(options.body)}:{})})})
 assert.equal(node('business-create').hidden,false);node('business-name').value='Fictional UI Salon';await node('business-create-form').onsubmit({preventDefault(){}})
 node('business-sample-ack').checked=true;await node('business-import').onclick();await node('business-import').onclick()
 const me=await(await s.request('/api/business/me',A)).json(),workspace=await(await s.request('/api/business/workspaces/'+me.workspaces[0].id,A)).json()
 assert.equal(workspace.drafts.length,1);assert.equal(workspace.drafts[0].body,'Exact caption edited in the sample.');assert.equal(workspace.drafts[0].origin,'fictional_sample');assert.equal(node('business-draft-body').value,'Exact caption edited in the sample.')
 node('business-review-ack').checked=true;await node('business-mark-reviewed').onclick();assert.match(node('business-draft-status').textContent,/reviewed/)
 node('business-draft-body').value='Revised caption after review';node('business-draft-body').oninput();await node('business-draft-form').onsubmit({preventDefault(){}})
 assert.match(node('business-draft-status').textContent,/^draft/);assert.equal(node('business-draft-body').value,'Revised caption after review')
})

async function businessUI(s,auth,{storage=new Map(),transport}={}){
 const vm=await import('node:vm'),{randomUUID}=await import('node:crypto'),nodes=new Map(),listeners={}
 const node=id=>{if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',hidden:false,checked:false,disabled:false,children:[],focus(){this.focused=true},scrollIntoView(){},append(x){this.children.push(x)},replaceChildren(){this.children=[]}});return nodes.get(id)}
 const send=(path,options={})=>s.request(path,{cookie:auth.cookie,csrf:options.headers?.['x-csrf-token']||'',...(options.body?{body:JSON.parse(options.body)}:{})})
 const location={hash:''}
 const context={document:{getElementById:node,createElement:()=>({})},sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},location,history:{replaceState(_a,_b,path){location.hash='';location.path=path}},crypto:{randomUUID},confirm:()=>true,window:{addEventListener:(name,fn)=>listeners[name]=fn},fetch:transport?((path,options)=>transport(path,options,send)):send}
 // The script's bootstrap fetch is awaited by tracking all promises, without
 // timing assumptions or a simulated replacement for the actual UI handlers.
 const active=new Set(),original=context.fetch
 context.fetch=(...args)=>{const p=original(...args);active.add(p);p.then(()=>active.delete(p),()=>active.delete(p));return p}
 await vm.runInNewContext(await readFile(new URL('../public/business.js',import.meta.url),'utf8'),context)
 for(let n=0;n<15;n++){await Promise.allSettled([...active]);await new Promise(r=>setImmediate(r))}
 return {node,listeners,location}
}

test('actual business UI retries lost create/edit acknowledgments without duplicate drafts or extra versions',async t=>{
 const s=await fixture(t),A=await s.login(a)
 const w=await(await s.request('/api/business/workspaces',{...A,body:{requestId:'retry-workspace',name:'Fictional Retry Salon'}})).json()
 let lose=true
 const ui=await businessUI(s,A,{transport:async(path,options,send)=>{const r=await send(path,options);if(options?.body&&path.includes('/drafts')&&lose){lose=false;await r.text();throw Error('Connection lost after commit')}return r}})
 ui.node('business-draft-title').value='Retry-safe draft';ui.node('business-draft-body').value='Exact private first caption';ui.node('business-draft-body').oninput()
 await ui.node('business-draft-form').onsubmit({preventDefault(){}})
 assert.equal(ui.node('business-draft-body').value,'Exact private first caption')
 await ui.node('business-draft-form').onsubmit({preventDefault(){}})
 assert.match(ui.node('business-message').textContent,/Draft saved/)
 let saved=await(await s.request('/api/business/workspaces/'+w.id,A)).json();assert.equal(saved.drafts.length,1);assert.equal(saved.drafts[0].version,1)
 lose=true;ui.node('business-draft-body').value='Changed exact caption';ui.node('business-draft-body').oninput()
 await ui.node('business-draft-form').onsubmit({preventDefault(){}});await ui.node('business-draft-form').onsubmit({preventDefault(){}})
 saved=await(await s.request('/api/business/workspaces/'+w.id,A)).json();assert.equal(saved.drafts[0].version,2);assert.equal(saved.drafts[0].body,'Changed exact caption')
})

test('expired session clears private captions and owner details, and fresh sign-in reopens the saved draft',async t=>{
 const s=await fixture(t),A=await s.login(a),w=await(await s.request('/api/business/workspaces',{...A,body:{requestId:'expiry-workspace',name:'Private Salon A'}})).json()
 await s.request('/api/business/workspaces/'+w.id+'/drafts',{...A,body:{requestId:'expiry-caption',title:'Private title',body:'Private saved caption',origin:'owner_note'}})
 const ui=await businessUI(s,A);assert.equal(ui.node('business-draft-body').value,'Private saved caption');assert.match(ui.node('business-count').textContent,/1 saved draft/)
 ui.node('business-draft-body').value='Private unsaved change';ui.node('business-draft-body').oninput()
 let warned=false;ui.listeners.beforeunload({preventDefault(){warned=true}});assert.equal(warned,true)
 s.clock.at+=1800001;await ui.node('business-draft-form').onsubmit({preventDefault(){}})
 assert.equal(ui.node('business-workspace').hidden,true);assert.equal(ui.node('business-login').hidden,false)
 assert.equal(ui.node('business-draft-body').value,'');assert.equal(ui.node('business-owner').textContent,'');assert.equal(ui.node('business-drafts').children.length,0)
 assert.match(ui.node('business-message').textContent,/session expired/)
 const fresh=await businessUI(s,await s.login(a));assert.equal(fresh.node('business-draft-body').value,'Private saved caption')
 const B=await businessUI(s,await s.login(b));assert.equal(B.node('business-workspace').hidden,true);assert.equal(B.node('business-draft-body').value,'')
})

test('blocked browser storage does not prevent acknowledged sample saving or duplicate prevention in the current tab',async t=>{
 const s=await fixture(t),A=await s.login(a),w=await(await s.request('/api/business/workspaces',{...A,body:{requestId:'storage-workspace',name:'Fictional Storage Salon'}})).json()
 const storage=new Map([['insights-sample-handoff-v1',JSON.stringify({name:'Sample salon',caption:'Exact fictional sample with blocked storage.'})]])
 storage.set=()=>{throw Error('Storage blocked')}
 const ui=await businessUI(s,A,{storage});ui.node('business-sample-ack').checked=true
 await ui.node('business-import').onclick();await ui.node('business-import').onclick()
 const saved=await(await s.request('/api/business/workspaces/'+w.id,A)).json();assert.equal(saved.drafts.length,1);assert.equal(saved.drafts[0].body,'Exact fictional sample with blocked storage.');assert.equal(ui.node('business-editor-heading').focused,true)
})

test('double submit while a save is pending runs one command and restores usable controls',async t=>{
 const s=await fixture(t),A=await s.login(a);await s.request('/api/business/workspaces',{...A,body:{requestId:'pending-workspace',name:'Fictional Pending Salon'}})
 let release,calls=0
 const ui=await businessUI(s,A,{transport:async(path,options,send)=>{if(options?.body&&path.includes('/drafts')){calls++;await new Promise(r=>release=r)}return send(path,options)}})
 ui.node('business-draft-title').value='Pending draft';ui.node('business-draft-body').value='Save just once.'
 const pending=ui.node('business-draft-form').onsubmit({preventDefault(){}})
 await ui.node('business-draft-form').onsubmit({preventDefault(){}});assert.equal(calls,1);assert.equal(ui.node('business-save').disabled,true)
 release();await pending;assert.equal(ui.node('business-save').disabled,false);assert.match(ui.node('business-message').textContent,/Draft saved/)
})

test('a sign-in link opened in the same tab is consumed without leaving old private workspace content visible',async t=>{
 const s=await fixture(t),A=await s.login(a),w=await(await s.request('/api/business/workspaces',{...A,body:{requestId:'hash-workspace',name:'Fictional Previous Owner'}})).json()
 await s.request('/api/business/workspaces/'+w.id+'/drafts',{...A,body:{requestId:'hash-draft',title:'Old private caption',body:'Do not show this to the next identity.',origin:'owner_note'}})
 const ui=await businessUI(s,A);assert.equal(ui.node('business-draft-body').value,'Do not show this to the next identity.')
 ui.location.hash='#token='+'e'.repeat(64);ui.listeners.hashchange()
 assert.equal(ui.location.hash,'');assert.equal(ui.location.path,'/business');assert.equal(ui.node('business-token').value,'e'.repeat(64));assert.equal(ui.node('business-link').open,true)
 assert.equal(ui.node('business-workspace').hidden,true);assert.equal(ui.node('business-draft-body').value,'');assert.match(ui.node('business-message').textContent,/Sign-in link loaded/)
})
