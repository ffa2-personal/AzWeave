import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {describeIntent,editIntent} from '../src/core/intent.mjs'
import {compileAzWeave} from '../src/core/azweave.mjs'
import {disposeD2,runD2} from '../src/core/d2-engine.mjs'
import {previewMigration} from '../src/core/migration.mjs'
import {editJourney} from '../src/core/azweave-records.mjs'

after(disposeD2)
const source=readFileSync(new URL('../examples/Order intent.azweave',import.meta.url),'utf8')
const model=text=>compileAzWeave(text).model
const report=(text,args)=>describeIntent(model(text),args)
const edit=(text,args)=>editIntent(text,args).text

test('only explicit usage, requested actions and scenario outcomes appear',()=>{
  const base=report(source)
  assert.deepEqual(base.assets[0].reads,['read-order'])
  assert.deepEqual(base.assets[0].writes,['write-order'])
  assert.deepEqual(base.permissions.map(p=>[p.operation,p.principal,p.action,p.scope]),[
    ['read-order','api','select','db'],['write-order','api','insert','db']])
  const args={failedOperation:'read-order'}
  const read=report(source,args)
  assert.deepEqual(read,report(source,args))
  assert.deepEqual(read.journeys.map(j=>j.outcome),['unaffected','unaffected','stop','unspecified'])
  assert.equal(read.journeys[0].activeFallback,undefined)
  const degraded=report(source,{failedOperation:'write-order'}).journeys[0]
  assert.equal(degraded.activeFallback,'queued-checkout')
  assert.equal(degraded.outcome,'degrade')
  assert.throws(()=>report(source,{failedOperation:'unknown'}),/declared operation/)
  assert.throws(()=>editJourney(source,{id:'queued-checkout',remove:true}),/fallback/)
  assert.throws(()=>editJourney(source,{id:'checkout',title:'Checkout',steps:['submit-order']}),/failure-point/)
})

test('assumption review requires both dates, respects status, and keeps decision status independent',()=>{
  const current=(text,asOf)=>report(text,{asOf}).assumptions[0]
  assert.ok(!Object.hasOwn(current(source),'overdue'))
  assert.equal(current(source,'2027-01-15').overdue,false)
  assert.equal(current(source,'2027-01-16').overdue,true)
  assert.throws(()=>current(source,'2027-02-29'),/review date/)
  for(const status of ['confirmed','rejected']){
    const changed=current(source.replace('status: pending','status: '+status),'2027-01-16')
    assert.equal(changed.overdue,false)
    assert.deepEqual(changed.affectedDecisions,[{id:'buffering',title:'Buffer pending orders',status:'proposed'}])
  }
  const bare='# azweave: 0.7\nassumptions: {test: "One" # keep\n}\na -> b'
  const updated=edit(bare,{kind:'assumption',id:'test',title:'Two',owner:'Planning',decisions:[]})
  assert.match(updated,/# keep/)
  assert.equal(current(updated).owner,'Planning')
  assert.ok(!Object.hasOwn(current(updated,'2027-01-16'),'overdue'))
})

test('targeted edits preserve parallel calls, comments, CRLF, journey steps and escaped titles',()=>{
  const original=source.replace('reads: order','reads: order # keep').replace(/\r?\n/g,'\r\n')
  const asset={kind:'asset',id:'alt',title:'Report "A" {sample} # temporary',classification:'confidential'}
  const created=edit(original,asset)
  assert.equal(model(created).assets[1].title,asset.title)
  const changed=edit(created,{kind:'operation',id:'read-order',reads:'alt',action:'list',principal:'db',scope:'api'})
  const cleared=edit(changed,{kind:'failure',id:'checkout',remove:true})
  assert.match(cleared,/reads: alt # keep/)
  assert.doesNotMatch(cleared,/(?<!\r)\n/)
  assert.deepEqual(model(cleared).connections[2],model(original).connections[2])
  assert.deepEqual(model(cleared).journeys[0].steps,['submit-order','write-order'])
  assert.equal(model(cleared).journeys[0].fallback,undefined)
  assert.equal(report(cleared).permissions[0].action,'list')
  assert.throws(()=>edit(cleared,{kind:'asset',id:'alt',remove:true}),/unknown asset/)
  assert.throws(()=>edit(cleared,{kind:'operation',id:'write-order',principal:'api'}),/principal, action and scope/)
  assert.throws(()=>edit(cleared,{kind:'operation',id:'write-order',wrong:true}),/Unexpected/)
  const removed=edit(cleared,{kind:'operation',id:'read-order',remove:true})
  assert.equal(model(edit(removed,{kind:'asset',id:'alt',remove:true})).assets.length,1)
})

test('a service rename updates principals without changing asset or decision IDs',async()=>{
  const moved=await runD2({sourceFormat:'azweave',text:source,move:{ids:['api'],rename:'orders'}})
  assert.deepEqual(report(moved.text).permissions.map(p=>p.principal),['orders','orders'])
  assert.deepEqual(model(moved.text).assets,model(source).assets)
  assert.deepEqual(model(moved.text).assumptions,model(source).assumptions)
})

test('the 0.7 upgrade preview protects existing containers named like intent maps',async()=>{
  for(const map of ['assets: {contact: Contact {classification: internal}}','assumptions: {peak: Peak}']){
    const old='# azweave: 0.6\n# @layout elk\napi -> db\n'+map
    assert.throws(()=>edit(old,{kind:'asset',id:'a',title:'Asset',classification:'public'}),/0\.7/)
    const preview=await previewMigration({text:old})
    assert.ok(preview.blockers.length)
    assert.equal(preview.text,undefined)
    assert.notDeepEqual(preview.topology.before.nodes,preview.topology.after.nodes)
  }
})
