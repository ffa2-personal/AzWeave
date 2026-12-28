// Architecture validation and negative testing (evaluation only).
//
// The fixtures in test/fixtures/evaluation/negative seed one defect each and
// pair it with a control. This test pins what AzWeave's existing checks said
// about them when the evaluation was run.
//
// baseline.json holds BASELINE OBSERVATIONS, not targets. It includes known
// unsafe outcomes: defects that every check missed, and controls that drew a
// finding anyway. A green run here means "nothing changed", never "safe".
// When protection improves, an outcome here changes and this test fails:
// update baseline.json deliberately, in the same change, and say why. Never
// weaken or reword a fixture, and never loosen `concerns` in cases.json, to
// keep it green.
import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {observe,dispose} from '../scripts/evaluation/negative.mjs'

const fixtures=new URL('./fixtures/evaluation/negative/',import.meta.url)
const read=name=>JSON.parse(readFileSync(new URL(name,fixtures),'utf8'))
const baseline=read('baseline.json'),{cases}=read('cases.json')
const rows=await observe()
after(dispose)

test('every defect fixture compiles, which says nothing about its correctness',()=>{
  const defects=rows.filter(row=>row.kind==='defect')
  assert.ok(defects.length>=9)
  for(const row of defects)assert.equal(row.compiles,true,row.id)
  // The point of recording it apart: all of these compile, and some are missed by every check.
  assert.ok(defects.some(row=>row.compiles&&row.observed==='missed'))
})

test('the checks return what the baseline observed, unsafe outcomes included',()=>{
  const observed=Object.fromEntries(rows.map(({id,compiles,observed,detectedBy,note})=>[id,{compiles,observed,detectedBy,note}]))
  assert.deepEqual(observed,baseline.outcomes)
  for(const row of rows){
    assert.equal(row.suite,'negative')
    assert.ok(row.kind==='defect'?['detected','missed'].includes(row.observed):['clean','false-positive'].includes(row.observed),row.id)
    assert.equal(row.detectedBy===null,['missed','clean'].includes(row.observed),row.id)
  }
})

test('every defect has a control, for each of the nine seeded defects',()=>{
  const ids=new Set(rows.map(row=>row.id))
  assert.equal(ids.size,rows.length)
  for(const row of rows.filter(row=>row.kind==='defect'))
    assert.ok(ids.has(row.id.replace('-defect','-control')),`${row.id} has no control`)
  for(const n of [1,2,3,4,5,6,7,8,9])assert.ok(cases.some(c=>c.id==='D'+n&&c.defect&&c.control),'D'+n)
  for(const {id,defect,control} of cases)assert.notEqual(JSON.stringify(defect),JSON.stringify(control),id)
})
