import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {compileAzWeave} from '../src/core/azweave.mjs'
import {review} from '../src/intelligence/intelligence.mjs'
import {catalogEntry} from '../src/intelligence/services.mjs'
import {indexedType} from '../src/intelligence/azure-resources.mjs'
import {referenceArchitectures} from '../src/server/reference-architectures.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'

test.after(disposeD2)

const folder=new URL('../knowledge/reference-architectures/',import.meta.url)

test('reference architectures cite a Microsoft Learn source and the date it was checked',()=>{
  assert.deepEqual(referenceArchitectures.map(r=>r.id),
    ['aks-baseline','app-service-baseline','fabric-medallion-lakehouse','foundry-chat-baseline','hub-spoke-network'])
  assert.deepEqual(fs.readdirSync(folder).sort(),referenceArchitectures.map(r=>r.id+'.azweave'))
  for(const {id,title,source,checked,text} of referenceArchitectures){
    const lines=text.split('\n')
    assert.equal(lines[0],'# azweave: 0.2',id)
    assert.equal(lines[1],'# Reference architecture: '+title,id)
    assert.equal(lines[2],'# Source: '+source,id)
    assert.equal(lines[3],'# Checked: '+checked,id)
    assert.ok(title,id)
    assert.match(source,/^https:\/\/learn\.microsoft\.com\/en-us\/(?:azure\/architecture|fabric)\/[\w/.-]+$/,id)
    assert.match(checked,/^\d{4}-\d{2}-\d{2}$/,id)
    assert.ok(!Number.isNaN(Date.parse(checked)),id)
    assert.ok(!text.includes('\r'),id)
  }
  assert.equal(new Set(referenceArchitectures.map(r=>r.source)).size,referenceArchitectures.length)
})

test('every reference architecture service resolves to the catalog or the resource index',()=>{
  for(const {id,text} of referenceArchitectures){
    const {model,warnings}=compileAzWeave(text)
    // Catalog and resource type hints would mean an alias or a type that has a profile.
    assert.deepEqual(warnings,[],id)
    assert.ok(model.services.length,id)
    for(const service of model.services){
      const where=`${id}: ${service.id}`
      if(service.service.includes('/')){
        assert.equal(indexedType(service.service),service.service,where)
        assert.equal(service.resourceType,service.service,where)
        assert.equal(service.catalogId,null,where)
      }else{
        assert.equal(catalogEntry(service.service)?.service,service.service,where)
        assert.equal(service.catalogId,service.service,where)
      }
    }
    // Every node that looks like a declared service is in the model.
    assert.equal(model.services.length,text.match(/^\s*service: /gm).length,id)
  }
})

test('reference architectures keep requirements as placeholders and list open questions',()=>{
  for(const {id,text} of referenceArchitectures){
    const {model}=compileAzWeave(text)
    assert.deepEqual(model.requirements,{},id)
    assert.match(text,/^# requirements: \{$/m,id)
    assert.doesNotMatch(text,/^#   [a-z-]+: "(?!\?")/m,id)
    assert.equal(model.decisions,undefined,id)
    assert.ok(model.questions.length>=5,id)
    for(const question of model.questions){
      assert.equal(question.status,'open',`${id}: ${question.id}`)
      assert.match(question.text,/\?$/,`${id}: ${question.id}`)
      assert.equal(question.answer,undefined,`${id}: ${question.id}`)
    }
    for(const service of model.services)assert.equal(service.region,undefined,`${id}: ${service.id}`)
    for(const boundary of model.boundaries)assert.equal(boundary['address-space'],undefined,`${id}: ${boundary.id}`)
  }
})

for(const {id,text} of referenceArchitectures)test(`${id} compiles and passes review without warnings`,async()=>{
  // Review reads the model, not the drawing: ELK keeps this from waiting on TALA.
  const {warnings,nodes,flows,findings,model}=await review('# @layout elk\n'+text,{format:'azweave'})
  assert.deepEqual(warnings,[])
  assert.ok(nodes.length>=model.services.length)
  assert.ok(flows.length)
  // Review asks sourced questions; none of them reports a broken declaration.
  assert.ok(findings.every(f=>f.question&&f.sources.length))
  assert.ok(!findings.some(f=>['flow-labels','isolated','identity-unused','auth-without-identity'].includes(f.id)),
    JSON.stringify(findings.filter(f=>['flow-labels','isolated','identity-unused','auth-without-identity'].includes(f.id)).map(f=>[f.id,f.ids])))
})
