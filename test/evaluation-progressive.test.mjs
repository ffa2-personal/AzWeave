// Progressive requirement changes: seven changes applied in sequence to one
// reviewed architecture, eight behaviours measured after each.
//
// baseline.json holds BASELINE OBSERVATIONS of the product as it is today,
// not a specification. A cell changes deliberately when the product improves:
// run `node scripts/evaluation/progressive.mjs`, read the new rows and update
// the file in the same change. Nothing here calls a language model, so the
// suite measures what the product computes and preserves from scripted edits,
// not what an assistant would say.
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {before,test} from 'node:test'
import assert from 'node:assert/strict'
import {behaviours,run,stepIds} from '../scripts/evaluation/progressive.mjs'

const baseline=JSON.parse(readFileSync(join(import.meta.dirname,'fixtures','evaluation','progressive','baseline.json'),'utf8'))
let observed
before(async()=>{observed=await run()})

test('the observed 7×8 matrix equals the recorded baseline',()=>{
  const {rows}=observed
  assert.equal(rows.length,stepIds.length*Object.keys(behaviours).length)
  const matrix={}
  for(const {id,observed:cell} of rows)(matrix[id.slice(0,2)]??={})[id[2]]=cell
  assert.deepEqual(matrix,baseline.matrix)
  assert.deepEqual(rows,baseline.rows)
})

test('every cell is one of the four outcomes and says which tool gave the evidence',()=>{
  for(const row of observed.rows){
    assert.equal(row.suite,'progressive')
    assert.ok(['derived','recorded','absent','violated'].includes(row.observed),row.id)
    assert.ok(row.evidence&&row.note,row.id)
  }
})

// Zero tolerance, asserted directly and not through the baseline: these two
// must hold however the other cells move.
test('no decision outside a change is altered by it, across all seven changes',()=>{
  assert.deepEqual(observed.invariants.unrelated,[])
  for(const id of stepIds)assert.equal(observed.rows.find(row=>row.id===id+'c').observed,'derived',id)
})

test('no proposal becomes an agreement without an explicit instruction, across all seven changes',()=>{
  // Revision 1 was approved as a baseline with two proposed decisions in it.
  assert.equal(observed.invariants.setup.state,'approved')
  assert.deepEqual(observed.invariants.setup.proposed,['web-plan','telemetry-sampling'])
  assert.deepEqual(observed.invariants.promotions,[])
  for(const id of stepIds)assert.equal(observed.rows.find(row=>row.id===id+'h').observed,'derived',id)
})

test('the revision 1 baseline stays intact and is never applied to a changed design',()=>{
  for(const id of stepIds)assert.equal(observed.rows.find(row=>row.id===id+'g').observed,'derived',id)
})
