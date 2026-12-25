import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'

after(disposeD2)

test('the preview reports only names and icons the author placed',async()=>{
  const text=`# @layout elk
g: Group {
  a: A {label.near: outside-left-center}
  "b.c": Azure Database for PostgreSQL flexible server {width: 162; height: 78}
}
d: D
`
  const {placedLabels}=await runD2({text})
  assert.deepEqual(placedLabels,['g.a'])
  assert.equal('placedLabels' in await runD2({text,check:true}),false)
})
