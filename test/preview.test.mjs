import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {preview} from '../src/server/preview.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'

after(disposeD2)
test('timed out TALA previews release the worker and preserve semantic source',async()=>{
  const text='# @layout tala\na -> b: Query'
  const result=await preview({text},1)
  assert.equal(result.layout,'elk')
  assert.match(result.svg,/Query/)
  assert.match(result.warnings.at(-1).message,/TALA/)
  const next=preview({text},10000)
  const concurrent=await preview({text,sourceFormat:'azweave'})
  assert.equal(concurrent.layout,'elk')
  assert.equal(concurrent.compiledD2,text)
  assert.equal(concurrent.model.connections.length,1)
  assert.equal((await next).layout,'tala')
  assert.equal((await preview({text:'# @layout dagre\na -> b'})).layout,'dagre')
})
