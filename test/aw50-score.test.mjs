import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const script=join(import.meta.dirname,'..','scripts','aw50-score.mjs')
const worksheet=()=>JSON.parse(execFileSync(process.execPath,[script],{encoding:'utf8'}))
// Every row observed within ten minutes with all gates passed. Rivals draw a more polished
// diagram (visual 4) but are weaker on discovery, decisions, change and handoff (2).
// AzWeave is presentable (visual 3) and rated 4 elsewhere.
const weaker=['discovery','decisions','change','handoff']
const filled=()=>worksheet().map(row=>({...row,version:'1',reviewer:'R1',evidence:'notes/'+row.scenario,seconds:300,
  ratings:Object.fromEntries(Object.keys(row.ratings).map(k=>[k,row.tool==='AzWeave'?(k==='visual'?3:4):(weaker.includes(k)?2:4)])),
  gates:Object.fromEntries(Object.keys(row.gates).map(k=>[k,true]))}))
const only=(rows,tool,change)=>rows.map(row=>row.tool===tool?change(row):row)
function score(t,rows){
  const dir=mkdtempSync(join(tmpdir(),'aw50-score-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=join(dir,'round.json')
  writeFileSync(path,JSON.stringify(rows))
  const run=spawnSync(process.execPath,[script,path],{encoding:'utf8'})
  const summary=run.status===0&&JSON.parse(run.stdout.trim().split('\n').at(-1))
  return {...run,summary}
}

test('the blank worksheet has one row per tool and case',()=>{
  assert.equal(worksheet().length,15)
})

test('the worksheet rates the seven weighted capabilities and gates a presentable diagram',()=>{
  const [row]=worksheet()
  assert.deepEqual(Object.keys(row.ratings),['correctness','discovery','decisions','change','handoff','efficiency','visual'])
  assert.deepEqual(Object.keys(row.gates),['mandatory','contradictions','unaffected','independentHandoff','presentable'])
})

test('full marks in every capability score 100 points',t=>{
  const rows=filled().map(row=>({...row,ratings:Object.fromEntries(Object.keys(row.ratings).map(k=>[k,4]))}))
  const {status,summary}=score(t,rows)
  assert.equal(status,0)
  assert.deepEqual([summary.points.AzWeave,summary.marginInPercentagePoints],[100,0])
})

test('a more polished rival diagram does not outweigh weaker decisions',t=>{
  // AzWeave 395 and rivals 270 weighted points per case, out of 400.
  const {status,summary}=score(t,filled())
  assert.equal(status,0)
  assert.deepEqual([summary.marginInPercentagePoints,summary.meetsTarget,summary.untested],[31.25,true,{}])
})

test('a diagram that is not presentable misses the target whatever the lead',t=>{
  const rows=only(filled(),'AzWeave',row=>({...row,gates:{...row.gates,presentable:row.scenario!=='web'}}))
  const {status,summary}=score(t,rows)
  assert.equal(status,0)
  assert.deepEqual([summary.marginInPercentagePoints,summary.meetsTarget],[31.25,false])
})

test('a slow first recommendation caps efficiency and misses the ten-minute gate',t=>{
  // 700 seconds caps efficiency at 2: 20 fewer weighted points per case.
  const {status,summary}=score(t,only(filled(),'AzWeave',row=>({...row,seconds:700})))
  assert.equal(status,0)
  assert.deepEqual([summary.marginInPercentagePoints,summary.meetsTarget],[26.25,false])
})

test('a worksheet with the retired weights is refused',t=>{
  const rows=filled().map(row=>({...row,ratings:{speed:4,discovery:4,correctness:4,presentation:4,traceability:4,change:4,handoff:4,portability:4}}))
  const {status,stderr}=score(t,rows)
  assert.notEqual(status,0)
  assert.match(stderr,/retired/)
})

test('a product marked untested is left out of the ranking with its reason',t=>{
  const rows=filled().map(row=>row.tool==='Eraser'?{tool:row.tool,scenario:row.scenario,untested:'No account available'}:row)
  const {status,stdout,summary}=score(t,rows)
  assert.equal(status,0)
  assert.deepEqual(summary.untested,{Eraser:'No account available'})
  assert.equal(summary.meetsTarget,true)
  assert.doesNotMatch(stdout.trim().split('\n').slice(0,-1).join('\n'),/Eraser/)
})

test('a product with no rows is reported untested',t=>{
  const {status,summary}=score(t,filled().filter(row=>row.tool!=='Eraser'))
  assert.equal(status,0)
  assert.deepEqual(summary.untested,{Eraser:'No observations'})
})

test('a product observed in some cases only is still refused',t=>{
  const rows=filled().filter(row=>!(row.tool==='Eraser'&&row.scenario==='web'))
  const {status,stderr}=score(t,rows)
  assert.notEqual(status,0)
  assert.match(stderr,/Eraser\/web/)
})

test('an untested AzWeave cannot be scored',t=>{
  const {status,stderr}=score(t,filled().filter(row=>row.tool!=='AzWeave'))
  assert.notEqual(status,0)
  assert.match(stderr,/AzWeave/)
})

test('with every rival untested there is no margin and the target is not met',t=>{
  const {status,summary}=score(t,filled().filter(row=>row.tool==='AzWeave'))
  assert.equal(status,0)
  assert.deepEqual([summary.marginInPercentagePoints,summary.meetsTarget],[null,false])
})
