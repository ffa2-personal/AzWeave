import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {convertMermaid,exportMermaid,omittedRecords,omissionNotice,compiledD2Notice} from '../src/core/interchange.mjs'
import {compileAzWeave} from '../src/core/azweave.mjs'
import {inspect} from '../src/core/inspect.mjs'
import {references} from '../src/core/references.mjs'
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
test('Mermaid nodes named like D2 style keywords import under a safe ID',async()=>{
  for(const id of ['fill','Stroke','opacity','font','bold','italic','underline','shadow','multiple','filled']){
    const {text,idMap}=await convertMermaid(`flowchart LR\n  ${id}[Some ${id}] --> other[Other]\n`)
    assert.equal(idMap[id],'n_'+id)
    const d=await inspect(text)
    assert.equal(d.shapes.find(s=>s.id==='n_'+id).label,'Some '+id)
    assert.equal(d.edges.length,1)
  }
})
test('a Gantt schedule with pipes imports as one text block',async()=>{
  const lines=['  title Plan | Q1','  section A','  Task a || b :a1, 2024-01-01, 30d','  |']
  const {text,warnings}=await convertMermaid('gantt\n'+lines.join('\n')+'\n')
  assert.match(warnings.join(' '),/Gantt schedule imported as an editable text block/)
  assert.ok(text.startsWith('schedule: |||text\n'+lines.map(line=>'  '+line).join('\n')+'\n|||\n'),text)
  assert.deepEqual((await inspect(text)).shapes.map(s=>s.id),['schedule'])
  assert.deepEqual((await inspect((await convertMermaid('gantt\n  title Plan\n')).text)).shapes.map(s=>s.id),['schedule'])
})
test('a link to a shape that is not in the diagram is left out with a warning',async()=>{
  const refs=mark=>['{"title":"Gone","url":"https://x.test/","node":"zzz"}','{"title":"Kept","url":"https://y.test/","node":"a"}','{"title":"Whole","url":"https://z.test/"}'].map(json=>mark+' @ref '+json).join('\n')+'\n'
  const kept=[['Kept','a'],['Whole',undefined]],left=/The link "Gone" points to a shape that is not in the diagram, so it was left out\./
  const imported=await convertMermaid('flowchart LR\n  a[A] --> b[B]\n'+refs('%%'))
  assert.deepEqual(references(imported.text).map(r=>[r.title,r.node]),kept)
  assert.match(imported.warnings.join(' '),left)
  const exported=await exportMermaid('a: A\nb: B\na -> b\n'+refs('#'))
  assert.deepEqual(references(exported.text).map(r=>[r.title,r.node]),kept)
  assert.match(exported.warnings.join(' '),left)
  assert.doesNotMatch((await convertMermaid('flowchart LR\n  a[A]\n'+refs('%%').split('\n').slice(1).join('\n'))).warnings.join(' '),/left out/)
})
test('named entity codes import as characters in sequence text',async()=>{
  const {text}=await convertMermaid(`sequenceDiagram
  participant A as R#amp;D #lt;core#gt;
  participant B as Bob#apos;s
  alt total #gt; 5
    A->>B: 1 #lt; 2 #amp;lt; 3#nbsp;kg #hearts;
  else total #lt; 5
    B-->>A: done
  end
`)
  const d=await inspect(text)
  assert.equal(d.shapes.find(s=>s.id==='A').label,'R&D <core>')
  assert.equal(d.shapes.find(s=>s.id==='B').label,"Bob's")
  // One pass only: #amp;lt; is the text "&lt;", not "<". Unknown names stay as written.
  assert.ok(d.edges.some(e=>e.label==='1 < 2 &lt; 3\u00a0kg #hearts;'),JSON.stringify(d.edges.map(e=>e.label)))
  assert.match(text,/Alternative · total > 5"/)
  assert.match(text,/Alternative · total < 5"/)
})
test('an empty Gantt schedule is refused with a clear message',async()=>{
  for(const source of ['gantt','gantt\n\n   \n','%% note\ngantt\n','```mermaid\ngantt\n```'])
    await assert.rejects(convertMermaid(source),{message:'The Gantt schedule is empty. Add its title or tasks below the gantt line.'},source)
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
test('an export counts the AzWeave records it leaves out',async()=>{
  const source=readFileSync(new URL('./fixtures/evaluation/roundtrip/Fabrikam Field Service.azweave',import.meta.url),'utf8')
  const compiled=compileAzWeave(source),omitted=omittedRecords(compiled.model)
  assert.deepEqual(omitted,{decisions:5,questions:3,assumptions:2,requirementLinks:'unknown'})
  assert.equal(omissionNotice(omitted),'5 decisions, 3 questions and 2 assumptions are not included.')
  // A design without records, or no model at all, reports zero and stays quiet.
  const plain=omittedRecords(compileAzWeave('api: API {service: azure.app-service}').model)
  assert.deepEqual(plain,{decisions:0,questions:0,assumptions:0,requirementLinks:'unknown'})
  assert.deepEqual(omittedRecords(),plain)
  assert.equal(omissionNotice(plain),'')
  assert.equal(omissionNotice(),'')
  assert.equal(omissionNotice({decisions:1,questions:0,assumptions:0}),'1 decision is not included.')
  assert.equal(omissionNotice({decisions:0,questions:2,assumptions:1}),'2 questions and 1 assumption are not included.')
  // The counts travel beside the export. The export itself never changes.
  const exported=await exportMermaid(compiled.text)
  assert.deepEqual(Object.keys(exported),['text','warnings','idMap'])
  assert.ok(exported.warnings.every(w=>!/decision|question|assumption/i.test(w)))
  // The compiler keeps the private comment and presenter note, as the notice says.
  assert.match(compiledD2Notice,/source comments and presenter notes/)
  assert.match(compiled.text,/PRIVATE-COMMENT/)
  assert.match(compiled.text,/PRIVATE-PRESENTER-NOTE/)
  assert.doesNotMatch(exported.text,/PRIVATE/)
})
