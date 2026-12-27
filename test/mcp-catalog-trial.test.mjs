import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {mkdtempSync,rmSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {catalogTrial,compareCatalog,startingSet} from '../scripts/mcp-catalog-trial.mjs'
import access from '../scripts/parity/tools.json' with {type:'json'}

test('AW-50 starting set matches the proposal and existing access policy',()=>{
  const review=readFileSync(new URL('../docs/specs/AW-50-capability-review.md',import.meta.url),'utf8')
  const table=review.split('## Proposed starting set')[1].split('\n## ')[0]
  const names=[...table.matchAll(/^\| \x60(\w+)\x60 \|/gm)].map(m=>m[1])
  assert.deepEqual(startingSet,names)
  assert.equal(new Set(names).size,15)
  assert.deepEqual(names.filter(name=>!access.read.includes(name)),
    ['create_diagram','record_question','record_decision'])
  assert.ok(names.every(name=>access.read.includes(name)||access.write.includes(name)))
})

test('AW-50 trial rejects leaked writes and incorrect permissions',()=>{
  assert.throws(()=>compareCatalog([{name:'record_decision'}],true),/Unexpected/)
  assert.throws(()=>compareCatalog([{name:'set_field',annotations:{readOnlyHint:true}}],false),/Incorrect access/)
  assert.throws(()=>compareCatalog([],true),/Missing tool/)
})

test('AW-50 SDK catalogs distinguish specialist discovery from denied access',async()=>{
  const {sessions:[write,read]}=await catalogTrial()
  assert.equal(write.proposed.count,15)
  assert.equal(read.proposed.count,12)
  assert.deepEqual(write.combined.blocked,[])
  assert.deepEqual(new Set(read.combined.blocked),new Set(['create_diagram','set_field','record_question','rename_node']))
  for(const session of [write,read]){
    const {full,proposed,combined,scenarios}=session
    assert.ok(full.bytes>combined.expanded.bytes&&combined.expanded.bytes>proposed.bytes)
    assert.equal(combined.expanded.count,proposed.count+combined.missing.length)
    assert.equal(combined.deferred.count,combined.requested.length-combined.blocked.length)
    assert.deepEqual(scenarios.quickSketch.missing,[])
    assert.deepEqual(scenarios.meetingReview.missing,[])
    assert.deepEqual(scenarios.meetingReview.blocked,[])
    assert.deepEqual(scenarios.companionReview.requested,
      ['get_agent_guide','read_diagram','design_summary','review_design','evaluate_architecture'])
    assert.deepEqual(scenarios.companionReview.blocked,[])
    assert.deepEqual(scenarios.companionReview.missing,['evaluate_architecture'])
    assert.deepEqual(scenarios.ambiguousWeb.missing,['propose_design'])
    assert.deepEqual(scenarios.analytics.missing,['propose_design'])
    assert.deepEqual(scenarios.concurrentStudioReturn.missing,['compare_studio_copy'])
    assert.ok(!scenarios.concurrentStudioReturn.requested.includes('save_studio_copy'))
    assert.ok(scenarios.d2Revision.missing.includes('validate_d2'))
    assert.ok(!combined.requested.includes('update_diagram'))
  }
  assert.ok(write.scenarios.changedRequirement.missing.includes('set_field'))
  assert.ok(read.combined.missing.every(name=>access.read.includes(name)))
})

test('mandatory companion blockers survive a matching topology and a creatable draft',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'aw50-companion-'))
  const client=new Client({name:'aw50-companion',version:'1'})
  t.after(async()=>{try{await client.close()}finally{rmSync(dir,{recursive:true,force:true})}})
  await client.connect(new StdioClientTransport({command:process.execPath,
    args:[join(import.meta.dirname,'..','mcp.mjs'),'--read-only'],env:{AZWEAVE_DIR:dir}}))
  const fixture=name=>readFileSync(join(import.meta.dirname,'..','examples',name),'utf8')
  const spec=JSON.parse(fixture('Orders API private.spec.json'))
  const text=fixture('Orders API.azweave').replace('protocol: TDS','protocol: TDS\n  connectivity: public')
  const map={nodes:['api','db'],edges:[{src:'api',dst:'db'}]}
  const call=async(name,args)=>{
    const result=await client.callTool({name,arguments:{spec,text,...args}})
    assert.ok(!result.isError,result.content[0].text)
    return result.structuredContent
  }
  const draft=await call('propose_design',{proposal:{map}})
  assert.equal(draft.coverage,'matched')
  assert.equal(draft.canCreate,true)
  assert.equal(draft.checks.results.find(c=>c.id==='sql-path').outcome,'violated')
  const review=await call('evaluate_architecture',{format:'azweave'})
  assert.ok(review.readiness.blockers.some(b=>b.code==='check-violated'&&b.requirement==='sql-private'))
  assert.ok(review.readiness.blockers.some(b=>b.code==='uncovered'&&b.id==='audit-owner'))
  assert.deepEqual(readdirSync(dir),[])
})
