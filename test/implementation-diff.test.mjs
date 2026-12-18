import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {inspect} from '../src/core/inspect.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {prepareBaseline,approve} from '../src/core/baseline.mjs'
import {buildContract} from '../src/core/implementation-contract.mjs'
import {canonicalJson,digest} from '../src/core/digest.mjs'
import {compareImplementation,snapshotDigest} from '../src/core/implementation-diff.mjs'
import schema from '../schemas/implementation-snapshot-v1.schema.json' with {type:'json'}
import companion from '../examples/drift/orders.spec.json' with {type:'json'}
import iac from '../examples/drift/orders.iac.json' with {type:'json'}
import observation from '../examples/drift/orders.observed.json' with {type:'json'}

const source=readFileSync(new URL('../examples/drift/orders.azweave',import.meta.url),'utf8')
const evaluatedAt='2026-12-18T09:00:00Z',approvedAt='2026-12-18T09:30:00Z'
const options={environment:'pilot',asOf:'2026-12-18T11:00:00Z',maxAgeMs:3600000}
async function fixture(source){
  const {model,shapes,edges}=await inspect(source,{format:'azweave'})
  const inputs={model,inventory:{shapes,edges},source,companion,evaluatedAt}
  const candidate=prepareBaseline(inputs)
  const {record,blockers}=approve(candidate,{reviewer:'Synthetic reviewer',action:'approve',approvedAt,inputs,acceptances:candidate.requirements.acceptance})
  assert.deepEqual(blockers,[])
  const contract=await buildContract({source,companion,baseline:record},{state:'approved',asOf:approvedAt})
  const expectedDigest=createHash('sha256').update(contract.entries.at(-1).text).digest('hex')
  return {contract,pins:{...options,baselineDigest:record.baselineDigest,expectedDigest}}
}
let contract,pins
test.before(async()=>{({contract,pins}=await fixture(source))})
test.after(disposeD2)
function snapshot(changes){
  const result={...structuredClone(iac),...changes}
  result.sourceDigest=snapshotDigest(result)
  return result
}
const compare=(input,settings={})=>compareImplementation(contract,input,{...pins,...settings})
const region=result=>result.items.find(item=>item.field==='region')

test('1. changed region, direct and decision links, no inference by name or ID',()=>{
  const result=compare(observation)
  assert.deepEqual(region(result),{target:{node:'api'},resourceId:'site-1',field:'region',intended:'westeurope',observed:'eastus',
    sourceKind:'observed',status:'different',reason:null,requirements:['orders-region','pilot-location'],decisions:['pilot-site']})
  assert.equal(result.records.decisions[0].title,'Use West Europe for the pilot')
  assert.deepEqual(result.records.requirements.map(r=>r.id),region(result).requirements)
  const unmapped=compare(snapshot({mappings:[],resources:[{...iac.resources[0],id:'api'}]}))
  assert.deepEqual(unmapped.items.map(item=>[item.status,item.reason,item.observed]),Array(2).fill(['unknown','unmapped',null]))
  assert.deepEqual(unmapped.extras,[{id:'api',type:'Microsoft.Web/sites'}])
  const absent=region(compare(snapshot({resources:[{...iac.resources[0],fields:{identity:'system-assigned'}}]})))
  assert.deepEqual([absent.status,absent.reason],['unknown','missing-field'])
})

test('2. only a complete scope can establish absence; ambiguous mappings never select a resource',async()=>{
  for(const complete of [false,true]){
    const report=compare(snapshot({scope:{id:'orders',complete},resources:[]}))
    assert.equal(region(report).resourceId,'site-1')
    assert.equal(region(report).status,complete?'missing':'unknown')
    assert.equal(region(report).reason,complete?'missing-resource':'partial-inventory')
  }
  const many=compare(snapshot({mappings:[...iac.mappings,{modelId:'api',resourceId:'another'}]}))
  assert.equal(region(many).reason,'ambiguous-mapping')
  assert.equal(region(many).resourceId,null)
  assert.deepEqual(many.extras,[])
  const other=await fixture(source+'\nworker: {service: azure.app-service; region: westeurope}\n')
  const shared=snapshot({mappings:[...iac.mappings,{modelId:'worker',resourceId:'site-1'}]})
  const result=compareImplementation(other.contract,shared,other.pins)
  assert.ok(result.items.every(item=>item.status==='unknown'&&item.reason==='ambiguous-mapping'))
})

test('3. template and observation use separate immutable reports with the same approved pins',()=>{
  const before=[contract,iac,observation,pins].map(digest)
  const declared=compareImplementation(JSON.stringify(contract),JSON.stringify(iac),pins),observed=compare(observation)
  assert.deepEqual(declared,compare(iac,{expectedDigest:undefined}))
  assert.deepEqual([declared.contractDigest,declared.baselineDigest,declared.sourceDigest],[pins.expectedDigest,pins.baselineDigest,iac.sourceDigest])
  for(const [kind,report,status] of [['iac',declared,'matched'],['observed',observed,'different']]){
    assert.equal(report.sourceKind,kind)
    assert.deepEqual(report.items.map(item=>item.field),['identity','region'])
    assert.ok(report.items.every(item=>item.status===status&&item.sourceKind===kind))
  }
  assert.deepEqual([contract,iac,observation,pins].map(digest),before)
  declared.scope.id='edited report'
  assert.equal(iac.scope.id,'orders')
})

test('4. require an approved intact manifest, trusted baseline, matching environment, UTC and explicit freshness',async()=>{
  for(const change of [{environment:'Pilot'},{environment:undefined},{baselineDigest:undefined},{baselineDigest:'f'.repeat(64)},
    {expectedDigest:'0'.repeat(64)},{asOf:undefined},{asOf:'2026-12-18T11:00:00+00:00'},{asOf:evaluatedAt},{asOf:'2026-12-18T09:59:59Z'},
    {maxAgeMs:undefined},{maxAgeMs:null},{maxAgeMs:-1},{maxAgeMs:Infinity},{maxAgeMs:1.5}]){
    assert.throws(()=>compare(iac,change))
  }
  const draft=await buildContract({source,companion},{state:'draft',asOf:approvedAt})
  assert.throws(()=>compareImplementation(draft,iac,{...options,baselineDigest:pins.baselineDigest}),/baseline digest|approved/)
  const bad=structuredClone(contract)
  bad.entries[0].text+=' '
  assert.throws(()=>compareImplementation(bad,iac,pins),/hash mismatch/)
  assert.throws(()=>compareImplementation({...contract,manifest:{}},iac,pins),/manifest/)
  assert.throws(()=>compare('orders.iac.json'),{message:'Invalid implementation comparison: invalid snapshot JSON.'})
  assert.throws(()=>compareImplementation('https://example.invalid/contract',iac,pins))
})

test('4. closed schema, resource IDs and types, mapping validity and SHA-256 over all snapshot inputs',()=>{
  assert.equal(schema.$id,'azweave://schemas/implementation-snapshot-v1')
  assert.equal(schema.additionalProperties,false)
  for(const {sourceDigest,...value} of [iac,observation]){
    assert.deepEqual(Object.keys({...value,sourceDigest}).sort(),[...schema.required].sort())
    assert.ok(schema.properties.sourceKind.enum.includes(value.sourceKind))
    assert.equal(createHash('sha256').update(canonicalJson(value)).digest('hex'),sourceDigest)
  }
  const site=iac.resources[0]
  for(const change of [{extra:true},{schemaVersion:2},{sourceKind:'azure'},{scope:{id:'orders'}},{scope:{id:'orders',complete:'true'}},
    {capturedAt:'2026-02-29T01:00:00Z'},{mappings:[{modelId:'missing',resourceId:'site-1'}]},{mappings:[...iac.mappings,...iac.mappings]},
    {resources:[site,site]},{resources:[{...site,type:'Microsoft.Sql/servers/databases'}]},{resources:[{...site,id:''}]},
    {resources:[{...site,fields:{sku:'new'}}]},{resources:[{...site,fields:{region:{expression:'unknown'}}}]},
    {resources:[{...site,fields:{identity:true}}]}])assert.throws(()=>compare(snapshot(change)),/Invalid implementation comparison|UTC/)
  for(const change of [{sourceDigest:'a'.repeat(64)},{sourceKind:'observed'},{scope:observation.scope},{capturedAt:approvedAt},
    {resources:observation.resources},{mappings:[]},{environment:'staging'}])assert.throws(()=>compare({...iac,...change}),/sourceDigest mismatch/)
})

test('5. stale or unresolved inputs cannot match, even at equal text; no change to inputs',async()=>{
  const before=[contract,iac,pins].map(digest)
  const stale=compare(iac,{maxAgeMs:3599999})
  assert.ok(stale.stale&&stale.items.every(item=>item.reason==='stale-snapshot'&&item.status==='unknown'))
  assert.equal(compare(iac).stale,false)
  assert.equal(region(compare(snapshot({resources:[]}),{maxAgeMs:0})).status,'unknown')
  for(const value of ['[parameters("region")]','${region}','not-a-region','West Europe',null]){
    const fields={region:value,identity:'[variables("identity")]'}
    const input=snapshot({resources:[{...iac.resources[0],fields}]})
    assert.ok(compare(input).items.every(item=>item.status==='unknown'))
    assert.equal(snapshotDigest(input),input.sourceDigest)
  }
  const custom=await fixture(source.replace('azure.app-service','custom.unsupported'))
  assert.equal(region(compareImplementation(custom.contract,iac,custom.pins)).reason,'unknown-resource-type')
  const unsupported=await fixture(source.replace('system-assigned','user-assigned').replace('region: westeurope','region: nowhere'))
  const equal=snapshot({resources:[{...iac.resources[0],fields:{region:'nowhere',identity:'user-assigned'}}]})
  assert.ok(compareImplementation(unsupported.contract,equal,unsupported.pins).items.every(item=>item.status==='unknown'))
  assert.deepEqual([contract,iac,pins].map(digest),before)
})

test('canonical set order, exact service IDs, no implicit values, sorted extras without verdicts',async()=>{
  const other=await fixture(source+'\ncluster: {worker: {service: azure.app-service; region: eastus}}\n')
  const input=snapshot({resources:['z','site-2','site-1','a'].map(id=>({...iac.resources[0],id})),
    mappings:[{modelId:'cluster.worker',resourceId:'site-2'},...iac.mappings]})
  const result=compareImplementation(other.contract,input,other.pins)
  assert.deepEqual(result.items.map(item=>[item.target.node,item.field,item.status]),
    [['api','identity','matched'],['api','region','matched'],['cluster.worker','identity','unknown'],['cluster.worker','region','different']])
  assert.deepEqual(result.extras,['a','z'].map(id=>({id,type:'Microsoft.Web/sites'})))
  input.resources.reverse()
  input.mappings.reverse()
  assert.deepEqual(compareImplementation(other.contract,input,other.pins),result)
})
