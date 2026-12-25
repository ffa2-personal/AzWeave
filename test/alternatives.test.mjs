import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {compareAlternatives} from '../src/core/alternatives.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'

test.after(disposeD2)

const example=name=>readFileSync(new URL('../examples/'+name,import.meta.url),'utf8')
const web=example('Orders API (App Service).azweave'),containers=example('Orders API (Container Apps).azweave')
const rules=findings=>findings.map(f=>f.id)
const codes=result=>result.warnings.map(w=>w.code)
const companion=(changes={})=>({schemaVersion:1,requirements:[{id:'orders-recovery',statement:'Orders survive a zone outage.',
  kind:'quality',priority:'mandatory',status:'agreed',acceptance:'A restore test loses at most 15 minutes of orders.',...changes}]})

test('the App Service and Container Apps examples separate their own findings from the shared SQL ones',async()=>{
  const result=await compareAlternatives({text:web},{text:containers})
  assert.ok(rules(result.onlyA).includes('web-baseline'))
  assert.ok(rules(result.onlyA).includes('managed-sql'))
  assert.ok(!rules(result.onlyB).includes('web-baseline'))
  for(const id of ['restore','least-privilege'])assert.ok(result.shared.some(f=>f.id===id&&f.ids.includes('db')),id)
  assert.ok(result.diff.summary.some(line=>/^api: service azure\.app-service → azure\.container-apps$/.test(line)),result.diff.summary.join('\n'))
  assert.deepEqual(result.requirements,{same:['availability','recovery-point'],differs:[],values:{}})
  assert.deepEqual(result.warnings,[])
  assert.equal(result.companions,null)
  for(const f of [...result.onlyA,...result.onlyB,...result.shared])assert.ok(f.rationale&&f.sources.length,f.id)
  assert.ok(!('winner' in result)&&!('score' in result))
})

test('swapping the sides swaps the findings',async()=>{
  const one=await compareAlternatives({text:web},{text:containers}),two=await compareAlternatives({text:containers},{text:web})
  assert.deepEqual(rules(one.onlyA),rules(two.onlyB))
  assert.deepEqual(rules(one.onlyB),rules(two.onlyA))
  assert.deepEqual(rules(one.shared).sort(),rules(two.shared).sort())
})

test('different goals are listed and flagged before the findings are read',async()=>{
  const result=await compareAlternatives({text:web},{text:containers.replace('recovery-point: "15m"','recovery-point: "5m"')})
  assert.deepEqual(result.requirements.differs,['recovery-point'])
  assert.deepEqual(result.requirements.values,{'recovery-point':{a:'15m',b:'5m'}})
  assert.deepEqual(codes(result),['different-goals'])
  assert.match(result.warnings[0].message,/recovery-point \(A: 15m, B: 5m\)/)
  // The rule applies to both, and each side keeps the evidence it was read from.
  const restore=result.shared.find(f=>f.id==='restore')
  assert.match(restore.evidence,/15m/)
  assert.match(restore.inB.evidence,/5m/)
  const missing=await compareAlternatives({text:web},{text:containers.replace('  recovery-point: "15m"\n','')})
  assert.deepEqual(missing.requirements.values,{'recovery-point':{a:'15m',b:null}})
  assert.match(missing.warnings[0].message,/B: not declared/)
})

test('a design compared with itself has nothing on one side only',async()=>{
  const result=await compareAlternatives({text:web,spec:companion()},{text:web,spec:companion()})
  assert.deepEqual([result.onlyA,result.onlyB,result.diff.summary,result.warnings],[[],[],[],[]])
  assert.ok(result.shared.length)
  assert.ok(result.shared.every(f=>!f.inB))
  assert.deepEqual(result.companions.comparison,{same:['orders-recovery'],differs:[],onlyA:[],onlyB:[]})
})

test('findings follow a renamed shape',async()=>{
  const renamed=web.replace('db: "Orders database"','store: "Orders database"').replace('api -> db','api -> store')
  const result=await compareAlternatives({text:web},{text:renamed})
  assert.deepEqual(result.diff.changes.shapes.renamed,[{from:'db',to:'store'}])
  assert.deepEqual([result.onlyA,result.onlyB],[[],[]])
})

test('repeated findings on one path are paired once each',async()=>{
  const twice='a -> b\na -> b\n',once='a -> b\n'
  const result=await compareAlternatives({text:twice},{text:once})
  assert.deepEqual([rules(result.onlyA),rules(result.onlyB),rules(result.shared)],[['flow-labels'],[],['flow-labels']])
})

test('a changed acceptance criterion is flagged even when the inline goals match',async()=>{
  const result=await compareAlternatives({text:web,spec:companion()},
    {text:containers,spec:JSON.stringify(companion({acceptance:'A restore test loses no orders.',owner:'Data team'}))})
  assert.deepEqual(result.requirements.differs,[])
  assert.deepEqual(codes(result),['different-requirements'])
  assert.match(result.warnings[0].message,/orders-recovery/)
  assert.deepEqual(result.companions.comparison.differs,[{id:'orders-recovery',field:'acceptance',
    a:'A restore test loses at most 15 minutes of orders.',b:'A restore test loses no orders.'}])
})

test('a requirement in one companion only is named with its side',async()=>{
  const spec=companion()
  spec.requirements.push({id:'no-passwords',statement:'No stored passwords.',kind:'constraint',priority:'mandatory',status:'proposed'})
  const result=await compareAlternatives({text:web,spec:companion()},{text:containers,spec})
  assert.deepEqual(result.companions.comparison.onlyB,['no-passwords'])
  assert.match(result.warnings[0].message,/only in B: no-passwords/)
})

test('a missing or unreadable companion is flagged and never borrowed from the other side',async()=>{
  const missing=await compareAlternatives({text:web,spec:companion()},{text:containers})
  assert.deepEqual(missing.companions,{a:'read',b:'missing',comparison:null})
  assert.deepEqual(codes(missing),['missing-companion'])
  assert.match(missing.warnings[0].message,/Alternative B/)
  const broken=await compareAlternatives({text:web,spec:companion()},{text:containers,spec:'{'})
  assert.deepEqual(broken.companions,{a:'read',b:'unread',comparison:null})
  assert.deepEqual(broken.diagnostics.map(d=>[d.side,d.code]),[['b','invalid-json']])
  assert.deepEqual(codes(broken),['unread-companion'])
})

test('a D2 comparison makes no claim about requirements',async()=>{
  const d2='api: API\ndb: Database\napi -> db: Query\n'
  for(const other of [{text:d2.replace('Query','Read orders')},{text:web}]){
    const result=await compareAlternatives({text:d2},other)
    assert.equal(result.requirements,null)
    assert.equal(result.companions,null)
    assert.deepEqual(codes(result),['graph-only'])
    assert.doesNotMatch(JSON.stringify(result),/coverage|traced/i)
  }
  await assert.rejects(compareAlternatives({text:web,spec:companion()},{text:d2,spec:companion()}),/^Error: Alternative B: a requirements companion needs an \.azweave design/)
})

test('input errors name the side',async()=>{
  await assert.rejects(compareAlternatives({text:web},{text:' '}),/Alternative B: supply the design as text/)
  await assert.rejects(compareAlternatives({text:web},undefined),/Alternative B/)
  await assert.rejects(compareAlternatives({text:'a -> {'},{text:web}),/Alternative A: /)
})
