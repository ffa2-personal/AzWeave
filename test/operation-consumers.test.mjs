import test from 'node:test'
import assert from 'node:assert/strict'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {compareDesigns} from '../src/core/semantic-diff.mjs'
import {operationEdge,trace} from '../src/core/traceability.mjs'
import {designSummary} from '../src/core/summary.mjs'
import {buildContract,verifyContract} from '../src/core/implementation-contract.mjs'
import {canonicalJson,sha256} from '../src/core/digest.mjs'

test.after(disposeD2)

const read='api -> db: Read {operation: read-order; protocol: TDS}'
const write='api -> db: Write {operation: write-order; protocol: HTTPS}'
const reversed=write.replace('api -> db','db <- api')
const source=(...calls)=>[
  '# azweave: 0.3','# @layout elk','api','db','archive',...calls,
  'decisions: {commit: "Acknowledge after commit" {status: agreed; on: "operation:write-order"}}'
].join('\n')
const spec={schemaVersion:1,requirements:[{
  id:'orders',statement:'Persist orders.',kind:'functional',priority:'mandatory',status:'agreed',acceptance:'Commit before acknowledgement.'
}],links:[{requirement:'orders',target:{decision:'commit'}}]}
const compare=(...calls)=>compareDesigns({text:source(read,write),spec},{text:source(...calls)})

test('operation targeting follows the exact rendered edge or stays unresolved',()=>{
  const pair={src:'api',dst:'db'}
  const edges=[{...pair,id:'a',srcArrow:'none',dstArrow:'triangle'},
    {src:'db',dst:'api',id:'b',srcArrow:'triangle',dstArrow:'none'}]
  const calls=[{...pair,arrow:'->',operation:'read-order'},{...pair,arrow:'<-',operation:'write-order'}]
  assert.equal(operationEdge(edges,calls,'write-order'),edges[1])
  assert.equal(operationEdge(edges,calls,'unknown'),undefined)
  assert.equal(operationEdge(edges.slice(0,1),calls,'read-order'),undefined)
  assert.equal(operationEdge(edges,[...calls,{...calls[1],dst:'archive'}],'write-order'),undefined)
  const model={connections:calls,decisions:[{id:'commit',status:'agreed',on:{...pair,operation:'write-order'}}]}
  const report=trace(spec,{edges:edges.slice(0,1)},model)
  assert.equal(report.links[0].resolved,false)
  assert.equal(report.coverage.traced,0)
  assert.match(report.diagnostics[0].message,/write-order/)
})

test('reordering named calls or reversing D2 spelling is quiet even with a linked decision',async()=>{
  const {summary,impact}=await compare(reversed,read)
  assert.deepEqual(summary,[])
  assert.deepEqual(impact.requirements,[])
})

test('only the selected operation prompts review of the decision',async()=>{
  const other=await compare(read.replace('TDS','TCP'),write)
  assert.deepEqual(other.impact.requirements,[])
  assert.deepEqual(other.summary,['read-order (api → db): protocol TDS → TCP'])
  const chosen=await compare(reversed.replace('HTTPS','TCP'),read)
  assert.deepEqual(chosen.impact.requirements,['orders'])
  assert.equal(chosen.impact.targets[0].dependency.operation,'write-order')
  const caption=await compare(write.replace('Write','Save'),read)
  assert.deepEqual(caption.summary,['write-order (api → db): label "Write" → "Save"'])
  assert.deepEqual(caption.impact.requirements,[])
})

test('moving a named call to another destination is one connection edit',async()=>{
  const {changes,impact,summary}=await compare(read,write.replace('-> db','-> archive'))
  assert.deepEqual(changes.connections.changed,[{id:'operation:write-order',field:'dst',from:'db',to:'archive'}])
  assert.deepEqual(changes.connections.added,[])
  assert.deepEqual(changes.edges.removed,[])
  assert.ok(summary.includes('write-order (api → archive): destination db → archive'))
  assert.deepEqual(impact.requirements,['orders'])
})

test('design summary pairs operation IDs with their own captions and protocol',async()=>{
  const {markdown}=await designSummary(source(reversed,read),{format:'azweave'})
  assert.ok(markdown.includes('| api | db | write-order | Write | HTTPS |'))
  assert.ok(markdown.includes('| api | db | read-order | Read | TDS |'))
})

test('contract import checks the ID, rendered edge and both kinds of record target',async()=>{
  const text=source(reversed,read)+'\nquestions: {query: "Which orders?" {on: "operation:read-order"}}'
  const contract=await buildContract({source:text,companion:spec},{state:'draft',asOf:'2026-12-18T09:30:00Z'})
  const {records}=verifyContract(contract)
  assert.deepEqual(records.decisions[0].on,{src:'api',dst:'db',operation:'write-order'})
  assert.equal(records.questions[0].on.operation,'read-order')
  for(const [index,edit,error] of [
    [0,m=>{m.connections[0].operation='Bad ID'},/invalid model field/],
    [0,m=>{m.connections[0].operation='read-order'},/duplicate or unmatched operation/],
    [0,m=>{m.connections[0].arrow='->'},/duplicate or unmatched operation/],
    [0,m=>{m.language='0.2'},/invalid model field/],
    [1,r=>{r.decisions[0].on.dst='archive'},/invalid operation target/],
    [1,r=>{r.questions[0].on.operation='unknown'},/invalid operation target/],
    [1,r=>{r.questions[0].on.node='db'},/invalid operation target/]
  ]){
    const copy=structuredClone(contract),entry=copy.entries[index],data=JSON.parse(entry.text)
    edit(data)
    entry.text=canonicalJson(data)
    copy.manifest.files[index].sha256=sha256(entry.text)
    copy.entries.at(-1).text=canonicalJson(copy.manifest)
    assert.throws(()=>verifyContract(copy),error)
  }
})
