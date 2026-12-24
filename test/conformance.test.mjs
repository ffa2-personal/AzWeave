import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {catalogRevision} from '../src/intelligence/services.mjs'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'

const corpus=new URL('./conformance/',import.meta.url)
const files=readdirSync(corpus).filter(file=>file.endsWith('.json')).sort()
after(disposeD2)

test('conformance corpus includes every preview and the headerless default',()=>{
  for(const name of ['headerless','v01','v02','v03','v04','v05','v06','v07'])assert.ok(files.includes(name+'.json'),name)
})

for(const file of files){
  const fixture=JSON.parse(readFileSync(new URL(file,corpus),'utf8'))
  const {catalog,...expected}=fixture.model
  test(`catalog pin — ${file}`,()=>{
    assert.equal(catalogRevision,catalog,'Review catalog changes against the pinned fixtures before updating the revision.')
  })
  test(`language conformance — ${file}`,async()=>{
    const result=await runD2({text:fixture.source,sourceFormat:'azweave',check:true,includeD2:true})
    const {catalog:revision,...model}=result.model
    assert.equal(revision,catalogRevision)
    assert.equal(result.compiledD2,fixture.compiledD2)
    assert.deepEqual(model,expected)
    assert.deepEqual(result.shapes.map(shape=>shape.id),fixture.shapes)
    assert.deepEqual(result.edges.map(edge=>edge.id),fixture.edges)
    assert.deepEqual(result.boards,fixture.boards)
    assert.deepEqual(result.warnings,fixture.warnings)
  })
}
