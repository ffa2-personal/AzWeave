import {after,test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {starters} from '../src/core/d2-source.mjs'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'

after(disposeD2)
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8')
const inventory=({shapes,edges})=>({
  shapes:shapes.map(n=>[n.id,n.label,n.icon]),
  edges:edges.map(e=>[e.id,e.label])
})
for(const [name,count,original] of [
  ['Azure application',3,starters.azure],['Fabric analytics',4,starters.fabric],
  ['Commerce landing zone',15],['Fabric sales intelligence',5]
]){
  test(name+' preserves the original D2 graph and adds catalog services',async()=>{
    const check=(text,sourceFormat)=>runD2({text,sourceFormat,check:true,previewLayout:'elk'})
    const before=await check(original??read('./fixtures/'+name+'.d2'),'d2')
    const after=await check(read('../examples/'+name+'.azweave'),'azweave')
    assert.deepEqual(after.warnings,[])
    assert.equal(after.model.services.length,count)
    assert.deepEqual(inventory(after),inventory(before))
  })
}
