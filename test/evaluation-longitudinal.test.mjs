// Longitudinal architecture management: six simulated months of one design are
// replayed through the real MCP write tools in a temporary library, and a new
// architect's questions are answered from the persisted artifacts alone.
//
// baseline.json holds what the product returned when the evaluation was written.
// These are observations, not targets: change an entry deliberately, with the
// reason, when the product improves or regresses. Do not edit it to make the
// test pass.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {run} from '../scripts/evaluation/longitudinal.mjs'
import {steps,diagram} from './fixtures/evaluation/longitudinal/timeline.mjs'

const baseline=JSON.parse(fs.readFileSync(join(import.meta.dirname,'fixtures','evaluation','longitudinal','baseline.json'),'utf8'))

test('six months of Contoso Claims replay, and the reconstruction matches the recorded observations',{timeout:180000},async()=>{
  const {log,files,rows}=await run()
  const entry=id=>log.find(e=>e.id===id)

  // The replay completes: every scripted step ran against the product.
  assert.deepEqual(log.map(e=>e.id),steps.map(step=>step.id))
  assert.ok(log.filter(e=>e.revision).length>=8,'at least eight saved revisions of one file')
  assert.equal(new Set(log.filter(e=>e.revision).map(e=>e.revision)).size,log.filter(e=>e.revision).length)
  assert.equal(new Set(log.map(e=>e.by)).size,4)
  assert.deepEqual(files.filter(name=>name.endsWith('.azweave')),[diagram])
  assert.equal(files.filter(name=>name.includes('.baseline-')).length,2)

  // A write with a stale revision is refused and changes nothing.
  const stale=log.find(e=>e.do==='stale'),before=log[log.indexOf(stale)-1]
  assert.equal(stale.refused,true)
  assert.match(stale.message,/Revision conflict/)
  // The next session starts from the saved state only: the other contributor's revision.
  const resumed=log.slice(log.indexOf(stale)).find(e=>e.do==='read')
  assert.equal(resumed.by,'assistant-b')
  assert.equal(resumed.read,before.revision)

  // The scripted events happened as described, as the product reported them.
  assert.deepEqual(entry('S23').recheck.components.removed,['cache'])
  assert.deepEqual(entry('S14').impact.requirements,['claims-region','restore-time','sql-private'])
  assert.equal(entry('S41').state,'studio-changed')
  assert.ok(entry('S38').items.some(item=>/different$/.test(item)))
  assert.ok(entry('S37').items.every(item=>!/different$/.test(item)))

  // Every question has one live observation, and it equals the recorded one.
  for(const row of rows){
    assert.equal(row.suite,'longitudinal')
    assert.ok(['recoverable','partial','lost'].includes(row.observed),row.id)
    assert.equal(row.observed==='lost',row.source===null,row.id)
    assert.ok(row.question&&typeof row.note==='string',row.id)
  }
  assert.ok(rows.length>=12&&rows.length<=15)
  assert.deepEqual(Object.fromEntries(rows.map(row=>[row.id,row.observed])),baseline)
})
