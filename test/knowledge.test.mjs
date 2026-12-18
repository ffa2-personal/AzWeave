import test from 'node:test'
import assert from 'node:assert/strict'
import snapshot from '../knowledge/azure-types.json' with {type:'json'}
import mappings from '../knowledge/azure-services.json' with {type:'json'}
import {services} from '../src/intelligence/services.mjs'
import {searchResources} from '../src/intelligence/azure-resources.mjs'

test('all mapped services point to an indexed stable schema and pinned source',()=>{
  for(const [service,type] of Object.entries(mappings)){
    const {resource}=services.find(s=>s.service===service)
    const entry=searchResources(type).items[0]
    assert.equal(entry.type.toLowerCase(),type.toLowerCase())
    assert.equal(resource.version,entry.stable)
    assert.ok(resource.fields.includes('name'))
    assert.ok(resource.source.startsWith(`https://github.com/Azure/bicep-types-az/blob/${snapshot.revision}/generated/`))
  }
  assert.equal(services.find(s=>s.service==='fabric.lakehouse').resource,undefined)
})

test('preview-only types never get a stable version and searches are paginated',()=>{
  const row=snapshot.types.find(r=>r.versions.every(v=>v.includes('preview')))
  assert.equal(searchResources(row.type).items[0].stable,null)
  const first=searchResources('Microsoft.Compute/',{limit:2})
  const next=searchResources('Microsoft.Compute/',{offset:first.nextOffset,limit:2})
  assert.equal(new Set([...first.items,...next.items].map(t=>t.type)).size,4)
  assert.equal(searchResources('unknown-provider/unknown').total,0)
})
