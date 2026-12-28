// Evaluation, not a product test: architecture source and round-trip integrity.
//
// baseline.json holds what the product was observed to do when this evaluation
// was written. These are observations, not targets: when the product improves
// (or a format gains a place for something), run
//   node scripts/evaluation/roundtrip.mjs --all
// review the difference and change the baseline deliberately.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {observeAll,properties} from '../scripts/evaluation/roundtrip.mjs'

const baseline=JSON.parse(readFileSync(new URL('./fixtures/evaluation/roundtrip/baseline.json',import.meta.url),'utf8'))
let observed
test.before(async()=>{observed=await observeAll()})
const row=id=>observed.rows.find(r=>r.id===id)

test('every transition reports all six properties with a known outcome',()=>{
  const transitions=['T1','T2','T3','T4','T5','T6','T7','T8a','T8b','T8c','T8d','T9a','T9b','T9c']
  assert.deepEqual(observed.rows.map(r=>r.id),transitions.flatMap(t=>properties.map(p=>`${t}.${p}`)))
  for(const r of observed.rows){
    assert.equal(r.suite,'roundtrip')
    assert.ok(['preserved','lost','changed','not-carried','untested'].includes(r.observed),r.id)
    assert.ok(Array.isArray(r.lost)&&typeof r.note==='string'&&r.note,r.id)
    // An outcome always names what it is about.
    if(r.observed==='lost')assert.ok(r.lost.length,r.id)
    if(r.observed==='changed')assert.ok(r.changed.length,r.id)
    if(r.observed==='preserved')assert.deepEqual([r.lost,r.changed],[[],[]],r.id)
  }
})
test('natural language to AzWeave stays untested, with the reason',()=>{
  for(const property of properties){
    assert.equal(row(`T1.${property}`).observed,'untested')
    assert.match(row(`T1.${property}`).note,/language model/)
  }
})
// The supported editable round trips. A loss here would be a product defect, so
// these are asserted outright and not only through the baseline.
for(const transition of ['T2','T3','T4'])for(const property of ['identifiers','decisionStatus','rationale'])
  test(`${transition} loses no ${property}`,()=>{
    const {observed:outcome,lost,changed}=row(`${transition}.${property}`)
    assert.deepEqual({outcome,lost,changed},{outcome:'preserved',lost:[],changed:[]})
  })
test('the observed matrix equals the recorded baseline',()=>{
  // Baseline observations, to be changed deliberately when the product improves.
  const matrix=rows=>Object.fromEntries(rows.map(r=>[r.id,r.observed]))
  assert.deepEqual(matrix(observed.rows),matrix(baseline.rows))
  assert.deepEqual(observed.rows,baseline.rows)
})
test('the explicit Mermaid and D2 loss lists equal the recorded baseline',()=>{
  // Baseline observations, to be changed deliberately when the product improves.
  assert.deepEqual(Object.keys(observed.explicitLosses),['T8','T9'])
  assert.deepEqual(observed.explicitLosses,baseline.explicitLosses)
  // Interchange never carries the decision record: say so in plain sight.
  for(const leg of ['AzWeave → Mermaid export','AzWeave → Mermaid → D2 → AzWeave'])
    assert.ok(baseline.explicitLosses.T8[leg].some(line=>/^decision rationale: 5 of 5 lost/.test(line)),leg)
  assert.ok(baseline.explicitLosses.T9['AzWeave → compiled D2'].some(line=>/^decision rationale: 5 of 5 lost/.test(line)))
})
