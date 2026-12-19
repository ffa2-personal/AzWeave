import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createHash} from 'node:crypto'

const dir=fs.mkdtempSync(join(tmpdir(),'azweave-doc-store-'))
process.env.AZWEAVE_DIR=dir
const {api}=await import('../src/server/store.mjs')
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
const path=name=>join(dir,name)
const docs=name=>path(name)+'.docs.json'
const read=name=>api('readDocumentation',{name})
const save=(name,doc,items)=>api('saveDocumentation',{name,...doc,items})
const note={id:'about',title:'Notes',kind:'markdown',content:'Private **note**',target:{node:'api'}}
const query={id:'query',title:'Query',kind:'code',language:'sql',content:'SELECT 1',target:{src:'api',dst:'db'}}
function create(name,items=[note,query]){
  api('create',{name,text:'api -> db'})
  return save(name,read(name),items)
}

test('documentation is private, keyed by full filename and checked against both revisions',()=>{
  const name='Docs.d2'
  const {revision}=api('create',{name,text:'api -> db'})
  const empty=read(name)
  assert.deepEqual(empty,{revision,documentationRevision:'none',items:[]})
  assert.ok(!fs.existsSync(docs(name)))
  const items=[note,query],first=save(name,empty,items)
  const bytes=fs.readFileSync(docs(name))
  assert.deepEqual(JSON.parse(bytes),{version:1,items})
  assert.deepEqual(first,{revision,documentationRevision:createHash('sha256').update(bytes).digest('hex'),items})
  assert.deepEqual(read(name),first)
  assert.deepEqual(api('read',{name}),{text:'api -> db',revision})
  assert.deepEqual(api('list'),[name])
  api('create',{name:'Docs.azweave',text:'api -> db'})
  assert.deepEqual(read('Docs.azweave').items,[])
  assert.throws(()=>save(name,empty,[]),{status:409})
  assert.throws(()=>save(name,{revision},[]),{status:409})
  assert.throws(()=>save(name,{documentationRevision:first.documentationRevision},[]),{status:409})
  api('save',{name,revision,text:'api -> db: Read'})
  assert.throws(()=>save(name,first,[]),{status:409})
  assert.deepEqual(fs.readFileSync(docs(name)),bytes)
  const latest=save(name,read(name),[])
  assert.deepEqual(read(name),latest)
  assert.notEqual(latest.documentationRevision,'none')
})

test('read-only sessions read existing notes without writing and a live lock blocks other writers',async()=>{
  const name='Viewer.d2',doc=create(name)
  process.argv.push('--read-only')
  let viewer
  try{viewer=await import('../src/server/store.mjs?viewer')}finally{process.argv.pop()}
  assert.deepEqual(viewer.api('readDocumentation',{name}),doc)
  assert.throws(()=>viewer.api('saveDocumentation',{name,...doc,items:[]}),{status:403})
  const lock=path('.azweave-write.lock')
  fs.mkdirSync(lock)
  fs.writeFileSync(join(lock,'owner'),String(process.ppid))
  try{
    assert.throws(()=>save(name,doc,[]),{status:423})
    assert.throws(()=>read(name),{status:423})
  }finally{fs.rmSync(lock,{recursive:true})}
  assert.deepEqual(read(name),doc)
})

test('invalid, duplicate, oversized or malformed documentation never replaces a valid file',()=>{
  const name='Validation.azweave',doc=create(name)
  for(const items of [null,{},[note,note],[{...note,content:42}],[{...note,target:{node:'api',dst:'db'}}]])
    assert.throws(()=>save(name,doc,items),{status:400})
  const large=Array.from({length:34},(_,i)=>({...note,id:'note-'+i,content:'é'.repeat(32768)}))
  assert.throws(()=>save(name,doc,large),{status:413})
  assert.deepEqual(read(name),doc)
  fs.writeFileSync(docs(name),' '.repeat(2*1024*1024+1))
  assert.throws(()=>read(name),{status:413})
  for(const data of ['private content','{"version":2,"items":[]}','{"version":1,"items":["private content"]}']){
    fs.writeFileSync(docs(name),data)
    assert.throws(()=>read(name),/Invalid version 1 documentation/)
    assert.throws(()=>save(name,doc,[]),{status:400})
    assert.throws(()=>api('save',{name,revision:doc.revision,nodeMoves:[{from:'api',to:'a'}],text:'a -> db'}))
    assert.equal(fs.readFileSync(docs(name),'utf8'),data)
    assert.equal(api('read',{name}).text,'api -> db')
  }
})

test('originals, invalid names and linked documentation are refused, including rename and delete',()=>{
  for(const name of ['Legacy.mmd','../outside.d2','Docs.d2.docs.json']){
    assert.throws(()=>read(name))
    assert.throws(()=>save(name,{revision:'bad',documentationRevision:'none'},[]))
  }
  const name='Linked.d2'
  const {revision}=api('create',{name,text:'api -> db'})
  const target=path('private.json')
  fs.writeFileSync(target,'private')
  // Windows directory junctions exercise lstat without requiring developer mode.
  const folder=path('linked-folder')
  fs.mkdirSync(folder)
  for(const link of [()=>fs.linkSync(target,docs(name)),()=>process.platform==='win32'?
    fs.symlinkSync(folder,docs(name),'junction'):fs.symlinkSync(target,docs(name))]){
    link()
    try{
      for(const action of ['readDocumentation','saveDocumentation','rename','delete'])
        assert.throws(()=>api(action,{name,revision,to:'Other.d2',documentationRevision:'none',items:[]}),/regular file/)
      assert.equal(fs.readFileSync(target,'utf8'),'private')
      assert.equal(api('read',{name}).revision,revision)
    }finally{fs.unlinkSync(docs(name))}
  }
})

test('rename and delete carry the companion, and orphaned names cannot be adopted',()=>{
  const name='First.d2',to='Next.d2',doc=create(name)
  fs.writeFileSync(docs(to),'private')
  assert.throws(()=>api('create',{name:to,text:'example'}),/Documentation already exists/)
  assert.throws(()=>api('rename',{name,to,revision:doc.revision}),/Documentation already exists/)
  assert.deepEqual(read(name),doc)
  assert.equal(fs.readFileSync(docs(to),'utf8'),'private')
  fs.unlinkSync(docs(to))
  api('rename',{name,to,revision:doc.revision})
  assert.deepEqual(read(to),doc)
  assert.ok(!fs.existsSync(docs(name)))
  api('delete',{name:to,revision:doc.revision})
  assert.ok(!fs.existsSync(docs(to)))
})

test('structured moves use exact IDs once, leaving prose, other nodes and stable operation IDs alone',()=>{
  const name='Moves.azweave'
  const doc=create(name,[note,query,{...note,id:'other',target:{node:'api.backup'}},
    {...note,id:'op',target:{operation:'api'}}])
  const nodeMoves=[{from:'api',to:'cloud.api'},{from:'db',to:'api'}]
  const args={name,revision:doc.revision,text:'cloud.api -> api',nodeMoves}
  assert.throws(()=>api('save',{...args,documentationRevision:'none'}),{status:409})
  assert.deepEqual(read(name),doc)
  const {revision}=api('save',{...args,documentationRevision:doc.documentationRevision})
  const after=read(name)
  assert.equal(after.revision,revision)
  assert.notEqual(doc.documentationRevision,after.documentationRevision)
  assert.deepEqual(after.items,[{...note,target:{node:'cloud.api'}},{...query,target:{src:'cloud.api',dst:'api'}},...doc.items.slice(2)])
  assert.throws(()=>api('save',{name,revision,text:'wrong',nodeMoves:[...nodeMoves,nodeMoves[0]]}),{status:400})
  assert.deepEqual(read(name),after)
})

test('a failed diagram update restores the exact original documentation bytes',t=>{
  const name='Rollback.d2',to='Rollback-other.d2'
  create(name)
  fs.appendFileSync(docs(name),'  \n')
  const doc=read(name),bytes=fs.readFileSync(docs(name))
  const rename=fs.renameSync
  t.mock.method(fs,'renameSync',(src,dest)=>{
    if(dest===path(name)||dest===path(to))throw Error('Simulated write failure')
    return rename(src,dest)
  })
  t.mock.method(fs,'unlinkSync',()=>{throw Error('Simulated write failure')})
  for(const action of ['save','rename','delete']){
    assert.throws(()=>api(action,{name,to,revision:doc.revision,text:'a -> db',nodeMoves:[{from:'api',to:'a'}]}),/Simulated write failure/)
    assert.deepEqual(read(name),doc)
    assert.deepEqual(fs.readFileSync(docs(name)),bytes)
    assert.ok(!fs.existsSync(docs(to)))
  }
})
