import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {inspect} from '../src/core/inspect.mjs'
import {editJourney} from '../src/core/azweave-records.mjs'
import {previewMigration} from '../src/core/migration.mjs'

after(disposeD2)
const source=readFileSync(new URL('../examples/Checkout journeys.azweave',import.meta.url),'utf8')
test('the checkout example changes only the requested journey and preserves trailing comments',async()=>{
  const before=source.replace('write-order"}','write-order"} # keep').replace(/\r?\n/g,'\r\n')
  const options={id:'checkout',title:'Find "order"',steps:['submit-order','read-order']}
  const {text}=editJourney(before,options)
  assert.equal(editJourney(text,options).text,text)
  assert.ok(text.includes('# keep\r\n'))
  const one=await inspect(before,{format:'azweave'}),two=await inspect(text,{format:'azweave'})
  assert.deepEqual(two.shapes.map(s=>s.id),['cart','api','db'])
  assert.deepEqual(two.edges.map(e=>e.id),one.edges.map(e=>e.id))
  assert.equal(two.edges.length,4)
  assert.deepEqual(two.model.journeys[1],one.model.journeys[1])
  const removed=editJourney(text,{id:'checkout',remove:true}).text
  assert.ok(removed.includes('# keep'))
  assert.throws(()=>editJourney(removed,{id:'checkout',remove:true}),/Unknown journey/)
  assert.throws(()=>editJourney(before,{...options,id:'x; a -> b'}),/ID/)
})
test('older drawings with a journeys container are never upgraded silently',async()=>{
  const text='# azweave: 0.3\n# @layout elk\njourneys: {north: Trip}\n'
  assert.throws(()=>editJourney(text,{id:'north',remove:true}),/0\.4/)
  await assert.rejects(previewMigration({text}),/north/)
})
