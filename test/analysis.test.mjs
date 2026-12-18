import test from 'node:test'
import assert from 'node:assert/strict'
import {D2} from '@d2lang/d2'
import {disposeD2,runD2} from '../src/core/d2-engine.mjs'
import {inspect,inspectArchitecture} from '../src/core/inspect.mjs'
import {preview} from '../src/server/preview.mjs'
import {review} from '../src/intelligence/intelligence.mjs'
import {designSummary} from '../src/core/summary.mjs'
import {compareDesigns} from '../src/core/semantic-diff.mjs'
import {buildContract} from '../src/core/implementation-contract.mjs'

test.after(disposeD2)
const format='azweave'
const source=`# azweave: 0.2
# @layout tala
direction: right
app: {service: azure.app-service}
db: {service: azure.sql-database}
app -> db: Read {authentication: managed-identity}
app -> db: Write {authentication: key}`
const calls=t=>{
  const mock=t.mock.method(D2.prototype,'compile')
  return ()=>mock.mock.calls.map(c=>c.arguments[1].layout)
}

test('a fresh TALA preview supplies review, comparison and handoff with no extra layout',async t=>{
  const text=source+'\n# @story [{"mode":"all","title":"Data","notes":"","caption":"","ids":[]}]'
  const shown=await preview({text,sourceFormat:format,wait:true})
  assert.equal(shown.layout,'tala')
  const layouts=calls(t)
  const first=await review(text,{format})
  assert.deepEqual(first.flows,shown.edges)
  assert.deepEqual(first.flows.map(e=>e.label),['Read','Write'])
  assert.deepEqual(first.model,shown.model)
  first.model.connections[0].authentication='changed'
  first.warnings.push({code:'changed'})
  shown.model.services.length=0
  const next=await inspect(text,{format,includeD2:true,expectedNodes:['absent']})
  assert.equal(next.layout,'tala')
  assert.equal(next.direction,'right')
  assert.equal(next.compiledD2,shown.compiledD2)
  assert.equal(next.model.services.length,2)
  assert.equal(next.model.connections[0].authentication,'managed-identity')
  assert.deepEqual(next.warnings.map(w=>w.code),['missing_expected_node'])
  assert.equal(next.expectationsMet,false)
  assert.equal((await inspect(text,{format})).compiledD2,undefined)
  assert.deepEqual((await designSummary(text,{format})).warnings,[])
  assert.deepEqual((await compareDesigns({text,format},{text,format})).summary,[])
  const contract=await buildContract({source:text,companion:{schemaVersion:1,requirements:[]}},{state:'draft',asOf:'2026-01-01T00:00:00Z'})
  assert.equal(contract.manifest.state,'draft')
  assert.deepEqual(layouts(),[])
})

test('analysis shares in-flight compilation, isolates languages and leaves actual layout checks exact',async t=>{
  const layouts=calls(t)
  const [a,b]=await Promise.all([review(source,{format}),review(source,{format})])
  assert.deepEqual(layouts(),['elk'])
  assert.deepEqual(a,b)
  assert.notEqual(a.model,b.model)
  const exact=await inspect(source,{format})
  assert.equal(exact.layout,'tala')
  assert.deepEqual(exact.edges,a.flows)
  assert.deepEqual(exact.model,a.model)
  assert.deepEqual(await review(source,{format}),a)
  assert.deepEqual(layouts(),['elk','tala'])
  const changed=source.replace('authentication: key','authentication: certificate')
  assert.equal((await review(changed,{format})).model.connections[1].authentication,'certificate')
  const text='# @layout elk\na -> b: Check'
  const semantic=await review(text,{format})
  const plain=await review(text,{format:'d2'})
  assert.equal(semantic.model.connections.length,1)
  assert.equal(plain.model,undefined)
  assert.deepEqual(layouts(),['elk','tala','elk','elk','elk'])
})

test('preview inventories include board names, hidden warnings stay separate, pins use real geometry',async t=>{
  const text=`# @layout elk
a -> b
layers: {detail: {x -> y}}
# @story [{"mode":"all","title":"Detail","notes":"","caption":"","ids":[],"board":"[\\"layers\\",\\"detail\\"]"}]`
  await preview({text})
  const layouts=calls(t)
  const data=await review(text)
  assert.deepEqual(data.boards,[{kind:'layers',name:'detail'}])
  assert.deepEqual(data.warnings,[])
  assert.deepEqual(layouts(),[])
  const pinned='# @layout tala\na\nb\n# @azweave {"version":1,"positions":{"a":[20,20],"b":[20,20]}}'
  const interim=await preview({text:pinned,wait:true},{budget:1})
  assert.equal(interim.layout,'elk')
  const report=await review(pinned)
  assert.deepEqual(report.warnings.map(w=>w.code),['overlap'])
  assert.deepEqual(layouts(),['elk','tala'])
})

test('a stalled check cannot hold up drawing, and an unsuccessful check can be retried',async t=>{
  const original=D2.prototype.compile
  const started=Promise.withResolvers(),release=Promise.withResolvers()
  let attempts=0
  t.mock.method(D2.prototype,'compile',async function(text,options){
    if(text.includes('slow')&&++attempts===1){
      started.resolve()
      await release.promise
      throw Error('Temporary failure')
    }
    return original.call(this,text,options)
  })
  const text='# @layout elk\nslow -> target'
  const failed=assert.rejects(review(text),/Temporary failure/)
  await started.promise
  let timer
  try{
    const result=await Promise.race([runD2({text:'# @layout elk\nother -> view'}),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Drawing queued behind analysis')),10000)})])
    assert.equal(result.edges.length,1)
  }finally{
    clearTimeout(timer)
    release.resolve()
    await failed
  }
  assert.equal((await inspectArchitecture(text)).edges.length,1)
  assert.equal(attempts,2)
})
