// AW-52 G1: state that a connection must not exist (docs/specs/AW-52-gaps.md).
// Synthetic sources only. Nothing here reads a library, the clock or the network.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {parseSpec,checkOps,prohibitionOps,checkable,vocabulary} from '../src/core/architecture-spec.mjs'
import {canonicalJson,evaluatorVersion} from '../src/core/digest.mjs'
import {inspect} from '../src/core/inspect.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {trace} from '../src/core/traceability.mjs'
import {prepareBaseline,approve,verifyBaseline} from '../src/core/baseline.mjs'
import {designSummary} from '../src/core/summary.mjs'
import {designProposal,proposalInput} from '../src/core/design-proposal.mjs'
import {buildContract} from '../src/core/implementation-contract.mjs'
import {verifyContract} from '../src/core/contract-verification.mjs'
import {architectureReport} from '../src/intelligence/evidence.mjs'
import {evaluateChecks,verificationSummary} from '../src/intelligence/fitness.mjs'
import {reviewReadiness} from '../src/intelligence/readiness.mjs'
import {parsePolicy} from '../src/intelligence/policy-packs.mjs'
import schema from '../schemas/architecture-spec-v1.schema.json' with {type:'json'}
import reportSchema from '../schemas/architecture-report-v1.schema.json' with {type:'json'}

test.after(disposeD2)
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
const at='2026-12-18T09:30:00Z'
const source=(extra='')=>`# azweave: 0.3
decisions: {
  browser-direct: "The browser calls the API directly" {status: agreed}
}
browser: "Browser"
web: "Web server" {service: azure.app-service}
api: "Orders API" {service: azure.app-service}
db: "Orders database" {service: azure.sql-database}
browser -> web: "Load pages" {connectivity: public}
browser -> api: "Call the API" {connectivity: public}
api -> db: "Read and write" {connectivity: private-endpoint; authentication: managed-identity}
${extra}`
const serverCall='web -> api: "Call from the server" {connectivity: private}\n'
const requirement=(id,owner,extra)=>({id,statement:`Statement of ${id}.`,kind:'constraint',priority:'mandatory',status:'agreed',acceptance:`Criterion of ${id}.`,verification:'model',...(owner&&{owner}),...extra})
const noServerCall={id:'no-server-call',requirement:'callers',target:{edge:{src:'web',dst:'api'}},op:'absent'}
const noPublic={id:'no-public',requirement:'private-paths',target:{connections:'all'},field:'connectivity',op:'none',expected:'public'}
const sql={edge:{src:'api',dst:'db',index:0}}
const owners={callers:'Security lead','private-paths':'Security team'}
// By default the requirements are the ones the checks name.
function companion(checks,{requirements=[...new Set(checks.map(check=>check.requirement))].filter(id=>owners[id]).map(id=>requirement(id,owners[id])),links=[]}={}){
  return {schemaVersion:1,requirements,links:[...requirements.map(({id})=>({requirement:id,target:{decision:'browser-direct'}})),...links],checks}
}
async function evaluate(text,spec,scope){
  const {shapes,edges,model}=await inspect(text,{format:'azweave'}),inventory={shapes,edges,...scope},parsed=parseSpec(spec,model)
  const evaluation=architectureReport(parsed,model,inventory),index=trace(evaluation.resolution.spec,inventory,model)
  return {...evaluation,parsed,model,inventory,index,readiness:reviewReadiness({spec:evaluation.resolution.spec,model,index,report:evaluation.report}),
    inputs:{source:text,model,inventory,companion:spec,evaluate:true,evaluatedAt:at,submit:true}}
}
const brief=({report})=>report.results.map(({id,outcome,matches})=>[id,outcome,matches?.map(match=>match.id)])
const codes=items=>items.map(({code,id})=>[code,id])
const sha=value=>createHash('sha256').update(canonicalJson(value)).digest('hex')

test('G1. an absent check is violated while the named connection exists and satisfied once it is gone, without a link to it',async()=>{
  const spec=companion([noServerCall])
  const kept=await evaluate(source(serverCall),spec),gone=await evaluate(source(),spec)
  assert.deepEqual([kept.parsed.diagnostics,gone.parsed.diagnostics],[[],[]])
  // The parsed check holds exactly what was written: no field, no expected value and no index.
  assert.deepEqual(kept.parsed.checks,[noServerCall])
  assert.deepEqual(brief(kept),[['no-server-call','violated',['(web -> api)[0]']]])
  const [result]=kept.report.results
  assert.deepEqual(result,{id:'no-server-call',requirement:'callers',basis:'model',outcome:'violated',gating:true,target:{edge:{src:'web',dst:'api'}},field:null,op:'absent',expected:null,observed:null,pointer:null,
    reason:'Requirement callers (Security lead) prohibits a connection web → api, and the design has (web -> api)[0].',matches:[{id:'(web -> api)[0]',src:'web',dst:'api',index:0}],evidenceRefs:[]})
  // Blocks readiness and approval as any violated check does.
  assert.deepEqual([kept.readiness.status,kept.readiness.defaultExitCode,codes(kept.readiness.blockers)],['incomplete',1,[['check-violated','no-server-call']]])
  const refused=prepareBaseline(kept.inputs)
  assert.deepEqual([refused.state,codes(refused.blockers)],['draft',[['check-violated','no-server-call']]])
  assert.match(refused.blockers[0].message,/web → api.*\(web -> api\)\[0\]/)
  assert.equal(approve(refused,{inputs:kept.inputs,reviewer:'A. Reviewer',approvedAt:at,action:'approve',acceptances:refused.requirements.acceptance}).approved,false)
  // Gone: satisfied, with no diagnostic. A satisfied prohibition is never a broken link.
  assert.deepEqual(brief(gone),[['no-server-call','satisfied',[]]])
  assert.deepEqual([gone.report.diagnostics,gone.index.diagnostics,gone.report.results[0].reason],[[],[],null])
  assert.deepEqual([gone.readiness.status,gone.readiness.blockers],['ready',[]])
  const candidate=prepareBaseline(gone.inputs)
  assert.deepEqual([candidate.state,candidate.blockers],['in-review',[]])
  assert.equal(approve(candidate,{inputs:gone.inputs,reviewer:'A. Reviewer',approvedAt:at,action:'approve',acceptances:candidate.requirements.acceptance}).approved,true)
  assert.equal(verificationSummary(gone.parsed,gone.checks.results)[0].status,'satisfied')
})

test('G1. an absent check reads direction, index and two-way connections, and is unknown when it cannot be read',async()=>{
  const spec=companion([noServerCall])
  // The reverse direction is another connection. One drawn both ways carries the prohibited direction too.
  assert.deepEqual(brief(await evaluate(source('api -> web: "Callback"\n'),spec)),[['no-server-call','satisfied',[]]])
  assert.deepEqual(brief(await evaluate(source('api <-> web: "Sync"\n'),spec)),[['no-server-call','violated',['(api <-> web)[0]']]])
  // With an index only that one is prohibited; without, every parallel connection is listed.
  const twice=source(serverCall+'web -> api: "Second call"\n')
  assert.deepEqual(brief(await evaluate(twice,spec)),[['no-server-call','violated',['(web -> api)[0]','(web -> api)[1]']]])
  const second=companion([{...noServerCall,target:{edge:{src:'web',dst:'api',index:1}}}])
  assert.deepEqual(brief(await evaluate(twice,second)),[['no-server-call','violated',['(web -> api)[1]']]])
  assert.deepEqual(brief(await evaluate(source(serverCall),second)),[['no-server-call','satisfied',[]]])
  // An end that is not in the design is never read as a pass: a misspelt or renamed ID would pass for ever.
  const misspelt=await evaluate(source(serverCall),companion([{...noServerCall,target:{edge:{src:'webb',dst:'api'}}}]))
  assert.deepEqual(brief(misspelt),[['no-server-call','unknown',[]]])
  assert.match(misspelt.report.results[0].reason,/^webb is not in the base diagram/)
  assert.deepEqual(codes(misspelt.readiness.blockers),[['check-unknown','no-server-call']])
  assert.deepEqual(codes(prepareBaseline(misspelt.inputs).blockers),[['check-unknown','no-server-call']])
  // A board has no model of its own, and nothing drawn yet is not an absence.
  assert.deepEqual(brief(await evaluate(source(),spec,{board:'layer network'})),[['no-server-call','unknown',[]]])
  const parsed=parseSpec(spec)
  assert.deepEqual(evaluateChecks(parsed).results.map(result=>result.outcome),['unknown'])
  // A retired requirement prohibits nothing, and a proposed one is evaluated for information.
  const retired=await evaluate(source(serverCall),companion([noServerCall],{requirements:[requirement('callers','Security lead',{status:'retired'})]}))
  assert.deepEqual(retired.report.results.map(result=>[result.outcome,result.gating]),[['not-applicable',false]])
  // Whatever the outcome, the result has every key: a retired prohibition still says that it reads no field.
  assert.deepEqual((({field,expected,matches})=>[field,expected,matches])(retired.report.results[0]),[null,null,[]])
  assert.deepEqual(Object.keys(retired.report.results[0]).sort(),Object.keys((await evaluate(source(),spec)).report.results[0]).sort())
  // An index names the same connection as a link or a comparison with that src, dst and index, also beside one drawn from the other end.
  const mixed=source('db <-> api: "Sync"\n'),first={edge:{src:'api',dst:'db',index:0}}
  const indexed=await evaluate(mixed,companion([{...noServerCall,target:first},{id:'sql-path',requirement:'callers',target:first,field:'connectivity',op:'eq',expected:'private-endpoint'}],{links:[{requirement:'callers',target:first}]}))
  assert.deepEqual(indexed.report.results.map(({id,outcome,matches,pointer})=>[id,outcome,matches?.map(match=>match.id),pointer]),
    [['no-server-call','violated',['(api -> db)[0]'],null],['sql-path','satisfied',undefined,'/connections/2/connectivity']])
  assert.deepEqual(brief(await evaluate(mixed,companion([{...noServerCall,target:{edge:{src:'api',dst:'db'}}}]))),[['no-server-call','violated',['(api -> db)[0]','(db <-> api)[0]']]])
  const proposed=await evaluate(source(serverCall),companion([noServerCall],{requirements:[requirement('callers','Security lead',{status:'proposed'}),requirement('private-paths')]}))
  assert.deepEqual([proposed.report.results.map(result=>[result.outcome,result.gating]),proposed.readiness.blockers.filter(blocker=>blocker.id==='no-server-call')],[[['violated',false]],[]])
})

test('G1. a none check lists every connection that declares the prohibited value',async()=>{
  const spec=companion([noPublic])
  const open=await evaluate(source(),spec)
  assert.deepEqual(open.parsed.diagnostics,[])
  assert.deepEqual(brief(open),[['no-public','violated',['(browser -> api)[0]','(browser -> web)[0]']]])
  const [result]=open.report.results
  assert.deepEqual([result.target,result.field,result.op,result.expected,result.observed,result.pointer],[{connections:'all'},'connectivity','none','public','public',null])
  assert.equal(result.reason,'Requirement private-paths (Security team) prohibits connectivity public, and 2 connections declare it: (browser -> api)[0], (browser -> web)[0].')
  assert.deepEqual(codes(open.readiness.blockers),[['check-violated','no-public']])
  assert.deepEqual(codes(prepareBaseline(open.inputs).blockers),[['check-violated','no-public']])
  // Every connection declares another recognized value: satisfied.
  const closed=source().replaceAll('connectivity: public','connectivity: private')
  const met=await evaluate(closed,spec)
  assert.deepEqual([brief(met),met.report.results[0].observed,met.report.results[0].reason,met.readiness.status],[[['no-public','satisfied',[]]],null,null,'ready'])
  // A connection that declares no value, or one outside the vocabulary, is not known to differ. Unknown is not a pass.
  for(const [extra,named] of [['web -> db: "Undeclared"\n','web → db [0]'],['web -> db: "Odd" {connectivity: Public}\n','web → db [0]']]){
    const unsure=await evaluate(closed+extra,spec)
    assert.deepEqual(brief(unsure),[['no-public','unknown',[]]])
    assert.match(unsure.report.results[0].reason,new RegExp(`^No connection declares connectivity public, but 1 connection declares no recognized connectivity, so it is not known to differ: ${named.replace(/[[\]]/g,'\\$&')}\\.$`))
    assert.deepEqual(codes(unsure.readiness.blockers),[['check-unknown','no-public']])
    // A match still decides: the undeclared connection changes nothing once one is public.
    assert.equal((await evaluate(source()+extra,spec)).report.results[0].outcome,'violated')
  }
  // The other connection fields are read the same way.
  const keys=await evaluate(source('web -> db: "Legacy" {connectivity: private; authentication: key; protocol: TDS}\n'),
    companion([{...noPublic,id:'no-keys',field:'authentication',expected:'key'},{...noPublic,id:'no-tds',field:'protocol',expected:'TDS'}]))
  assert.deepEqual(keys.report.results.map(({id,outcome,matches})=>[id,outcome,matches.map(match=>match.id)]),[['no-keys','violated',['(web -> db)[0]']],['no-tds','violated',['(web -> db)[0]']]])
})

test('G1. prohibitions are validated as strictly as comparisons, and comparisons keep every rule they had',()=>{
  const faults=(check,extra)=>parseSpec({...companion([check]),...extra}).diagnostics.map(({code,pointer})=>[code,pointer])
  assert.deepEqual([faults(noServerCall),faults(noPublic),faults({...noServerCall,target:{edge:{src:'web',dst:'api',index:0}}})],[[],[],[]])
  for(const [check,expected] of [
    [{...noServerCall,field:'connectivity'},[['unknown-key','/checks/0/field']]],
    [{...noServerCall,expected:'public'},[['unknown-key','/checks/0/expected']]],
    [{...noServerCall,target:{node:'api'}},[['unsupported-target','/checks/0/target']]],
    [{...noServerCall,target:{connections:'all'}},[['unsupported-target','/checks/0/target']]],
    [{...noServerCall,target:{edge:{src:'web'}}},[['missing-field','/checks/0/target/edge/dst']]],
    [{...noServerCall,target:{edge:{src:'web',dst:'api',index:-1}}},[['invalid-field','/checks/0/target/edge/index']]],
    [{...noServerCall,requirement:'nobody'},[['unknown-requirement','/checks/0/requirement']]],
    [{id:'x',requirement:'callers',op:'absent'},[['missing-field','/checks/0/target']]],
    [{...noPublic,target:{edge:{src:'web',dst:'api',index:0}}},[['unsupported-target','/checks/0/target']]],
    [{...noPublic,target:{connections:'some'}},[['unsupported-target','/checks/0/target']]],
    [{...noPublic,field:'region'},[['unsupported-field','/checks/0/field']]],
    [{...noPublic,expected:'open'},[['unknown-value','/checks/0/expected']]],
    [{...noPublic,expected:['public']},[['invalid-expected','/checks/0/expected']]],
    [{...noPublic,note:1},[['unknown-key','/checks/0/note']]],
    [(({expected,...rest})=>rest)(noPublic),[['missing-field','/checks/0/expected']]],
    [(({target,...rest})=>rest)(noPublic),[['missing-field','/checks/0/target']]]
  ])assert.deepEqual(faults(check),expected,JSON.stringify(check))
  // A comparison still needs all six keys, an indexed connection and its link, and the scope of a prohibition is no link target.
  const compare={id:'sql-path',requirement:'callers',target:sql,field:'connectivity',op:'eq',expected:'private-endpoint'}
  assert.deepEqual(faults(compare),[['missing-link','/checks/0']])
  assert.deepEqual(faults({...compare,target:{edge:{src:'api',dst:'db'}}}),[['missing-field','/checks/0/target/edge/index']])
  assert.deepEqual(faults({...compare,target:{connections:'all'}}),[['invalid-target','/checks/0/target']])
  assert.deepEqual(faults(noServerCall,{links:[{requirement:'callers',target:{connections:'all'}}]}),[['invalid-target','/links/0/target']])
  assert.deepEqual(faults(noServerCall,{links:[{requirement:'callers',target:{edge:{src:'web',dst:'api'}}}]}),[['missing-field','/links/0/target/edge/index']])
  assert.deepEqual(faults({...compare,op:'ne'}),[['invalid-operator','/checks/0/op']])
  // A policy pack rule keeps the two comparisons.
  for(const op of prohibitionOps)
    assert.deepEqual(parsePolicy({schemaVersion:1,id:'pack',version:'1.0.0',source:'Synthetic',rules:[{id:'rule',statement:'Rule.',targetKind:'edge',field:'connectivity',op,expected:'public'}]}).diagnostics.map(d=>d.code),['invalid-operator'])
  // A hand-built check gets the same validation at evaluation.
  const parsed=parseSpec(companion([noServerCall]))
  for(const check of [{...noServerCall,target:{node:'api'}},{...noPublic,requirement:'callers',field:'region'},{...noPublic,requirement:'callers',target:{connections:'some'}}]){
    const {results,diagnostics}=evaluateChecks({...parsed,checks:[check]},{connections:[]},{shapes:[],edges:[]})
    assert.deepEqual([results.map(result=>result.outcome),diagnostics.map(d=>d.code)],[['unknown'],['unsupported-check']])
  }
})

test('G1. the published schemas describe the three check forms and the new result keys',async()=>{
  const forms=schema.properties.checks.items.anyOf,[compare,absent,none]=forms
  assert.equal(forms.length,3)
  assert.deepEqual([compare.properties.op.enum,absent.properties.op.const,none.properties.op.const],[checkOps,...prohibitionOps])
  assert.deepEqual([absent.required,Object.keys(absent.properties),absent.additionalProperties],[Object.keys(noServerCall),Object.keys(noServerCall),false])
  assert.deepEqual([absent.properties.target.required,absent.properties.target.properties.edge.required,Object.keys(absent.properties.target.properties.edge.properties)],[['edge'],['src','dst'],['src','dst','index']])
  assert.deepEqual([none.required,Object.keys(none.properties),none.additionalProperties],[Object.keys(noPublic),Object.keys(noPublic),false])
  assert.deepEqual([none.properties.target.properties.connections.const,none.properties.field.enum,none.properties.expected.type],['all',checkable.edge,'string'])
  for(const field of checkable.edge)assert.deepEqual(none.allOf.find(rule=>rule.if.properties.field.const===field).then.properties.expected,{$ref:'#/$defs/'+field})
  assert.ok(Object.hasOwn(vocabulary,'connectivity'))
  const result=reportSchema.$defs.result,conflict=reportSchema.properties.conflicts.items
  assert.deepEqual(result.properties.op.enum,[...checkOps,...prohibitionOps,'lte',null])
  assert.ok(!result.required.includes('matches')&&!conflict.required.includes('requirements'))
  const {report}=await evaluate(source(serverCall),companion([noServerCall,noPublic,{id:'server-private',requirement:'private-paths',target:{edge:{src:'web',dst:'api',index:0}},field:'connectivity',op:'eq',expected:'private'}],
    {links:[{requirement:'private-paths',target:{edge:{src:'web',dst:'api',index:0}}}]}))
  // Every key a result or a conflict carries is in the schema, with a permitted type.
  const typed=(value,rule)=>[rule.type].flat().includes(value===null?'null':Array.isArray(value)?'array':Number.isInteger(value)?'integer':typeof value)
  for(const item of report.results)for(const [key,value] of Object.entries(item))assert.ok(result.properties[key]&&typed(value,result.properties[key]),key)
  assert.equal(report.conflicts.length,1)
  for(const item of report.conflicts)for(const [key,value] of Object.entries(item))assert.ok(conflict.properties[key]&&typed(value,conflict.properties[key]),key)
  for(const match of report.results.flatMap(item=>item.matches??[]))assert.deepEqual(Object.keys(match).sort(),result.properties.matches.items.required.toSorted())
})

test('G1. two plain checks that cannot both hold are one conflict naming both requirements and their owners',async()=>{
  const finance=requirement('standard-edge','Finance'),security=requirement('private-paths','Security team')
  const links=[finance,security].map(({id})=>({requirement:id,target:sql}))
  const eq=(id,requirement,expected)=>({id,requirement,target:sql,field:'connectivity',op:'eq',expected})
  const opposed=await evaluate(source(),companion([eq('sql-public','standard-edge','public'),eq('sql-private','private-paths','private-endpoint')],{requirements:[finance,security],links}))
  assert.deepEqual(opposed.resolution.packs,[])
  assert.deepEqual(opposed.report.conflicts,[{id:'sql-private, sql-public',target:sql,field:'connectivity',checks:['sql-private','sql-public'],
    requirements:[{id:'private-paths',owner:'Security team'},{id:'standard-edge',owner:'Finance'}],
    message:'Conflict: sql-private, sql-public allow no common connectivity on connection api → db [0]. Requirements private-paths (Security team) and standard-edge (Finance) cannot both hold. Review the constraints with their owners.'}])
  // The checks are still evaluated, and the conflict blocks through the existing policy-conflict code.
  assert.deepEqual(brief(opposed),[['sql-private','satisfied',undefined],['sql-public','violated',undefined]])
  assert.deepEqual(codes(opposed.readiness.blockers),[['policy-conflict','sql-private, sql-public'],['check-violated','sql-public']])
  assert.equal(opposed.readiness.defaultExitCode,1)
  const candidate=prepareBaseline(opposed.inputs)
  assert.deepEqual(codes(candidate.blockers),[['policy-conflict','sql-private, sql-public'],['check-violated','sql-public']])
  assert.equal(candidate.blockers[0].message,opposed.report.conflicts[0].message)
  assert.deepEqual(candidate.report.conflicts,opposed.report.conflicts)
  // The handoff summary says so too, without a policy pack.
  const text=source(),written=companion([eq('sql-public','standard-edge','public'),eq('sql-private','private-paths','private-endpoint')],{requirements:[finance,security],links})
  assert.match((await designSummary(text,{format:'azweave',spec:written})).markdown,/Conflicting checks:\n\n- \*\*Blocks approval\*\* · `Conflict: sql-private, sql-public allow no common connectivity/)
  assert.doesNotMatch((await designSummary(text,{format:'azweave',spec:companion([noServerCall])})).markdown,/Conflicting checks/)
  const approved=await evaluate(text,companion([noServerCall])),record=approve(prepareBaseline(approved.inputs),{inputs:approved.inputs,reviewer:'A. Reviewer',approvedAt:at,action:'approve',acceptances:[]}).record
  assert.deepEqual(verifyBaseline(record,opposed.inputs).conflicts,opposed.report.conflicts)
  assert.ok(!Object.hasOwn(verifyBaseline(record,approved.inputs),'conflicts'))
  // No owner recorded is said, never guessed. A retired side ends the conflict.
  const unowned=await evaluate(source(),companion([eq('sql-public','standard-edge','public'),eq('sql-private','private-paths','private-endpoint')],{requirements:[requirement('standard-edge'),security],links}))
  assert.deepEqual(unowned.report.conflicts[0].requirements,[{id:'private-paths',owner:'Security team'},{id:'standard-edge',owner:null}])
  assert.match(unowned.report.conflicts[0].message,/standard-edge \(no owner recorded\)/)
  const settled=await evaluate(source(),companion([eq('sql-public','standard-edge','public'),eq('sql-private','private-paths','private-endpoint')],{requirements:[{...finance,status:'retired'},security],links}))
  assert.ok(!Object.hasOwn(settled.report,'conflicts'))
  // A proposed requirement is not yet asked for: its check stays information and causes no conflict, as before this change.
  for(const side of [0,1]){
    const sides=[finance,security].map((record,i)=>i===side?{...record,status:'proposed'}:record)
    const proposed=await evaluate(source(),companion([eq('sql-public','standard-edge','public'),eq('sql-private','private-paths','private-endpoint')],{requirements:sides,links}))
    assert.deepEqual([proposed.resolution.conflicts,Object.hasOwn(proposed.report,'conflicts'),codes(proposed.readiness.blockers).filter(([code])=>code==='policy-conflict')],[[],false,[]])
  }
  // A recommended requirement that was agreed does take part.
  const advisory=await evaluate(source(),companion([eq('sql-public','standard-edge','public'),eq('sql-private','private-paths','private-endpoint')],{requirements:[{...finance,priority:'recommended'},security],links}))
  assert.deepEqual(advisory.report.conflicts.map(conflict=>conflict.id),['sql-private, sql-public'])
  // Overlapping sets are no conflict, and the report then has no conflicts key at all, as before.
  const agree=await evaluate(source(),companion([{...eq('sql-any','standard-edge'),op:'in',expected:['private','private-endpoint']},eq('sql-private','private-paths','private-endpoint')],{requirements:[finance,security],links}))
  assert.deepEqual([agree.resolution.conflicts,Object.hasOwn(agree.report,'conflicts'),agree.readiness.status],[[],false,'ready'])
})

test('G1. a prohibition conflicts with a check that needs what it prohibits',async()=>{
  const finance=requirement('standard-edge','Finance'),security=requirement('private-paths','Security team'),callers=requirement('callers','Security lead')
  const browser={edge:{src:'browser',dst:'web',index:0}},server={edge:{src:'web',dst:'api',index:0}}
  // none public against eq public on one connection.
  const valued=await evaluate(source(),companion([noPublic,{id:'web-public',requirement:'standard-edge',target:browser,field:'connectivity',op:'eq',expected:'public'}],
    {requirements:[finance,security],links:[{requirement:'standard-edge',target:browser}]}))
  assert.deepEqual(valued.report.conflicts.map(({id,target,field,requirements})=>[id,target,field,requirements.map(r=>r.id)]),[['no-public, web-public',browser,'connectivity',['private-paths','standard-edge']]])
  assert.match(valued.report.conflicts[0].message,/^Conflict: no-public, web-public allow no connectivity on connection browser → web \[0\]: no-public prohibits public on any connection\. Requirements private-paths \(Security team\) and standard-edge \(Finance\) cannot both hold\./)
  // A comparison that leaves another value open is no conflict.
  const open=await evaluate(source(),companion([noPublic,{id:'web-any',requirement:'standard-edge',target:browser,field:'connectivity',op:'in',expected:['public','private']}],
    {requirements:[finance,security],links:[{requirement:'standard-edge',target:browser}]}))
  assert.deepEqual(open.resolution.conflicts,[])
  // absent against a comparison on the same connection, which needs it to exist.
  const needed=await evaluate(source(serverCall),companion([noServerCall,{id:'server-private',requirement:'private-paths',target:server,field:'connectivity',op:'eq',expected:'private'}],
    {requirements:[callers,security],links:[{requirement:'private-paths',target:server}]}))
  assert.deepEqual(needed.report.conflicts,[{id:'no-server-call, server-private',target:{edge:{src:'web',dst:'api'}},field:null,checks:['no-server-call','server-private'],
    requirements:[{id:'callers',owner:'Security lead'},{id:'private-paths',owner:'Security team'}],
    message:'Conflict: no-server-call prohibits connection web → api, and server-private reads a field of it, which needs the connection to exist. Requirements callers (Security lead) and private-paths (Security team) cannot both hold. Review the constraints with their owners.'}])
  assert.ok(codes(needed.readiness.blockers).some(([code])=>code==='policy-conflict'))
  // A prohibition that is only proposed conflicts with nothing.
  const tentative=await evaluate(source(serverCall),companion([noServerCall,{id:'server-private',requirement:'private-paths',target:server,field:'connectivity',op:'eq',expected:'private'}],
    {requirements:[{...callers,status:'proposed'},security],links:[{requirement:'private-paths',target:server}]}))
  assert.deepEqual(tentative.resolution.conflicts,[])
  // An absent check on another index, or two prohibitions, do not conflict.
  const apart=await evaluate(source(serverCall),companion([{...noServerCall,target:{edge:{src:'web',dst:'api',index:1}}},noPublic,{id:'server-private',requirement:'private-paths',target:server,field:'connectivity',op:'eq',expected:'private'}],
    {requirements:[callers,security],links:[{requirement:'private-paths',target:server}]}))
  assert.deepEqual(apart.resolution.conflicts,[])
})

test('G1. a conflict with a bound policy rule is reported exactly as before',async()=>{
  const pack={schemaVersion:1,id:'finance',version:'1.0.0',source:'Synthetic cost review',rules:[{id:'sql-public',statement:'SQL is public.',targetKind:'edge',field:'connectivity',op:'eq',expected:'public'}]}
  const finance=requirement('standard-edge','Finance'),security=requirement('private-paths','Security team')
  const spec={...companion([{id:'sql-private',requirement:'private-paths',target:sql,field:'connectivity',op:'eq',expected:'private-endpoint'}],{requirements:[finance,security],links:[finance,security].map(({id})=>({requirement:id,target:sql}))}),
    policyBindings:[{id:'bound',pack:'finance',version:'1.0.0',digest:parsePolicy(pack).digest,rule:'sql-public',requirement:'standard-edge',target:sql}]}
  const {shapes,edges,model}=await inspect(source(),{format:'azweave'})
  const {report}=architectureReport(parseSpec(spec,model),model,{shapes,edges},{policies:[pack]})
  assert.deepEqual(report.conflicts,[{id:'finance:sql-public:bound, sql-private',target:sql,field:'connectivity',checks:['finance:sql-public:bound','sql-private'],
    message:'Policy conflict: finance:sql-public:bound, sql-private allow no common connectivity on connection api → db [0].'}])
})

test('G1. a retired edge in the map is its own finding, and a map without the field is read as before',async()=>{
  const spec={schemaVersion:1,requirements:[]},nodes=['browser','web','api','db']
  const edges=[{src:'browser',dst:'web'},{src:'browser',dst:'api'},{src:'api',dst:'db'}],retiredEdges=[{src:'web',dst:'api'}]
  const ask=(text,map)=>designProposal({spec,text,proposal:{map}})
  const kept=await ask(source(serverCall),{nodes,edges,retiredEdges})
  assert.deepEqual([kept.coverage,kept.canCreate],['retired-present',false])
  assert.deepEqual(kept.warnings.filter(w=>w.code==='retired_edge_present'),[{code:'retired_edge_present',id:'web -> api',
    message:'Retired connection is still in the draft: (web -> api)[0]. Remove it, or take it off map.retiredEdges if it is wanted after all.'}])
  assert.deepEqual(kept.errors,['web -> api · Retired connection is still in the draft: (web -> api)[0]. Remove it, or take it off map.retiredEdges if it is wanted after all.'])
  assert.match(kept.limits[0],/retired connections the map lists/)
  const gone=await ask(source(),{nodes,edges,retiredEdges})
  assert.deepEqual([gone.coverage,gone.canCreate,gone.errors,gone.warnings],['matched',true,[],[]])
  // A missing required connection stays the first reading, and both findings are listed.
  const both=await ask(source(serverCall).replace(/^api -> db:.*$/m,''),{nodes,edges,retiredEdges})
  assert.deepEqual([both.coverage,both.canCreate,both.warnings.map(w=>w.code)],['missing',false,['missing_expected_edge','retired_edge_present']])
  // An edge the map omits is never taken as prohibited: the same draft against a map without the field.
  const plain=await ask(source(serverCall),{nodes,edges})
  assert.deepEqual([plain.coverage,plain.canCreate,plain.errors,plain.warnings,plain.limits],['matched',true,[],[],['Topology checks required IDs and connections only. Identity, network access and deployment remain unverified.']])
  const {limits,...rest}=await ask(source(),{nodes,edges})
  const {limits:stated,...same}=gone
  assert.deepEqual(same,{...rest,map:{nodes,edges,retiredEdges}})
  // The end of a retired connection need not be an expected node; a contradiction or a repeat is refused.
  assert.equal((await ask(source(),{nodes,edges,retiredEdges:[{src:'legacy',dst:'api'}]})).coverage,'matched')
  await assert.rejects(ask(source(),{nodes,edges,retiredEdges:[edges[0]]}),/both required and retired/)
  await assert.rejects(ask(source(),{nodes,edges,retiredEdges:[...retiredEdges,...retiredEdges]}),/each retired connection once/)
  assert.equal(proposalInput.safeParse({map:{nodes,edges,retired:[]}}).success,false)
  // Before a candidate exists nothing is claimed.
  assert.deepEqual((({coverage,canCreate})=>[coverage,canCreate])(await designProposal({spec,proposal:{map:{nodes,edges,retiredEdges}}})),['unknown',false])
})

test('G1. existing companions and maps evaluate exactly as before',async()=>{
  // Digests of {results, diagnostics, counts} taken on the commit before this change.
  for(const [stem,expected,keys] of [
    ['Orders API private','8cb2fd5fee452e4ed3eea4976c27df640518e13a68bc3d6d4e071cc7f49a2779'],
    ['Orders platform','dde37e3550c1985c592742a4767a2a4105d76247e806ee49bd912031b15ced7c']
  ]){
    const {report:{results,diagnostics,counts,...rest},resolution}=await evaluate(read(`examples/${stem}.azweave`),read(`examples/${stem}.spec.json`))
    assert.equal(sha({results,diagnostics,counts}),expected,stem)
    assert.deepEqual([Object.keys(rest).sort(),resolution.conflicts],[['asOf','catalogRevision','designDigest','policyDigests','reportVersion','toolVersion'],[]],stem)
    assert.ok(results.every(result=>!Object.hasOwn(result,'matches')),stem)
  }
  const fixtures='test/fixtures/evaluation/negative/',map=JSON.parse(read(fixtures+'d1.map.json'))
  const limits=['Topology checks required IDs and connections only. Identity, network access and deployment remain unverified.']
  const keys=['assumptions','choices','questions','unresolved','mode','map','gaps','limits','text','companion','requirements','checks','findings','dependencies','issues','warnings','shapeIds','edgeIds','errors','canCreate','coverage']
  for(const [file,expected] of [
    ['d1-defect.azweave',{coverage:'missing',canCreate:false,errors:['web -> vault · Expected connection not found. Check endpoint IDs and direction.'],
      warnings:[{code:'missing_expected_edge',id:'web -> vault',message:'Expected connection not found. Check endpoint IDs and direction.'}],limits,gaps:[]}],
    ['d1-control.azweave',{coverage:'matched',canCreate:true,errors:[],warnings:[],limits,gaps:[]}]
  ]){
    const {coverage,canCreate,errors,warnings,gaps,...rest}=await designProposal({spec:{schemaVersion:1,requirements:[]},text:read(fixtures+file),proposal:{map}})
    assert.deepEqual([{coverage,canCreate,errors,warnings,limits:rest.limits,gaps},Object.keys({...rest,coverage,canCreate,errors,warnings,gaps}).sort()],[expected,keys.toSorted()],file)
  }
  // No outcome of an existing input changed, so the evaluator version stands (docs/specs/README.md).
  assert.equal(evaluatorVersion,1)
})

test('G1. a prohibition travels through an approved contract without a link to its target',async()=>{
  const text=source(),spec=companion([noServerCall],{requirements:[requirement('callers','Security lead')]})
  const {inputs}=await evaluate(text,spec),candidate=prepareBaseline(inputs)
  const approved=approve(candidate,{inputs,reviewer:'A. Reviewer',approvedAt:at,action:'approve',acceptances:candidate.requirements.acceptance})
  assert.equal(approved.approved,true)
  const contract=await buildContract({source:text,companion:spec,baseline:approved.record},{state:'approved',asOf:at})
  await verifyContract(contract)
  assert.ok(contract.entries.some(entry=>entry.text.includes('no-server-call')))
})
