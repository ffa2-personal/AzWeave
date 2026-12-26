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
test('Mermaid entity codes import as characters and survive a round trip',async()=>{
  const {text}=await convertMermaid('flowchart LR\n  a["He said #quot;hi#quot; and #35;1"] -->|"#lt;ok#gt; #amp; #9829;"| b[AT&T; x]\n')
  const d=await inspect(text)
  assert.equal(d.shapes.find(s=>s.id==='a').label,'He said "hi" and #1')
  assert.equal(d.shapes.find(s=>s.id==='b').label,'AT&T; x')
  assert.equal(d.edges[0].label,'<ok> & ♥')
  const label='Say "hi" #1 <b> & co; 100% | x &quot;'
  const mmd=await exportMermaid(`a: ${JSON.stringify(label)}\nb: B\na -> b: ${JSON.stringify(label)}\n`)
  const round=await inspect((await convertMermaid(mmd.text)).text)
  assert.equal(round.shapes.find(s=>s.id==='a').label,label)
  assert.equal(round.edges[0].label,label)
  const sequence=await convertMermaid('sequenceDiagram\n  participant A as Alice #quot;A#quot;\n  participant B as Bob\n  A->>B: Pay #35;1 &amp; go\n')
  assert.match(sequence.text,/"Alice \\"A\\""/)
  assert.match(sequence.text,/"Pay #1 & go"/)
})
test('Mermaid export keeps shapes whose quoted ID contains a dot',async()=>{
  const source='"api.contoso.com": Public API\ndb: DB\n"10.0.0.0/16": VNet {\n  vm: VM\n  "a.b": AB\n}\n"api.contoso.com" -> "10.0.0.0/16".vm: Calls\n"10.0.0.0/16"."a.b" -> db\n'
  const {text}=await exportMermaid(source)
  for(const label of ['Public API','DB','VNet','VM','AB'])assert.ok(text.includes(`"${label}"`),label+' is exported')
  assert.match(text,/ {2}subgraph \w+\["VNet"\]\n {4}\w+\["VM"\]\n {4}\w+\["AB"\]\n {2}end\n/)
  assert.match(text,/-->\|"Calls"\|/)
  const round=await inspect((await convertMermaid(text)).text)
  assert.equal(round.shapes.length,5)
  assert.equal(round.edges.length,2)
  const group=round.shapes.find(s=>s.label==='VNet').id
  assert.deepEqual(round.shapes.filter(s=>s.id.startsWith(group+'.')).map(s=>s.label).sort(),['AB','VM'])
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
