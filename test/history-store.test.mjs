import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createHash} from 'node:crypto'

// The store reads its library and the contributor label once, at import.
const dir=fs.mkdtempSync(join(tmpdir(),'azweave-history-'))
process.env.AZWEAVE_DIR=dir
process.env.AZWEAVE_CONTRIBUTOR='  Avery\nChen  '
const {api}=await import('../src/server/store.mjs')
const {clock,writer,describeCall}=await import('../src/server/history.mjs')
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}))

let tick=0
clock.now=()=>new Date(Date.UTC(2026,0,1,0,0,tick++)).toISOString()
const path=name=>join(dir,name)
const log=name=>path(name)+'.history.jsonl'
const lines=name=>fs.readFileSync(log(name),'utf8').split('\n').filter(Boolean).map(line=>JSON.parse(line))
const sha=text=>createHash('sha256').update(text).digest('hex')
const history=(name,limit)=>api('readHistory',{name,limit})
const as=(context,fn)=>writer.run(context,fn)

test('every saved revision appends one line and the diagram bytes and revisions are unchanged',()=>{
  const name='Log.d2',first='api -> db',second='api -> db: Read\n# private note: do not copy'
  const created=api('create',{name,text:first})
  assert.deepEqual(created,{text:first,revision:sha(first)})
  const saved=as({action:'set_field',summary:'set_field, node api, field owner',client:'trial 1.0'},()=>api('save',{name,text:second,revision:created.revision}))
  assert.deepEqual(saved,{revision:sha(second)})
  assert.equal(fs.readFileSync(path(name),'utf8'),second)
  assert.deepEqual(api('read',{name}),{text:second,revision:sha(second)})
  assert.deepEqual(lines(name),[
    {time:'2026-01-01T00:00:00.000Z',event:'created',action:'create',previous:null,revision:sha(first),contributor:'Avery Chen',client:null,summary:'Created the diagram'},
    {time:'2026-01-01T00:00:01.000Z',event:'saved',action:'set_field',previous:sha(first),revision:sha(second),contributor:'Avery Chen',client:'trial 1.0',summary:'set_field, node api, field owner'}
  ])
  // No source text, and nothing but one line per entry.
  const raw=fs.readFileSync(log(name),'utf8')
  assert.ok(!raw.includes('private note')&&!raw.includes('api -> db'))
  assert.equal(raw.split('\n').length,3)
  // Saving the same text again is not a new revision.
  api('save',{name,text:second,revision:saved.revision})
  assert.equal(lines(name).length,2)
})

test('the log is hidden from listings and read back with the label marked unverified',()=>{
  assert.deepEqual(api('list'),['Log.d2'])
  const read=history('Log.d2')
  assert.equal(read.revision,api('read',{name:'Log.d2'}).revision)
  assert.equal(read.total,2)
  assert.equal(read.returned,2)
  assert.deepEqual(read.entries.map(entry=>entry.event),['created','saved'])
  assert.deepEqual(read.entries[1].contributor,{label:'Avery Chen',verified:false})
  assert.equal(read.entries[1].client,'trial 1.0')
  const recent=history('Log.d2',1)
  assert.deepEqual([recent.total,recent.returned,recent.entries[0].event],[2,1,'saved'])
})

test('a write refused for a stale revision is logged without its content',()=>{
  const name='Stale.d2'
  const {revision}=api('create',{name,text:'a -> b'})
  const next=api('save',{name,text:'a -> c',revision}).revision
  const before=fs.readFileSync(path(name))
  assert.throws(()=>as({action:'update_diagram',summary:'update_diagram'},()=>api('save',{name,text:'SECRET -> pending',revision})),{status:409})
  assert.deepEqual(fs.readFileSync(path(name)),before)
  const entry=lines(name).at(-1)
  assert.deepEqual({...entry,time:null},{time:null,event:'refused',action:'update_diagram',held:revision,current:next,contributor:'Avery Chen',client:null,summary:'update_diagram'})
  assert.ok(!fs.readFileSync(log(name),'utf8').includes('SECRET'))
  // A stale rename and delete are refused writes too; a documentation save is not a diagram write.
  assert.throws(()=>api('rename',{name,to:'Other.d2',revision}),{status:409})
  assert.throws(()=>api('delete',{name,revision}),{status:409})
  assert.throws(()=>api('saveDocumentation',{name,revision,documentationRevision:'none',items:[]}),{status:409})
  assert.deepEqual(lines(name).map(e=>e.event),['created','saved','refused','refused','refused'])
  assert.deepEqual(history(name).entries.at(-1),{time:lines(name).at(-1).time,event:'refused',action:'delete',held:revision,current:next,
    contributor:{label:'Avery Chen',verified:false},client:null,summary:'Refused: the caller held an earlier revision'})
  // A caller that found the conflict itself can report it; a current revision records nothing.
  api('refused',{name,revision})
  api('refused',{name,revision:next})
  assert.equal(lines(name).length,6)
})

test('the log moves with a rename, starts again for a Workshop copy and is removed on delete',()=>{
  const {revision}=api('create',{name:'Old.d2',text:'a -> b'})
  // A log left by a diagram removed outside the library is never continued by another diagram.
  fs.writeFileSync(log('Taken.d2'),'')
  assert.throws(()=>api('rename',{name:'Old.d2',to:'Taken.d2',revision}),/History already exists/)
  assert.throws(()=>api('create',{name:'Taken.d2',text:'a -> b'}),/History already exists/)
  assert.ok(!fs.existsSync(path('Taken.d2')))
  fs.rmSync(log('Taken.d2'))
  // An existing name is still reported as in use, not as a history problem.
  assert.throws(()=>api('create',{name:'Old.d2',text:'a -> b'}),{code:'EEXIST'})
  assert.ok(fs.existsSync(path('Old.d2')))
  api('rename',{name:'Old.d2',to:'New.d2',revision})
  assert.ok(!fs.existsSync(log('Old.d2')))
  assert.deepEqual(lines('New.d2').map(e=>[e.event,e.previous,e.revision,e.summary]),[
    ['created',null,revision,'Created the diagram'],['renamed',revision,revision,'Renamed "Old.d2" to "New.d2"']])
  const copy='# azweave: 0.7\na: {service: azure.app-service}\n'
  api('create',{name:'Copy.azweave',text:copy,workshopFrom:{name:'New.d2',revision}})
  assert.deepEqual(lines('Copy.azweave').map(({time,...entry})=>entry),[{event:'created',action:'create',previous:null,revision:sha(copy),
    copiedFrom:{name:'New.d2',revision},contributor:'Avery Chen',client:null,summary:'Workshop copy of "New.d2"'}])
  assert.deepEqual(history('Copy.azweave').entries[0].copiedFrom,{name:'New.d2',revision})
  assert.equal(lines('New.d2').length,2)
  api('delete',{name:'New.d2',revision})
  assert.ok(!fs.existsSync(log('New.d2'))&&!fs.existsSync(path('New.d2')))
  assert.deepEqual(fs.readdirSync(dir).filter(file=>file.startsWith('New')),[])
})

test('a diagram without a log reads as empty, creates nothing on read and gains a log with its next save',()=>{
  const name='Existing.d2',text='x -> y'
  fs.writeFileSync(path(name),text)
  const before=fs.readdirSync(dir)
  assert.deepEqual(history(name),{revision:sha(text),total:0,returned:0,entries:[]})
  assert.deepEqual(api('read',{name}),{text,revision:sha(text)})
  assert.deepEqual(fs.readdirSync(dir),before)
  assert.throws(()=>history('Missing.d2'),{code:'ENOENT',diagram:true})
  api('save',{name,text:'x -> z',revision:sha(text)})
  assert.deepEqual(lines(name).map(e=>[e.event,e.previous]),[['saved',sha(text)]])
})

test('a log that cannot be written does not lose the save: the result carries a warning',()=>{
  const name='Blocked.d2'
  const created=api('create',{name,text:'a -> b'})
  assert.equal(created.historyWarning,undefined)
  // Something that is not a regular file now stands where the log belongs.
  fs.rmSync(log(name))
  fs.mkdirSync(log(name))
  const saved=api('save',{name,text:'a -> c',revision:created.revision})
  assert.equal(saved.revision,sha('a -> c'))
  assert.match(saved.historyWarning,/saved, but its history line could not be written/)
  assert.equal(fs.readFileSync(path(name),'utf8'),'a -> c')
  // The refusal itself is still the answer when its line cannot be written.
  assert.throws(()=>api('save',{name,text:'a -> d',revision:created.revision}),{status:409})
  assert.throws(()=>history(name),/regular file/)
  fs.rmdirSync(log(name))
})

test('a torn or foreign line is skipped and counted, and long values are cut to one line',()=>{
  const name='Torn.d2'
  const {revision}=api('create',{name,text:'a -> b'})
  fs.appendFileSync(log(name),'{"time":"2026-01-01T00:00:00Z","event":"sav')
  fs.appendFileSync(log(name),'\nnot json\n'+JSON.stringify({time:'t',event:'saved',summary:'two\nlines',contributor:'x'.repeat(500),previous:'bad',revision})+'\n[1]')
  api('save',{name,text:'a -> c',revision})
  const read=history(name)
  assert.deepEqual([read.total,read.unreadable],[3,3])
  assert.equal(read.entries[1].summary,'two lines')
  assert.equal(read.entries[1].contributor.label.length,200)
  assert.equal(read.entries[1].previous,null)
  assert.equal(read.entries[2].event,'saved')
})

test('a read-only session reads the log and never writes it',async()=>{
  process.argv.push('--read-only')
  let viewer
  try{viewer=await import('../src/server/store.mjs?history-viewer')}finally{process.argv.pop()}
  const before=fs.readFileSync(log('Log.d2'))
  assert.equal(viewer.api('readHistory',{name:'Log.d2'}).total,2)
  assert.throws(()=>viewer.api('save',{name:'Log.d2',text:'q',revision:'0'.repeat(64)}),{status:403})
  assert.throws(()=>viewer.api('refused',{name:'Log.d2',revision:'0'.repeat(64)}),{status:403})
  assert.deepEqual(fs.readFileSync(log('Log.d2')),before)
})

test('a call summary names the tool and its target IDs, never values',()=>{
  assert.equal(describeCall('set_field',{name:'A.azweave',node:'portal',field:'identity',value:'system-assigned'}),'set_field, node portal, field identity')
  assert.equal(describeCall('set_interaction',{edge:{src:'api',dst:'db',index:0},interaction:'event'}),'set_interaction, connection api -> db')
  assert.equal(describeCall('record_decision',{id:'private-sql',title:'Secret title',rationale:'Private',on:'api -> db'}),'record_decision, id private-sql, on api -> db')
  assert.equal(describeCall('update_diagram',{text:'a -> b'}),'update_diagram')
  assert.equal(describeCall('set_intent',{item:{kind:'asset',id:'claims',title:'Claims data'}}),'set_intent, asset claims')
  assert.equal(describeCall('rename_node',{id:'db',to:'claims\ndb'}),'rename_node, id db, to claims db')
})
