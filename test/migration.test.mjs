import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {previewMigration} from '../src/core/migration.mjs'
import {disposeD2,runD2} from '../src/core/d2-engine.mjs'
import {compileAzWeave} from '../src/core/azweave.mjs'
import {upsertRecord} from '../src/core/azweave-records.mjs'
import {answerQuestion} from '../src/core/workshop.mjs'
import {setField} from '../src/core/azweave-edit.mjs'

after(disposeD2)
test('preview only changes the version and preserves CRLF, comments, exact source and graph IDs',async()=>{
  for(const head of ['','# azweave: 0.1\r\n','# note\r\n# azweave:  0.2  \r\n','# azweave: 0.3\r\n','# azweave: 0.4\r\n','# azweave: 0.5\r\n','# azweave: 0.6\r\n']){
    const rest='# @layout elk\r\napi -> db: Write\r\n'
    const result=await previewMigration({text:head+rest})
    assert.deepEqual(result.blockers,[])
    assert.deepEqual(result.topology.before,result.topology.after)
    assert.equal(result.text,(head?head.replace(/0\.[123456]/,'0.7'):'# azweave: 0.7\r\n')+rest)
    const twice=await previewMigration(result)
    assert.equal(twice.changed,false)
    assert.equal(twice.headerEdit,null)
    assert.deepEqual(twice.summary,[])
  }
})
test('migration with reinterpreted children blocks the edit and reports lost targets',async()=>{
  const text='# @layout elk\ndecisions: {choice: Example}\napi -> decisions'
  const result=await previewMigration({text})
  assert.ok(result.blockers.length)
  assert.equal(result.text,undefined)
  assert.ok(result.topology.before.nodes.includes('decisions.choice'))
  assert.ok(!result.topology.after.nodes.includes('decisions.choice'))
  await assert.rejects(previewMigration({text:'# azweave: 0.8\na'}),/Unsupported/)
  await assert.rejects(previewMigration({text:'# azweave: 0.1\n# azweave: 0.2\na'}),/single/)
})
test('named operation survives workshop promotion, endpoint rename and a reverse call',async()=>{
  const source='# azweave: 0.3\n# @layout elk\napi: {service: azure.app-service; owner: Apps}\napi -> db: Read\ndb <- api: Write {operation: write}\n'
  const {text}=upsertRecord(source,{kind:'question',label:'Private?',fields:{on:'operation:write',rule:'private-dns'}})
  const q=compileAzWeave(text).model.questions[0]
  assert.equal(q.owner,'Apps')
  const decided=answerQuestion(text,q,'Yes',true)
  const renamed=await runD2({sourceFormat:'azweave',text:decided,move:{ids:['db'],rename:'orders'}})
  assert.equal(renamed.text.match(/on: "operation:write"/g).length,2)
  const model=compileAzWeave(renamed.text).model
  for(const r of [...model.decisions,...model.questions])assert.deepEqual(r.on,{operation:'write',src:'api',dst:'orders'})
  assert.throws(()=>setField(decided,{edge:{operation:'write'},field:'operation',value:null}),/Unknown operation/)
  assert.throws(()=>setField('api -> db',{edge:{src:'api',dst:'db'},field:'operation',value:'write'}),/0\.3/)
  assert.throws(()=>upsertRecord('api -> db',{kind:'question',label:'Write?',fields:{on:'operation:write'}}),/0\.3/)
})
