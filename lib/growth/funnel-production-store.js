import {DatabaseSync} from 'node:sqlite'
import {mkdir,readFile,writeFile,stat} from 'node:fs/promises'
import {join} from 'node:path'
import {randomUUID,createHash} from 'node:crypto'
import {signupAttention} from './funnel-attention.js'
import {verifyNextSignup} from './funnel-attention-verification.js'
export const DAY=86400000
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const tables=['events','dedup','stages','jobs','reservations','aggregates','admissions']
const schema=`
 PRAGMA foreign_keys=ON;
 CREATE TABLE meta(identity TEXT PRIMARY KEY,clock INTEGER NOT NULL DEFAULT 0,paused INTEGER NOT NULL DEFAULT 0,hold INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE events(id TEXT PRIMARY KEY,source TEXT NOT NULL,body TEXT NOT NULL,received INTEGER NOT NULL);
 CREATE TABLE dedup(id TEXT PRIMARY KEY,source TEXT NOT NULL,digest TEXT NOT NULL,at INTEGER NOT NULL);
 CREATE TABLE stages(id TEXT PRIMARY KEY,at INTEGER NOT NULL);
 CREATE TABLE jobs(id TEXT PRIMARY KEY,market TEXT NOT NULL,at INTEGER NOT NULL,status TEXT NOT NULL CHECK(status IN ('pending','reserved','accepted','uncertain','held','expired')),receipt TEXT);
 CREATE TABLE reservations(id TEXT PRIMARY KEY REFERENCES jobs(id),at INTEGER NOT NULL);
 CREATE TABLE aggregates(day TEXT NOT NULL,kind TEXT NOT NULL,label TEXT NOT NULL,n INTEGER NOT NULL,PRIMARY KEY(day,kind,label));
 CREATE TABLE admissions(day TEXT NOT NULL,kind TEXT NOT NULL,n INTEGER NOT NULL,PRIMARY KEY(day,kind));`
export async function provisionFunnelStorage(directory){
 await mkdir(directory,{recursive:true});const id=randomUUID();await writeFile(join(directory,'identity'),id,{flag:'wx',mode:0o600});
 const db=new DatabaseSync(join(directory,'ledger.sqlite'));try{db.exec(schema);db.prepare('INSERT INTO meta(identity) VALUES(?)').run(id)}finally{db.close()}
}
// Maintenance reads never open the writer (which reconciles reservations).
// The archive clock is capture time; row timestamps and admission/reservation
// history are preserved, so recovery cannot reset delivery budgets.
export async function readFunnelBackup(directory,at=Date.now()){
 if(!Number.isSafeInteger(at)||at<0)throw Error('Invalid backup clock');
 const identity=(await readFile(join(directory,'identity'),'utf8')).trim();
 if(!/^[a-f0-9-]{36}$/.test(identity))throw Error('Funnel identity invalid');
 const db=new DatabaseSync(join(directory,'ledger.sqlite'),{readOnly:true});
 try{
  db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=0; BEGIN;');
  if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Funnel ledger invalid');
  const meta=db.prepare('SELECT * FROM meta').all();
  if(meta.length!==1||meta[0].identity!==identity||meta[0].clock>at)throw Error('Funnel identity or clock invalid');
  const snapshot={version:1,identity,meta:{...meta[0],clock:at},...Object.fromEntries(tables.map(t=>[t,t==='events'?[]:db.prepare('SELECT * FROM '+t).all()]))};
  db.exec('COMMIT');return snapshot;
 }finally{db.close()}
}
function expireRows(db,at){
 db.prepare('DELETE FROM events WHERE received<=?').run(at-7*DAY);db.prepare('DELETE FROM dedup WHERE at<=?').run(at-30*DAY);db.prepare('DELETE FROM stages WHERE at<=?').run(at-30*DAY)
 db.prepare('DELETE FROM admissions WHERE day<?').run(new Date(at-90*DAY).toISOString().slice(0,10));db.prepare('DELETE FROM aggregates WHERE day<?').run(new Date(at-90*DAY).toISOString().slice(0,10))
 db.prepare('DELETE FROM reservations WHERE at<=?').run(at-30*DAY);db.prepare('DELETE FROM jobs WHERE at<=? AND NOT EXISTS(SELECT 1 FROM reservations r WHERE r.id=jobs.id)').run(at-30*DAY)
}
// Separate from writer startup: retention must not reconcile reserved outcomes,
// unpause a recovered ledger, create storage, or acquire delivery capability.
export async function maintainFunnelStorage(directory,at=Date.now()){
 if(!Number.isSafeInteger(at)||at<0)throw Error('Invalid maintenance clock')
 const identity=(await readFile(join(directory,'identity'),'utf8')).trim();if(!/^[a-f0-9-]{36}$/.test(identity))throw Error('Funnel identity invalid');await stat(join(directory,'ledger.sqlite'))
 const db=new DatabaseSync(join(directory,'ledger.sqlite'))
 try{
  db.exec('PRAGMA busy_timeout=0; PRAGMA secure_delete=ON; BEGIN IMMEDIATE;')
  const rows=db.prepare('SELECT * FROM meta').all();if(rows.length!==1||rows[0].identity!==identity||rows[0].clock>at||db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Funnel maintenance unavailable')
  expireRows(db,at);db.prepare('UPDATE meta SET clock=?').run(at);db.exec('COMMIT;');return {maintained:true}
 }catch(e){try{db.exec('ROLLBACK')}catch{}throw e}finally{db.close()}
}
export async function openFunnelStorage(directory){
 const identity=(await readFile(join(directory,'identity'),'utf8')).trim();if(!/^[a-f0-9-]{36}$/.test(identity))throw Error('Funnel identity invalid');await stat(join(directory,'ledger.sqlite'));
 const db=new DatabaseSync(join(directory,'ledger.sqlite'));let closed=false;
 try{db.exec('PRAGMA busy_timeout=0; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON; PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE; COMMIT;');if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||db.prepare('SELECT identity FROM meta').get()?.identity!==identity)throw Error('Funnel ledger invalid');db.exec("UPDATE jobs SET status='uncertain' WHERE status='reserved'")}
 catch(e){db.close();throw Error('Funnel storage unavailable')}
 const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const value=fn();db.exec('COMMIT');return value}catch(e){db.exec('ROLLBACK');throw e}}
 const clock=at=>{const m=db.prepare('SELECT * FROM meta').get();if(at<m.clock)throw Error('Funnel clock moved backwards');db.prepare('UPDATE meta SET clock=?').run(at);return m}
 const count=(sql,...args)=>Number(db.prepare(sql).get(...args)?.n||0)
 const increment=(day,kind,label)=>db.prepare('INSERT INTO aggregates(day,kind,label,n) VALUES(?,?,?,1) ON CONFLICT(day,kind,label) DO UPDATE SET n=n+1').run(day,kind,label)
 return {
  accept(source,e,at){return transaction(()=>{
   clock(at);const hash=digest(e),prior=db.prepare('SELECT * FROM dedup WHERE id=?').get(e.eventId),job=e.type==='signup_created'?digest([source,e.reference]):e.type==='internal_validation'?digest([source,e.reference,e.type]):null;
   if(prior){if(prior.source!==source||prior.digest!==hash)throw Error('Funnel event conflict');return {duplicate:true,job}}
   const day=new Date(at).toISOString().slice(0,10),kind=source==='website'?'website':'native',cap=kind==='website'?500:100;
   if(count('SELECT n FROM admissions WHERE day=? AND kind=?',day,kind)>=cap)throw Error('Funnel admission budget reached');
   const stage=digest([source,job?e.reference:e.journeyId,e.type]);
   db.prepare('INSERT INTO dedup VALUES(?,?,?,?)').run(e.eventId,source,hash,at);
   db.prepare('INSERT INTO admissions VALUES(?,?,1) ON CONFLICT(day,kind) DO UPDATE SET n=n+1').run(day,kind);
   if(db.prepare('SELECT id FROM stages WHERE id=?').get(stage)||job&&db.prepare('SELECT id FROM jobs WHERE id=?').get(job))return {duplicate:true,job};
   db.prepare('INSERT INTO stages VALUES(?,?)').run(stage,at);db.prepare('INSERT INTO events VALUES(?,?,?,?)').run(e.eventId,source,JSON.stringify(e),at);
   if(e.type!=='internal_validation')increment(day,'visitorMarkets',e.market);increment(day,'types',e.type);if(job){if(e.type==='signup_created')increment(day,'accounts',e.businessCountry||'unknown');db.prepare('INSERT INTO jobs VALUES(?,?,?,?,NULL)').run(job,e.businessCountry||'unknown',at,Date.parse(e.occurredAt)<at-3600000?'expired':'pending')}
   return {duplicate:false,job}
  })},
  reserve(id,at){return transaction(()=>{const m=clock(at),job=db.prepare('SELECT * FROM jobs WHERE id=?').get(id);if(!job||job.status!=='pending'||m.paused||m.hold)return null;
   if(at-job.at>3600000){db.prepare("UPDATE jobs SET status='expired' WHERE id=?").run(id);return null}
   const midnight=Date.parse(new Date(at).toISOString().slice(0,10)+'T00:00:00Z');
   if(count('SELECT count(*) n FROM reservations WHERE at>=?',midnight)>=5||count('SELECT count(*) n FROM reservations WHERE at>?',at-7*DAY)>=20){db.prepare("UPDATE jobs SET status='held' WHERE id=?").run(id);return null}
   db.prepare('INSERT INTO reservations VALUES(?,?)').run(id,at);db.prepare("UPDATE jobs SET status='reserved' WHERE id=?").run(id);return job;
  })},
  finish(id,receipt){const r=db.prepare("UPDATE jobs SET status=?,receipt=? WHERE id=? AND status='reserved'").run(receipt?'accepted':'uncertain',receipt||null,id);if(r.changes!==1)throw Error('Funnel reservation conflict')},
  pause(){db.exec('UPDATE meta SET paused=1')},
  attention(at){
   const recoveryHold=!!db.prepare('SELECT hold FROM meta').get().hold
   const rows=recoveryHold?[]:db.prepare('SELECT source,body,received FROM events WHERE received>? ORDER BY received,rowid').all(at-7*DAY).map(r=>({source:r.source,event:JSON.parse(r.body),received:r.received}))
   return signupAttention(rows,{now:at,recoveryHold})
  },
  verifyAttention(after,at){
   const recoveryHold=!!db.prepare('SELECT hold FROM meta').get().hold
   const rows=recoveryHold?[]:db.prepare('SELECT source,body,received FROM events WHERE received>? ORDER BY received,rowid').all(at-7*DAY).map(r=>({source:r.source,event:JSON.parse(r.body),received:r.received}))
   return verifyNextSignup(rows,{after,now:at,recoveryHold})
  },
  summary(){const grouped=kind=>Object.fromEntries(db.prepare('SELECT label,sum(n) n FROM aggregates WHERE kind=? GROUP BY label').all(kind).map(r=>[r.label,Number(r.n)]));return {accounts:grouped('accounts'),visitorMarkets:grouped('visitorMarkets'),types:grouped('types'),email:{attempts:count('SELECT count(*) n FROM reservations'),...Object.fromEntries(db.prepare('SELECT status,count(*) n FROM jobs GROUP BY status').all().map(r=>[r.status,Number(r.n)]))},paused:!!db.prepare('SELECT paused FROM meta').get().paused,recoveryHold:!!db.prepare('SELECT hold FROM meta').get().hold}},
  snapshot(){return transaction(()=>({version:1,identity,meta:db.prepare('SELECT * FROM meta').get(),...Object.fromEntries(tables.map(t=>[t,db.prepare('SELECT * FROM '+t).all()]))}))},
  expire(at){transaction(()=>{clock(at);expireRows(db,at)})},
  close(){if(!closed){closed=true;db.close()}}
 }
}

// Recovery is deliberately a separate operator action into a new directory. There
// is no API to clear this hold: provider reconciliation needs a separate review.
export async function restoreFunnelSnapshot(snapshot,{directory,at}){
 const {z}=await import('zod'),hex=z.string().regex(/^[a-f0-9]{64}$/),time=z.number().int().nonnegative().max(at+60000),id=z.string().uuid(),day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
 const rows={
  events:z.object({id,source:z.enum(['website','canada','us']),body:z.string().max(2048),received:time}).strict(),
  dedup:z.object({id,source:z.enum(['website','canada','us']),digest:hex,at:time}).strict(),
  stages:z.object({id:hex,at:time}).strict(),
  jobs:z.object({id:hex,market:z.enum(['CA','US','unknown']),at:time,status:z.enum(['pending','reserved','accepted','uncertain','held','expired']),receipt:id.nullable()}).strict(),
  reservations:z.object({id:hex,at:time}).strict(),
  aggregates:z.object({day,kind:z.enum(['accounts','visitorMarkets','types']),label:z.string().max(32),n:z.number().int().nonnegative().max(100000)}).strict(),
  admissions:z.object({day,kind:z.enum(['website','native']),n:z.number().int().nonnegative().max(500)}).strict()
 };
 const parsed=z.object({version:z.literal(1),identity:id,meta:z.object({identity:id,clock:time,paused:z.number().int().min(0).max(1),hold:z.number().int().min(0).max(1)}).strict(),...Object.fromEntries(tables.map(t=>[t,z.array(rows[t]).max(50000)]))}).strict().parse(snapshot);
 if(parsed.identity!==parsed.meta.identity||at-parsed.meta.clock>7*DAY)throw Error('Funnel backup expired or identity invalid');
 // mkdir without recursive prevents replacement of any existing ledger or witness.
 await mkdir(directory);await writeFile(join(directory,'identity'),parsed.identity,{flag:'wx',mode:0o600});
 const db=new DatabaseSync(join(directory,'ledger.sqlite'));
 try{db.exec(schema);db.exec('BEGIN IMMEDIATE');db.prepare('INSERT INTO meta VALUES(?,?,1,1)').run(parsed.identity,at);
  for(const t of tables)for(const row of parsed[t]){const columns=Object.keys(rows[t].shape);db.prepare('INSERT INTO '+t+'('+columns.join(',')+') VALUES('+columns.map(()=>'?').join(',')+')').run(...columns.map(c=>row[c]))}
  db.exec("UPDATE jobs SET status='uncertain' WHERE status='reserved'; COMMIT;");if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Funnel restore invalid');
 }finally{db.close()}
 const restored=await openFunnelStorage(directory);try{restored.expire(at)}finally{restored.close()}
 return {restored:true,sendingHeld:true};
}


