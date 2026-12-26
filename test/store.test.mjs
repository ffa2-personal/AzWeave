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

// Windows refuses to replace a file, or to create a folder, while another
// program has it open. Stand in for that program by failing the call itself.
const windows={skip:process.platform!=='win32'&&'Only Windows refuses these calls while a file is open.'}
function refuse(method,target,times){
  const real=fs[method]
  let calls=0
  fs[method]=(...args)=>{
    if(String(args.at(method==='renameSync'?1:0))!==target||calls++>=times)return real(...args)
    throw Object.assign(Error(`EPERM: operation not permitted, ${method} '${target}'`),{code:'EPERM'})
  }
  return ()=>{fs[method]=real;return calls}
}
const leftovers=()=>fs.readdirSync(dir).filter(f=>/\.tmp$|lock/.test(f))

test('a save waits out a file that another program has open for a moment',windows,()=>{
  const {revision}=api('read',{name:'Lock.d2'})
  const restore=refuse('renameSync',join(dir,'Lock.d2'),2)
  try{assert.ok(api('save',{name:'Lock.d2',text:'a -> retried',revision}).revision)}
  finally{assert.equal(restore(),3)}
  assert.equal(api('read',{name:'Lock.d2'}).text,'a -> retried')
  assert.deepEqual(leftovers(),[])
})

test('a file that stays open elsewhere is reported as busy, keeps its text and leaves no temporary file',windows,()=>{
  const {text,revision}=api('read',{name:'Lock.d2'})
  const restore=refuse('renameSync',join(dir,'Lock.d2'),Infinity)
  let busy
  try{busy=refused(()=>api('save',{name:'Lock.d2',text:'a -> lost',revision}))}
  finally{restore()}
  assert.equal(busy.status,423)
  assert.equal(busy.code,undefined)
  assert.doesNotMatch(busy.message,/EPERM|rename|\.tmp|[\\/]/)
  assert.deepEqual(api('read',{name:'Lock.d2'}),{text,revision})
  assert.deepEqual(leftovers(),[])
})

test('a lock folder that cannot be created for a moment is retried, then reported as busy',windows,()=>{
  const {revision}=api('read',{name:'Lock.d2'})
  let restore=refuse('mkdirSync',lock,2)
  try{assert.ok(api('save',{name:'Lock.d2',text:'a -> locked',revision}).revision)}
  finally{assert.equal(restore(),3)}
  restore=refuse('mkdirSync',lock,Infinity)
  let busy
  try{busy=refused(()=>api('save',{name:'Lock.d2',text:'a -> lost',revision:api('read',{name:'Lock.d2'}).revision}))}
  finally{restore()}
  assert.equal(busy.status,423)
  assert.doesNotMatch(busy.message,/EPERM|mkdir|[\\/]/)
  assert.equal(api('read',{name:'Lock.d2'}).text,'a -> locked')
  assert.deepEqual(leftovers(),[])
})

test('an error that is not a busy file is still reported as it is',()=>{
  const {revision}=api('read',{name:'Lock.d2'})
  const real=fs.renameSync
  fs.renameSync=()=>{throw Object.assign(Error('ENOSPC: no space left on device'),{code:'ENOSPC'})}
  let failed
  try{failed=refused(()=>api('save',{name:'Lock.d2',text:'a -> full',revision}))}
  finally{fs.renameSync=real}
  assert.equal(failed.code,'ENOSPC')
  assert.deepEqual(leftovers(),[])
})
