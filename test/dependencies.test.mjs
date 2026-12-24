import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {review} from '../src/intelligence/intelligence.mjs'
import {validateRules} from '../src/intelligence/dependency-rules.mjs'
import catalog from '../knowledge/dependencies.json' with {type:'json'}
import {disposeD2} from '../src/core/d2-engine.mjs'
import {findingTarget} from '../src/core/records.mjs'
import {upsertRecord} from '../src/core/azweave-records.mjs'
after(disposeD2)
const run=text=>review('# azweave: 0.2\n# @layout elk\n'+text,{format:'azweave'})
for(const [id,from,to,label,valid,bad] of [
  ['app-sql-identity','azure.app-service','azure.sql-database','Insert','system-assigned','none'],
  ['gateway-vault-identity','azure.application-gateway','azure.key-vault','TLS cert','user-assigned','system-assigned']
]){
  const source=(identity,edge='a -> b: '+label+' {authentication: managed-identity}')=>
    'a: Same {service: '+from+(identity?'; identity: '+identity:'')+'}\nb: Same {service: '+to+'}\nother: Same {service: '+from+'; identity: '+valid+'}\n'+edge
  test(id+' uses scoped directed paths and tracks missing facts',async()=>{
    for(const [identity,state] of [[valid,'declared'],[null,'unconfirmed'],[bad,'contradicted'],['user-assigned','declared']]){
      const text=source(identity),r=await run(text)
      const [result]=r.dependencies.results
      assert.equal(result.id,id)
      assert.deepEqual(result.ids,['a','b'])
      assert.equal(result.state,state)
      assert.ok(result.sources[0].url.startsWith('https://learn.microsoft.com/'))
      if(!identity){
        const on=findingTarget(result,r.flows)
        assert.equal(on,'a -> b')
        const saved=upsertRecord('# azweave: 0.2\n'+text,{kind:'question',label:result.question,fields:{rule:id,on,status:'open'}})
        assert.ok((await review(saved.text,{format:'azweave'})).findings.find(f=>f.id===id).tracked)
      }
    }
    for(const edge of ['b -> a','a -- b',''])assert.deepEqual((await run(source(valid,edge))).dependencies.results,[])
    const r=await run(source(valid,'a -> b: depends on\na -> b: external\nb -> a'))
    assert.deepEqual(r.dependencies.results.map(r=>r.state),['inapplicable','unconfirmed'])
    assert.equal(r.dependencies.gaps,1)
  })
}
test('dependency registry rejects unknown services and citations',()=>{
  for(const change of [{from:'unknown'},{source:'missing'},{to:'unknown'}])
    assert.throws(()=>validateRules({...catalog,rules:[{...catalog.rules[0],...change}]}),/Invalid dependency/)
})
