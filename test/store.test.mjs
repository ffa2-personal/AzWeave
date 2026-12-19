import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'

// The store reads its library from the environment once, at import.
const dir=fs.mkdtempSync(join(tmpdir(),'azweave-store-'))
process.env.AZWEAVE_DIR=dir
const {api}=await import('../src/server/store.mjs')
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}))

const lock=join(dir,'.azweave-write.lock')
function hold(owner,age=0){
  fs.mkdirSync(lock)
  if(owner!==undefined)fs.writeFileSync(join(lock,'owner'),String(owner))
  if(age){
    const then=new Date(Date.now()-age)
    fs.utimesSync(lock,then,then)
  }
}
const refused=fn=>{
  try{fn()}catch(e){return e}
  assert.fail('Expected a refusal.')
}

test('a write takes and releases the library lock and checks the revision',()=>{
  const {revision}=api('create',{name:'Lock.d2',text:'a -> b'})
  assert.equal(fs.existsSync(lock),false)
  const stale=refused(()=>api('save',{name:'Lock.d2',text:'a -> c',revision:'0'.repeat(64)}))
  assert.equal(stale.status,409)
  assert.equal(fs.existsSync(lock),false)
  assert.ok(api('save',{name:'Lock.d2',text:'a -> c',revision}).revision)
})

test('a live writer refuses with 423 and leaves its lock in place',()=>{
  const {revision}=api('read',{name:'Lock.d2'})
  // The test runner's parent is alive for the whole run.
  hold(process.ppid)
  try{
    const busy=refused(()=>api('save',{name:'Lock.d2',text:'x -> y',revision}))
    assert.equal(busy.status,423)
    assert.match(busy.message,/Another writer is active/)
    assert.ok(fs.existsSync(join(lock,'owner')))
  }finally{fs.rmSync(lock,{recursive:true,force:true})}
  assert.equal(api('read',{name:'Lock.d2'}).text,'a -> c')
})

test('a lock left by an exited process or abandoned without an owner is recovered',()=>{
  const exited=spawnSync(process.execPath,['-e','0']).pid
  for(const [owner,age] of [[exited,0],[undefined,60000]]){
    const {revision}=api('read',{name:'Lock.d2'})
    hold(owner,age)
    const saved=api('save',{name:'Lock.d2',text:`a -> ${owner??'unowned'}`,revision})
    assert.ok(saved.revision)
    assert.equal(fs.existsSync(lock),false)
    assert.deepEqual(fs.readdirSync(dir).filter(f=>f.includes('lock')),[])
  }
})

test('a fresh unowned lock is treated as live, since its writer may not have recorded itself yet',()=>{
  const {revision}=api('read',{name:'Lock.d2'})
  hold()
  try{assert.equal(refused(()=>api('save',{name:'Lock.d2',text:'z',revision})).status,423)}
  finally{fs.rmSync(lock,{recursive:true,force:true})}
})

test('a missing diagram is marked so callers can tell it from a missing installation file',()=>{
  const missing=refused(()=>api('read',{name:'Nope.d2'}))
  assert.equal(missing.code,'ENOENT')
  assert.equal(missing.diagram,true)
})
