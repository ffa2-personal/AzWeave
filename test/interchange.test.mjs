import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {convertMermaid,exportMermaid} from '../src/core/interchange.mjs'
import {inspect} from '../src/core/inspect.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'

test.after(disposeD2)

test('flowchart migration preserves nested membership, arrows, icons and references',async()=>{
  const source=readFileSync(new URL('../examples/Fabric and Foundry.mmd',import.meta.url),'utf8')
  const {text,idMap}=await convertMermaid(source)
  assert.equal(idMap.lake,'fabric_platform.lake')
  const d=await inspect(text)
  assert.equal(d.references[1].node,idMap.lake)
  assert.equal(d.shapes.find(s=>s.id===idMap.lake).icon,'fabric:lakehouse')
  assert.ok(d.edges.some(e=>e.src==='ai'&&e.dst===idMap.agent&&e.label==='queries'))
  const mmd=await exportMermaid(text)
  const round=await inspect((await convertMermaid(mmd.text)).text)
  assert.equal(round.edges.length,d.edges.length)
  assert.equal(round.shapes.filter(n=>n.icon).length,6)
  assert.equal(round.edges.find(e=>e.src==='ai').label,'queries')
})
test('unsupported and malformed Mermaid input does not create a partial diagram',async()=>{
  await assert.rejects(convertMermaid('pie\n "Success": 50'),/Expected/)
  await assert.rejects(convertMermaid('flowchart TD\n A -->'),/Mermaid line/)
})
test('sequence and architecture inputs preserve messages and groups',async()=>{
  const sequence=await convertMermaid(readFileSync(new URL('../examples/User login.mmd',import.meta.url),'utf8'))
  assert.doesNotMatch(sequence.warnings.join(' '),/flattened/)
  assert.equal(sequence.text.match(/shape: edge-group/g)?.length,2)
  const round=await exportMermaid(sequence.text)
  assert.match(round.text,/App->>Server: Verify credentials\s+alt Valid credentials\s+Server-->>App: Session created\s+App-->>User: Show dashboard\s+else Invalid credentials\s+Server-->>App: Access denied\s+App-->>User: Try again\s+end/)
  assert.equal((await convertMermaid(round.text)).text,sequence.text)
  const arch=await convertMermaid('architecture-beta\ngroup cloud(cloud)[Cloud]\nservice db(database)[SQL] in cloud\nservice app(server)[App]\napp:R --> L:db')
  assert.equal((await inspect(arch.text)).edges[0].dst,'cloud.db')
})
test('lint detects incorrect icon codes and stale dotted targets',async()=>{
  const d=await inspect('db: DB {icon: "fabric:unknown"}\n# @ref {"title":"Docs","url":"https://example.org","node":"gone"}')
  assert.deepEqual(d.warnings.map(w=>w.code).sort(),['missing_reference_node','unknown_icon'])
})
