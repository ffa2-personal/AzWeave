import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const script=join(import.meta.dirname,'..','scripts','aw50-score.mjs')
const worksheet=()=>JSON.parse(execFileSync(process.execPath,[script],{encoding:'utf8'}))
// Every row observed: within ten minutes, all gates passed, AzWeave rated higher on change and handoff.
const filled=()=>worksheet().map(row=>({...row,version:'1',reviewer:'R1',evidence:'notes/'+row.scenario,seconds:300,
  ratings:Object.fromEntries(Object.keys(row.ratings).map(k=>[k,row.tool==='AzWeave'||!['change','handoff'].includes(k)?4:2])),
  gates:Object.fromEntries(Object.keys(row.gates).map(k=>[k,true]))}))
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

test('a complete round meets the target when AzWeave leads on change and handoff',t=>{
  const {status,summary}=score(t,filled())
  assert.equal(status,0)
  assert.deepEqual([summary.marginInPercentagePoints,summary.meetsTarget,summary.untested],[50,true,{}])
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
