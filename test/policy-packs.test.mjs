import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {parseSpec,vocabulary} from '../src/core/architecture-spec.mjs'
import {canonicalJson,designDigest} from '../src/core/digest.mjs'
import {inspect} from '../src/core/inspect.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {designSummary} from '../src/core/summary.mjs'
import {compareDesigns} from '../src/core/semantic-diff.mjs'
import {prepareBaseline,approve,verifyBaseline} from '../src/core/baseline.mjs'
import {architectureReport} from '../src/intelligence/evidence.mjs'
import {parsePolicy,resolvePolicies} from '../src/intelligence/policy-packs.mjs'
import schema from '../schemas/architecture-policy-v1.schema.json' with {type:'json'}
import companionSchema from '../schemas/architecture-spec-v1.schema.json' with {type:'json'}
import orders from '../examples/policies/orders.json' with {type:'json'}

test.after(disposeD2)
const evaluatedAt='2026-12-18T09:30:00Z'
const pin=pack=>({pack:pack.id,version:pack.version,digest:parsePolicy(pack).digest})
const requirement={id:'secure',statement:'Secure access.',kind:'constraint',priority:'mandatory',status:'agreed',acceptance:'Both controls declared.',verification:'model'}
const binding=(pack,rule,target,id=rule)=>({...pin(pack),rule,id,requirement:requirement.id,target})
const codes=({diagnostics})=>diagnostics.map(d=>d.code)
const verify=(inputs,policies=inputs.policies)=>architectureReport(parseSpec(inputs.companion,inputs.model),inputs.model,inputs.inventory,{policies})
async function fixture(api='api',db='db',pack=orders){
  const source=`# azweave: 0.2
requirements: {recovery-time: 30m}
${api}: "Orders API" {service: azure.app-service; identity: system-assigned}
${db}: "Orders DB" {service: azure.sql-database}
${api} -> ${db}: "Read" {connectivity: private-endpoint}
`
  const {model,shapes,edges}=await inspect(source,{format:'azweave'})
  const node={node:api},path={edge:{src:api,dst:db,index:0}}
  const companion={schemaVersion:1,requirements:[{...requirement}],links:[node,path].map(target=>({requirement:'secure',target})),
    policyBindings:[binding(pack,'api-identity',node,'app'),binding(pack,'sql-private',path,'sql')]}
  return {model,source,inventory:{shapes,edges},companion,policies:[pack],evaluatedAt,submit:true}
}

test('1. The Orders rules bind independently to the actual IDs of either design',async()=>{
  for(const [api,db] of [['api','db'],['gateway','orders']]){
    const inputs=await fixture(api,db),{resolution,report}=verify(inputs,[JSON.stringify(orders)])
    assert.deepEqual(resolution.diagnostics,[])
    assert.deepEqual(report.results.map(({id,target,outcome,observed})=>[id,target,outcome,observed]),[
      ['orders:api-identity:app',{node:api},'satisfied','system-assigned'],
      ['orders:sql-private:sql',{edge:{src:api,dst:db,index:0}},'satisfied','private-endpoint']])
    assert.equal(report.designDigest,designDigest({...inputs,companion:resolution.spec,policyDigests:resolution.policyDigests}))
    const candidate=prepareBaseline(inputs)
    assert.deepEqual([candidate.state,candidate.report,candidate.designDigest],['in-review',report,report.designDigest])
    assert.deepEqual(Object.keys(candidate.design.companion),['checks','links','policyBindings','requirements'])
    assert.equal(inputs.companion.checks,undefined)
    inputs.companion.policyBindings.reverse()
    assert.equal(prepareBaseline(inputs).candidateDigest,candidate.candidateDigest)
    inputs.inventory.shapes=[]
    assert.ok(verify(inputs).checks.diagnostics.some(d=>d.pointer==='/policyBindings/1/target'))
  }
})

test('2. Canonical rule order and SHA-256 are pinned; stale content prevents even local checks',async()=>{
  const inputs=await fixture(),digest=pin(orders).digest
  assert.equal(digest,createHash('sha256').update(canonicalJson(orders)).digest('hex'))
  assert.equal(digest,'493d0d25f7ab44892ca9fb4e8a9865cbf73e8ec5403758ac7132ccbe04b7b749')
  assert.deepEqual(parsePolicy('\uFEFF'+JSON.stringify({...orders,rules:[...orders.rules].reverse()},null,2)),parsePolicy(orders))
  const changed=structuredClone(orders)
  changed.rules[0].statement+='!'
  inputs.companion.checks=[{id:'local',requirement:'secure',target:{node:'api'},field:'identity',op:'eq',expected:'none'}]
  for(const [policies,code] of [[[changed],'digest-mismatch'],[[],'missing-pack'],[[orders,orders],'duplicate-pack'],
    [[{...orders,version:'1.0.1'}],'version-mismatch'],[['orders.json'],'invalid-json'],[['https://example.invalid/a'],'invalid-json'],[orders,'invalid-policies']]){
    const found=verify(inputs,policies)
    assert.deepEqual([found.designDigest,found.checks,found.observations,found.report.results],[null,null,null,[]])
    assert.ok(codes(found.report).includes(code),code)
    const blocked=prepareBaseline({...inputs,policies})
    assert.deepEqual([blocked.candidateDigest,blocked.report,blocked.blockers[0].code],[null,null,'invalid-policy'])
  }
})

test('3. Set intersection is independent of load order; every check still runs and conflicts block even advisory checks',async()=>{
  const inputs=await fixture(),{companion}=inputs
  companion.requirements.push({...requirement,id:'optional',priority:'optional'})
  companion.links.push({requirement:'optional',target:{node:'api'}})
  for(const [id,expected] of [['pilot',['none','system-assigned']],['legacy',['none','user-assigned']]]){
    const pack={...orders,id,rules:[{...orders.rules[0],expected}]}
    inputs.policies.push(pack)
    companion.policyBindings.push({...binding(pack,'api-identity',{node:'api'},id),requirement:'optional'})
  }
  const {report}=verify(inputs),candidate=prepareBaseline(inputs)
  assert.deepEqual(report,verify(inputs,[...inputs.policies].reverse()).report)
  assert.deepEqual(report.conflicts.map(c=>c.checks),[['legacy:api-identity:legacy','orders:api-identity:app','pilot:api-identity:pilot']])
  assert.deepEqual(report.results.map(r=>r.outcome),['violated','satisfied','satisfied','satisfied'])
  assert.deepEqual(candidate.blockers.map(b=>b.code),['policy-conflict'])
  assert.equal(approve(candidate,{inputs,reviewer:'Reviewer',approvedAt:evaluatedAt,action:'approve'}).approved,false)
  assert.match((await designSummary(inputs.source,{format:'azweave',spec:companion,policies:inputs.policies})).markdown,/Blocks approval.*Policy conflict/)
  companion.requirements[1].status='retired'
  assert.deepEqual(verify(inputs).report.conflicts,[])
  companion.checks=[{id:'local',requirement:'secure',target:{node:'api'},field:'identity',op:'eq',expected:'none'}]
  assert.deepEqual(verify(inputs).report.conflicts[0].checks,['local','orders:api-identity:app'])
})

test('4. A rule needs a binding or documented exclusion; an exclusion supplies no mandatory verification',async()=>{
  const inputs=await fixture(),{companion,policies,source}=inputs
  companion.policyBindings.pop()
  assert.deepEqual(codes(verify(inputs).report),['unbound-rule'])
  companion.exclusions=[{...pin(orders),rule:'sql-private',rationale:'SQL handled by another team.'}]
  const {report}=verify(inputs)
  assert.deepEqual(report.exclusions,companion.exclusions)
  assert.deepEqual(prepareBaseline(inputs).report,report)
  const {markdown}=await designSummary(source,{format:'azweave',spec:companion,policies})
  for(const value of [report.designDigest,report.policyDigests[0],orders.source,'Excluded `orders:sql-private`','SQL handled by another team.','orders:api-identity:app'])
    assert.ok(markdown.includes(value),value)
  companion.exclusions.push({...pin(orders),rule:'api-identity',rationale:'Pending review.'})
  assert.deepEqual(codes(verify(inputs).report),['bound-exclusion'])
  companion.policyBindings=[]
  const empty=prepareBaseline(inputs)
  assert.deepEqual(empty.report,verify(inputs).report)
  assert.deepEqual(empty.blockers.map(b=>b.code),['check-required'])
  assert.match((await designSummary(source,{format:'azweave',spec:companion,policies})).markdown,/Blocks approval.*secure.*has no check/)
  companion.exclusions[1].rationale=' '
  assert.equal(verify(inputs).checks,null)
})

test('5. Closed schema and runtime vocabulary apply even to excluded rules; inputs stay inert',()=>{
  assert.equal(schema.$id,'azweave://schemas/architecture-policy-v1')
  for(const [field,values] of Object.entries(vocabulary))assert.deepEqual(schema.$defs[field].enum,values)
  for(const rule of [schema,schema.properties.rules.items,...['policyBindings','exclusions'].map(k=>companionSchema.properties[k].items)]){
    assert.equal(rule.additionalProperties,false)
    assert.deepEqual(Object.keys(rule.properties),rule.required)
  }
  const rule=orders.rules[0],spec={schemaVersion:1,requirements:[],exclusions:orders.rules.map(({id})=>({...pin(orders),rule:id,rationale:'Separate review.'}))}
  for(const [edit,code] of [[{schemaVersion:2},'unsupported-version'],[{version:'^1.0.0'},'invalid-version'],[{version:'latest'},'invalid-version'],
    [{imports:['../secrets.json']},'unknown-key'],[{id:'UPPER'},'invalid-field'],[{source:''},'invalid-field'],[{rules:[rule,rule]},'duplicate-id'],[{rules:[]},'invalid-field']])
    assert.ok(codes(parsePolicy({...orders,...edit})).includes(code))
  for(const [edit,code] of [[{run:'fetch()'},'unknown-key'],[{op:'exec'},'invalid-operator'],[{field:'connectivity'},'unsupported-field'],
    [{targetKind:'question'},'unsupported-target'],[{expected:'none'},'invalid-expected'],[{expected:['other']},'unknown-value'],[{expected:['none','none']},'invalid-expected']])
    assert.ok(codes(resolvePolicies(parseSpec(spec),[{...orders,rules:[{...rule,...edit}]}])).includes(code))
  for(const edit of [{exclusions:{}},{policyBindings:null},{exclusions:[...spec.exclusions,spec.exclusions[0]]},{exclusions:[{...spec.exclusions[0],script:'eval'}]}])
    assert.ok(parseSpec({...spec,...edit}).diagnostics.length)
})

test('Binding identity, link, target kind and revision are checked before evaluation',async()=>{
  const inputs=await fixture(),{companion}=inputs
  const [app,sql]=companion.policyBindings
  for(const [edit,code] of [[{id:'sql'},'duplicate-id'],[{requirement:'unknown'},'unknown-requirement'],[{target:{node:'other'}},'missing-link'],
    [{target:sql.target},'target-mismatch'],[{rule:'unknown'},'unknown-rule'],[{digest:'ABC'},'invalid-digest'],[{version:'1.x'},'invalid-version'],
    [{import:'https://example.invalid'},'unknown-key'],[{id:'a:b'},'invalid-field']]){
    companion.policyBindings=[{...app,...edit},sql]
    assert.ok(codes(verify(inputs).report).includes(code),code)
  }
  companion.policyBindings=[app,sql,{...app,id:'another'}]
  assert.equal(verify(inputs).report.results.length,3)
})

test('Evidence refers to the same policy-aware design across the report, baseline and summary',async()=>{
  const inputs=await fixture(),{companion,policies,model,inventory,source}=inputs
  companion.requirements.push({...requirement,id:'restore',verification:'observation',goalRef:'recovery-time'})
  companion.links.push({requirement:'restore',target:{node:'db'}})
  const {designDigest}=verify(inputs)
  const evidence={schemaVersion:1,records:[{id:'drill',requirement:'restore',designDigest,method:'Recovery drill',sourceRef:'Notes',
    capturedAt:evaluatedAt,measuredMs:1000}]}
  const report=architectureReport(parseSpec(companion,model),model,inventory,{evidence,asOf:evaluatedAt,policies}).report
  const candidate=prepareBaseline({...inputs,evidence})
  assert.deepEqual([candidate.report,candidate.state],[report,'in-review'])
  const summary=await designSummary(source,{format:'azweave',spec:companion,policies,evidence,asOf:evaluatedAt})
  assert.ok(summary.markdown.includes(designDigest))
  assert.match(summary.markdown,/`restore`: \*\*satisfied\*\*/)
  const edited={...orders,source:'New policy team'}
  for(const binding of companion.policyBindings)Object.assign(binding,pin(edited))
  const stale=prepareBaseline({...inputs,policies:[edited],evidence})
  assert.notEqual(stale.designDigest,designDigest)
  assert.deepEqual(stale.blockers.map(b=>b.code),['evidence-unknown'])
})

test('Baselines and comparisons identify changed revisions, bindings, affected IDs and exclusion rationale',async()=>{
  const side=inputs=>({text:inputs.source,format:'azweave',spec:inputs.companion,policies:inputs.policies})
  const project=async(pack,rationale)=>{
    const inputs=await fixture('api','db',pack)
    inputs.companion.policyBindings.pop()
    inputs.companion.exclusions=[{...pin(pack),rule:'sql-private',rationale}]
    return inputs
  }
  const inputs=await project(orders,'First review'),next=await project({...orders,version:'1.1.0'},'Second review')
  const candidate=prepareBaseline(inputs)
  const {record}=approve(candidate,{inputs,action:'approve',reviewer:'Reviewer',approvedAt:evaluatedAt})
  assert.ok(record)
  assert.equal(verifyBaseline(record,inputs).designMatches,true)
  assert.equal(verifyBaseline(record,{...inputs,policies:[]}).designMatches,false)
  const verified=verifyBaseline(record,next),compared=await compareDesigns(side(inputs),side(next))
  assert.deepEqual(verified.diff,prepareBaseline(next,record).diff)
  for(const {changes} of [verified.diff,compared]){
    assert.deepEqual(changes.packs.changed.map(item=>item.field),['digest','version'])
    assert.ok(changes.exclusions.changed.some(item=>item.field==='rationale'&&item.to==='Second review'))
    assert.equal(changes.policyBindings.changed[0].id,'app')
  }
  for(const result of [verified,compared])assert.deepEqual(result.impact.requirements,['secure'])
  assert.notEqual(verified.designDigest.current,candidate.designDigest)
})
