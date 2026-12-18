import test from 'node:test'
import assert from 'node:assert/strict'
import {referenceArchitectures} from '../src/server/reference-architectures.mjs'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {prepareBaseline,approve} from '../src/core/baseline.mjs'
import {buildContract,verifyContract} from '../src/core/implementation-contract.mjs'
import {prepareSpecKitContext} from '../src/core/spec-kit-context.mjs'
import {compareImplementation,snapshotDigest} from '../src/core/implementation-diff.mjs'

test.after(disposeD2)

// Regions and inventories are synthetic. Leave the starter and its open questions intact.
for(const [id,node,service,type,status] of [
  ['fabric-medallion-lakehouse','prepare.onelake.gold','fabric.lakehouse','Example/Lakehouses','unknown'],
  ['foundry-chat-baseline','app','azure.app-service','Microsoft.Web/sites','different']
])test(`${id}: routing-independent approval, Spec Kit questions and region comparison`,async()=>{
  const {text}=referenceArchitectures.find(item=>item.id===id)
  const source='# @layout elk\n'+text.replace(new RegExp(`^( +)service: ${service.replace('.','\\.')}$`,'gm'),
    '$&\n$1region: westeurope')
  const target={node},requirement='pilot-region',asOf='2026-12-18T12:00:00Z'
  const companion={schemaVersion:1,requirements:[{id:requirement,statement:'Use West Europe for the pilot.',
    kind:'constraint',priority:'mandatory',status:'agreed',acceptance:'The service declares westeurope.',verification:'model'}],
    links:[{requirement,target}],checks:[{id:'location',requirement,target,field:'region',op:'eq',expected:'westeurope'}]}
  async function inputs(source,engine){
    const {model,shapes,edges,routing}=await runD2({text:source,sourceFormat:'azweave'})
    assert.equal(routing?.engine??'engine',engine)
    assert.ok(shapes.some(shape=>shape.id===node))
    return {source,model,inventory:{shapes,edges},companion,evaluate:true,evaluatedAt:asOf}
  }
  const current=await inputs(source,'clear'),candidate=prepareBaseline(current)
  assert.deepEqual(candidate.blockers,[])
  assert.equal(candidate.report.results[0].outcome,'satisfied')
  const other=prepareBaseline(await inputs('# @routing engine\n'+source,'engine'))
  assert.equal(other.designDigest,candidate.designDigest)
  assert.notDeepEqual(other.sourceDigests,candidate.sourceDigests)
  const {record,blockers}=approve(candidate,{inputs:current,reviewer:'Synthetic reviewer',action:'approve',
    approvedAt:asOf,acceptances:candidate.requirements.acceptance})
  assert.deepEqual(blockers,[])
  const contract=await buildContract({source,companion,baseline:record},{state:'approved',asOf})
  const pins={baselineDigest:record.baselineDigest,expectedDigest:verifyContract(contract).contractDigest}
  const {entries}=prepareSpecKitContext(contract,pins)
  assert.ok(entries[1].text.includes(requirement))
  assert.ok(entries[0].text.includes(node))
  for(const question of current.model.questions)assert.ok(entries[0].text.includes(question.text),question.id)
  const snapshot={schemaVersion:1,environment:'pilot',capturedAt:asOf,sourceKind:'observed',scope:{id,complete:false},
    resources:[{id:'sample',type,fields:{region:'eastus'}}],mappings:[{modelId:node,resourceId:'sample'}]}
  snapshot.sourceDigest=snapshotDigest(snapshot)
  const report=compareImplementation(contract,snapshot,{...pins,environment:'pilot',asOf,maxAgeMs:0})
  const region=report.items.find(item=>item.target.node===node&&item.field==='region')
  assert.deepEqual([region.status,region.requirements],[status,[requirement]])
  if(status==='unknown')assert.equal(region.reason,'unknown-resource-type')
  else assert.deepEqual([region.intended,region.observed],['westeurope','eastus'])
})
