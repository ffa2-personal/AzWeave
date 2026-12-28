import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,readFileSync,readdirSync,writeFileSync,rmSync} from 'node:fs'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {test} from 'node:test'

async function studio(t,readOnly=false){
  const dir=mkdtempSync(join(tmpdir(),'azweave-studio-integration-'))
  const listener=createServer().listen(0,'127.0.0.1')
  await once(listener,'listening')
  const {port}=listener.address()
  await new Promise(resolve=>listener.close(resolve))
  const base='http://127.0.0.1:'+port
  const server=spawn(process.execPath,['server.mjs',...readOnly?['--read-only']:[]],{
    cwd:new URL('../',import.meta.url),env:{...process.env,AZWEAVE_DIR:dir,AZWEAVE_PORT:String(port)}
  })
  t.after(async()=>{
    if(server.exitCode===null&&server.signalCode===null){
      const closed=once(server,'close')
      server.kill()
      await closed
    }
    rmSync(dir,{recursive:true,force:true})
  })
  await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Studio did not start')})])
  async function request(action,body,expected=200){
    const res=await fetch(base+'/api/'+action,{method:'POST',headers:{origin:base,'content-type':'application/json'},body:JSON.stringify(body)})
    const raw=await res.text()
    assert.equal(res.status,expected,action+' '+raw.slice(0,120))
    return res.ok?JSON.parse(raw):raw
  }
  return {dir,request}
}

test('Studio dry runs validate drafts without saving or adopting an imported file',async t=>{
  const {dir,request}=await studio(t)
  const name='Source.d2',to='Workshop.azweave'
  const text='# @layout elk\r\napi -> db: Read\r\napi -> db: Write\r\n'
  const {revision}=await request('create',{name,text})
  const edit={kind:'content',action:{op:'create',format:'markdown',id:'brief',content:'## Agenda'}}
  const draft=await request('studioPreview',{text,format:'d2',edit})
  assert.deepEqual(draft.edgeIds,['(api -> db)[0]','(api -> db)[1]'])
  assert.ok(draft.text.includes('## Agenda'))
  await request('studioPreview',{text,format:'d2',edit:{...edit,extra:'unexpected'}},400)
  await request('studioPreview',{text,format:'mermaid',edit},400)
  const plan=await request('workshopCopy',{name})
  assert.equal(plan.revision,revision)
  assert.deepEqual(plan.blockers,[])
  assert.equal(plan.text,plan.prefix+text)
  // The create left the diagram and its save log. Previews add nothing.
  const log=file=>readFileSync(join(dir,file+'.history.jsonl'),'utf8').trim().split('\n').map(line=>JSON.parse(line))
  assert.deepEqual(readdirSync(dir),[name,name+'.history.jsonl'])
  assert.deepEqual(log(name).map(e=>[e.event,e.action,e.contributor]),[['created','studio',null]])
  await request('workshopCopy',{name,to},409)
  await request('workshopCopy',{name,to,revision,text:'changed'},400)
  await request('create',{name:to,text:plan.text,workshopFrom:{name,revision}},400)
  assert.deepEqual(readdirSync(dir),[name,name+'.history.jsonl'])
  const update=await request('save',{name,revision,text:draft.text})
  await request('workshopCopy',{name,to,revision},409)
  const original=readFileSync(join(dir,name))
  const documentation=Buffer.from('{"version":1,"items":[]}')
  writeFileSync(join(dir,name+'.docs.json'),documentation)
  writeFileSync(join(dir,'Orphan.azweave.docs.json'),documentation)
  const source={name,revision:update.revision}
  await request('workshopCopy',{...source,to:'Orphan.azweave'},400)
  const checked=await request('workshopCopy',source)
  const made=await request('workshopCopy',{...source,to})
  assert.equal(made.revision,(await request('read',{name:to})).revision)
  await request('workshopCopy',{...source,to},409)
  assert.deepEqual(readFileSync(join(dir,name)),original)
  assert.deepEqual(readFileSync(join(dir,name+'.docs.json')),documentation)
  assert.equal(readFileSync(join(dir,to),'utf8'),checked.text)
  assert.deepEqual(readdirSync(dir).sort(),['Orphan.azweave.docs.json',name,name+'.docs.json',name+'.history.jsonl',to,to+'.history.jsonl'])
  // Studio's save and the refused copy of the stale revision are in the original's log; the copy starts its own.
  assert.deepEqual(log(name).map(e=>[e.event,e.action]),[['created','studio'],['saved','studio']])
  assert.deepEqual(log(to).map(e=>[e.event,e.action,e.copiedFrom,e.summary]),[['created','studio',source,`Workshop copy of "${name}"`]])
  assert.ok(!log(to).concat(log(name)).some(e=>JSON.stringify(e).includes('Agenda')))
})

test('read-only Studio can prepare proposals and Workshop copies without writing',async t=>{
  const {dir,request}=await studio(t,true)
  const name='Read only.d2'
  writeFileSync(join(dir,name),'# @layout elk\na -> b\n')
  const plan=await request('workshopCopy',{name})
  assert.deepEqual(plan.blockers,[])
  await request('workshopCopy',{name,revision:plan.revision,to:'Copy.azweave'},403)
  const spec=JSON.parse(readFileSync(new URL('../examples/Orders API private.spec.json',import.meta.url)))
  const clarifications=['Who will sign off?','Private margin note']
  const plain=await request('proposal',{spec,clarifications})
  const selected=await request('proposal',{spec,clarifications,retainClarifications:[clarifications[0]]})
  assert.deepEqual(plain.retained,[])
  assert.ok(!plain.text.includes(clarifications[0]))
  assert.equal(selected.retained[0].text,clarifications[0])
  assert.ok(!selected.text.includes(clarifications[1]))
  assert.deepEqual(selected.companion,plain.companion)
  assert.deepEqual(readdirSync(dir),[name])
})
