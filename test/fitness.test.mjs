import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {evaluateChecks,verificationSummary,outcomeCounts,checksText,fitnessScope,outcomes} from '../src/intelligence/fitness.mjs'
import {parseSpec} from '../src/core/architecture-spec.mjs'
import {compileAzWeave} from '../src/core/azweave.mjs'
import {trace,coverageText} from '../src/core/traceability.mjs'
import {inspect} from '../src/core/inspect.mjs'
import {review} from '../src/intelligence/intelligence.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'

test.after(disposeD2)
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
// The worked example of docs/specs/SDA.md: one private connection and one check on it.
const orders=read('examples/Orders API private.azweave'),companion=read('examples/Orders API private.spec.json')
const sqlPath={edge:{src:'api',dst:'db',index:0}}
const declared='  connectivity: private-endpoint\n'
const edit=change=>{
  const spec=JSON.parse(companion)
  change(spec)
  return spec
}
// A check and the link it requires, on the first requirement unless another is named.
const withChecks=(...checks)=>edit(spec=>{
  spec.checks=checks.map(check=>({requirement:'sql-private',op:'eq',...check}))
  spec.links=spec.checks.map(({requirement,target})=>({requirement,target})).filter((link,i,all)=>all.findIndex(other=>JSON.stringify(other)===JSON.stringify(link))===i)
})
async function evaluate(text,spec=companion,scope){
  const {shapes,edges,model,boards}=await inspect(text,{format:'azweave'}),parsed=parseSpec(spec,model)
  const fitness=evaluateChecks(parsed,model,{shapes,edges,...scope})
  return {...fitness,parsed,model,boards,index:trace(parsed,{shapes,edges},model),summary:verificationSummary(parsed,fitness.results)}
}
const found=({diagnostics})=>diagnostics.map(({code,pointer})=>[code,pointer])
const brief=({results})=>results.map(({id,outcome,observed,pointer})=>[id,outcome,observed,pointer])
function freeze(value){
  if(value&&typeof value==='object')Object.values(Object.freeze(value)).forEach(freeze)
  return value
}

test('the published pair is the target fixture of the track',()=>{
  const [,fixture]=read('docs/specs/SDA.md').match(/```json\n([\s\S]+?)\n```/)
  assert.deepEqual(JSON.parse(companion),JSON.parse(fixture))
  const parsed=parseSpec(companion)
  assert.deepEqual(parsed.diagnostics,[])
  assert.deepEqual(parsed.checks,[{id:'sql-path',requirement:'sql-private',target:sqlPath,field:'connectivity',op:'eq',expected:'private-endpoint'}])
  assert.deepEqual(parsed.requirements.map(r=>r.verification),['model','review'])
  // Two explicit services and one directed connection that declares private-endpoint.
  const {model,warnings}=compileAzWeave(orders)
  assert.deepEqual(warnings,[])
  assert.deepEqual([model.version,model.services.map(s=>[s.id,s.catalogId]),model.connections],
    ['0.2',[['api','azure.app-service'],['db','azure.sql-database']],[{src:'api',dst:'db',arrow:'->',connectivity:'private-endpoint'}]])
})

test('1. the Orders check is satisfied for private-endpoint, violated for public and unknown for missing or unrecognized connectivity',async()=>{
  const first=await evaluate(orders)
  assert.deepEqual(first.diagnostics,[])
  // Exactly these keys, with null for what is absent.
  assert.deepEqual(first.results,[{id:'sql-path',requirement:'sql-private',basis:'model',outcome:'satisfied',gating:true,target:sqlPath,field:'connectivity',op:'eq',
    expected:'private-endpoint',observed:'private-endpoint',pointer:'/connections/0/connectivity',reason:null}])
  assert.equal(first.model.connections[0].connectivity,'private-endpoint')
  // The initial fixture of the track: 1/2 traced, sql-path satisfied, audit-owner still needs a reviewer.
  assert.equal(coverageText(first.index.coverage),'1/2 (50%)')
  assert.deepEqual(first.summary,[
    {requirement:'sql-private',method:'model',gating:true,status:'satisfied',blocking:false,checks:['sql-path'],reason:null},
    {requirement:'audit-owner',method:'review',gating:true,status:'not-checked',blocking:false,checks:[],reason:'Requirement audit-owner has no check. It is verified by review.'}
  ])
  assert.equal(checksText(first.results),'1 satisfied · 0 violated · 0 unknown')

  const open=await evaluate(orders.replace('private-endpoint','public'))
  assert.deepEqual(open.diagnostics,[])
  assert.deepEqual(brief(open),[['sql-path','violated','public','/connections/0/connectivity']])
  assert.equal(open.results[0].reason,'connection api → db [0] declares connectivity public, not private-endpoint.')
  assert.deepEqual(open.summary[0],{requirement:'sql-private',method:'model',gating:true,status:'violated',blocking:true,checks:['sql-path'],reason:'Violated: sql-path.'})
  // Another recognized private path is still not the one the requirement names.
  assert.deepEqual(brief(await evaluate(orders.replace('private-endpoint','private'))),[['sql-path','violated','private','/connections/0/connectivity']])

  // Nothing declared: the pointer names the connection that lacks the field.
  const silent=await evaluate(orders.replace(declared,''))
  assert.deepEqual(silent.diagnostics,[])
  assert.deepEqual(brief(silent),[['sql-path','unknown',null,'/connections/0']])
  assert.equal(silent.results[0].reason,'connection api → db [0] declares no connectivity.')
  assert.deepEqual([silent.summary[0].status,silent.summary[0].blocking,silent.summary[0].reason],['unknown',true,'Unknown: sql-path. An unknown result is not a pass.'])
  // A value outside the vocabulary is never compared, whatever it resembles.
  for(const value of ['Private-Endpoint','privatelink','"private endpoint"','PRIVATE-ENDPOINT']){
    const odd=await evaluate(orders.replace('private-endpoint',value)),written=value.replaceAll('"','')
    assert.deepEqual(brief(odd),[['sql-path','unknown',written,'/connections/0/connectivity']],value)
    assert.equal(odd.results[0].reason,`connection api → db [0] declares connectivity "${written}", which is not a recognized value, so it is not compared.`)
    assert.deepEqual(odd.diagnostics,[])
  }
  // The check reads the model, so the example without the field is unknown as well.
  const {results:[plain]}=await evaluate(read('examples/Orders API.azweave'))
  assert.deepEqual([plain.outcome,plain.observed,plain.pointer],['unknown',null,'/connections/0'])
})

test('2. a missing edge reports a broken reference and a board cannot inherit a base-view pass',async()=>{
  for(const text of [orders.replace(/^api -> db[\s\S]+$/m,''),orders.replace(/^db: [\s\S]+$/m,''),orders.replace('api -> db','db -> api')]){
    const cut=await evaluate(text)
    assert.deepEqual(found(cut),[['missing-target','/checks/0/target']])
    assert.match(cut.diagnostics[0].message,/^No connection api → db in the base diagram\./)
    assert.deepEqual(brief(cut),[['sql-path','unknown',null,null]])
    assert.equal(cut.results[0].reason,'Broken reference. '+cut.diagnostics[0].message)
    // The same broken reference trace() reports on the link, found by the same resolver.
    assert.deepEqual(found(cut.index),[['missing-target','/links/0/target']])
    assert.equal(cut.index.diagnostics[0].message,cut.diagnostics[0].message)
    assert.equal(cut.summary[0].blocking,true)
  }
  // An index the pair does not have is a structural error too.
  const beyond=await evaluate(orders,withChecks({id:'second',target:{edge:{src:'api',dst:'db',index:1}},field:'connectivity',expected:'private-endpoint'}))
  assert.deepEqual([found(beyond),brief(beyond)],[[['missing-target','/checks/0/target']],[['second','unknown',null,null]]])
  assert.deepEqual(found(await evaluate(orders,withChecks({id:'ghost',target:{node:'cache'},field:'region',expected:'westeurope'}))),[['missing-target','/checks/0/target']])

  // A scenario redraws the base connection. The model describes the base view only.
  for(const kind of ['scenarios','layers','steps']){
    const boarded=orders+`${kind}: {\n  failover: {\n    api -> db: "Insert order"\n  }\n}\n`
    const base=await evaluate(boarded)
    assert.deepEqual(base.boards,[{kind,name:'failover'}])
    assert.deepEqual([base.diagnostics,brief(base)],[[],[['sql-path','satisfied','private-endpoint','/connections/0/connectivity']]])
    assert.match(fitnessScope(base.results,base.boards.length),/base diagram[\s\S]+ 1 board \(layer, scenario or step\) was not evaluated\.$/)
    const board=await evaluate(boarded,companion,{board:base.boards[0]})
    assert.deepEqual([board.diagnostics,brief(board)],[[],[['sql-path','unknown',null,null]]])
    assert.equal(board.results[0].reason,`Checks read the base diagram only. The board ${kind} failover has no model of its own and cannot inherit a base result.`)
    assert.equal(board.summary[0].blocking,true)
    assert.equal((await evaluate(boarded,companion,{board:'failover'})).results[0].outcome,'unknown')
  }
  assert.match(fitnessScope([{}],3),/ 3 boards \(layers, scenarios or steps\) were not evaluated\.$/)
  // A target missing from the board is still a broken reference, not a quiet unknown.
  const {model}=await inspect(orders,{format:'azweave'})
  assert.deepEqual(found(evaluateChecks(parseSpec(companion,model),model,{shapes:[{id:'api'}],edges:[],board:'failover'})),[['missing-target','/checks/0/target']])
})

test('3. a tracked question or an agreed decision leaves a contradictory check violated',async()=>{
  const open=orders.replace('private-endpoint','public')
  const question='questions: {managed-sql: "Which database permissions does the API need?" {on: "api -> db"; rule: managed-sql}}\n'
  const decision='decisions: {sql-public: "Keep SQL public during the pilot" {status: agreed; on: "api -> db"; rule: managed-sql}}\n'
  const tracked=async text=>(await review(text,{format:'azweave'})).findings.find(f=>f.id==='managed-sql').tracked
  const violated=[['sql-path','violated','public','/connections/0/connectivity']]
  assert.equal(await tracked(open),undefined)
  assert.deepEqual(brief(await evaluate(open)),violated)

  const asked=await evaluate(open+question)
  assert.deepEqual([asked.diagnostics,brief(asked)],[[],violated])
  assert.deepEqual(await tracked(open+question),{kind:'question',id:'managed-sql',status:'open'})
  assert.deepEqual(brief(await evaluate(open+question.replace('{on','{status: answered; answer: "db_datawriter"; on'))),violated)

  // The decision is agreed, recorded on the connection and linked to the requirement, and still overrides nothing.
  const linked=edit(spec=>{spec.links.push({requirement:'sql-private',target:{decision:'sql-public'}},{requirement:'audit-owner',target:{decision:'sql-public'}})})
  const decided=await evaluate(open+decision+question,linked)
  assert.deepEqual([decided.diagnostics,brief(decided)],[[],violated])
  assert.equal(coverageText(decided.index.coverage),'2/2 (100%)')
  assert.deepEqual([decided.summary[0].status,decided.summary[0].blocking],['violated',true])
  assert.deepEqual(await tracked(open+decision+question),{kind:'decision',id:'sql-public',status:'agreed'})
  // Records change neither a pass nor an unknown, and a check never changes what Review tracks.
  assert.deepEqual(brief(await evaluate(orders+decision+question,linked)),[['sql-path','satisfied','private-endpoint','/connections/0/connectivity']])
  assert.deepEqual(brief(await evaluate(orders.replace(declared,'')+decision+question,linked)),[['sql-path','unknown',null,'/connections/0']])
  assert.deepEqual(await tracked(orders+decision+question),{kind:'decision',id:'sql-public',status:'agreed'})
})

test('4. invalid operators and target-field pairs fail validation before evaluation',async()=>{
  const {shapes,edges,model}=await inspect(orders,{format:'azweave'})
  const check=change=>edit(spec=>{Object.assign(spec.checks[0],change)})
  for(const [change,expected] of [
    [{op:'ne'},[['invalid-operator','/checks/0/op']]],
    [{op:'matches',expected:'private.*'},[['invalid-operator','/checks/0/op']]],
    [{op:'EQ'},[['invalid-operator','/checks/0/op']]],
    [{op:['eq']},[['invalid-operator','/checks/0/op']]],
    [{field:'identity'},[['unsupported-field','/checks/0/field']]],
    [{field:'region',expected:'westeurope'},[['unsupported-field','/checks/0/field']]],
    [{field:'sku',expected:'P1v3'},[['unsupported-field','/checks/0/field']]],
    [{field:'label',expected:'Insert order'},[['unsupported-field','/checks/0/field']]],
    [{target:{node:'api'}},[['unsupported-field','/checks/0/field']]],
    [{target:{node:'api'},field:'protocol',expected:'TDS'},[['unsupported-field','/checks/0/field']]],
    [{target:{decision:'sql-auth'}},[['unsupported-target','/checks/0/target']]],
    [{target:{question:'sql-network'},field:'status',expected:'open'},[['unsupported-target','/checks/0/target'],['unsupported-field','/checks/0/field']]]
  ]){
    const parsed=parseSpec(check(change),model)
    assert.deepEqual(found(parsed),expected,JSON.stringify(change))
    assert.deepEqual(parsed.checks,[])
    // Nothing is compared, and nothing is reported as a result.
    const refused=evaluateChecks(parsed,model,{shapes,edges})
    assert.deepEqual(refused,{results:[],diagnostics:[{code:'invalid-spec',pointer:'',message:'Correct the companion before evaluating it. No check was evaluated.'}]})
    assert.deepEqual(verificationSummary(parsed,refused.results),[])
  }
  assert.match(parseSpec(check({op:'ne'})).diagnostics[0].message,/^op: use eq or in\.$/)
  assert.match(parseSpec(check({field:'identity'})).diagnostics[0].message,/^field: "identity" cannot be checked on a connection\. Use connectivity, authentication or protocol\.$/)
  assert.match(parseSpec(check({target:{node:'api'}})).diagnostics[0].message,/cannot be checked on a node\. Use region or identity\.$/)
  assert.deepEqual(found(evaluateChecks(undefined,model,{shapes,edges})),[['invalid-spec','']])
  // A hand-built check that skipped the parser cannot pass either.
  const [{verification,...requirement}]=JSON.parse(companion).requirements
  for(const change of [{op:'ne'},{field:'identity'},{field:'toString'},{target:{decision:'sql-auth'}},{target:{constructor:'api'},field:'length'}]){
    const built={requirements:[requirement],links:[{requirement:'sql-private',target:sqlPath}],checks:[{...JSON.parse(companion).checks[0],...change}]}
    const refused=evaluateChecks(built,model,{shapes,edges})
    assert.deepEqual([found(refused),brief(refused)],[[['unsupported-check','/checks/0']],[['sql-path','unknown',null,null]]],JSON.stringify(change))
  }
  const unlinked={requirements:[requirement],links:[],checks:JSON.parse(companion).checks}
  assert.deepEqual(found(evaluateChecks(unlinked,model,{shapes,edges})),[['missing-link','/checks/0']])
  assert.deepEqual(found(evaluateChecks({...unlinked,requirements:[]},model,{shapes,edges})),[['unknown-requirement','/checks/0/requirement']])
})

test('5. repeated runs give byte-identical results and AW-07 guidance still asks its questions',async()=>{
  // A managed-identity call from a service without an identity: Review asks, the check passes.
  const text=orders.replace(declared,declared+'  authentication: managed-identity\n  protocol: TDS\n').replace('service: azure.sql-database','service: azure.sql-database\n  region: eastus')+
    'requirements: {data-residency: EU; availability: 99.95%}\n'
  const spec=withChecks({id:'sql-path',target:sqlPath,field:'connectivity',expected:'private-endpoint'},
    {id:'sql-auth',target:sqlPath,field:'authentication',op:'in',expected:['managed-identity','entra-id']},
    {id:'db-region',target:{node:'db'},field:'region',op:'in',expected:['westeurope','northeurope']})
  const before=JSON.stringify(await review(text,{format:'azweave'}))
  const {shapes,edges,model}=freeze(await inspect(text,{format:'azweave'})),parsed=freeze(parseSpec(freeze(spec),model))
  assert.deepEqual(parsed.diagnostics,[])
  const first=evaluateChecks(parsed,model,{shapes,edges}),bytes=JSON.stringify(first)
  for(let i=0;i<5;i++)assert.equal(JSON.stringify(evaluateChecks(parsed,model,{shapes,edges})),bytes)
  assert.equal(JSON.stringify(evaluateChecks(parseSpec(JSON.stringify(spec),model),model,{shapes,edges})),bytes)
  assert.equal(JSON.stringify(verificationSummary(parsed,first.results)),JSON.stringify(verificationSummary(parsed,evaluateChecks(parsed,model,{shapes,edges}).results)))
  // Results are sorted by ID whatever order the checks were written in.
  assert.deepEqual(brief(first),[['db-region','violated','eastus','/services/1/region'],['sql-auth','satisfied','managed-identity','/connections/0/authentication'],
    ['sql-path','satisfied','private-endpoint','/connections/0/connectivity']])
  const shuffled=parseSpec({...spec,checks:spec.checks.toReversed(),links:spec.links.toReversed()},model)
  assert.equal(JSON.stringify(evaluateChecks(shuffled,model,{shapes,edges})),bytes)
  // The JSON round trip a stored report takes changes nothing.
  assert.deepEqual(JSON.parse(bytes),first)

  // Review is the same before and after, and still asks instead of judging.
  const after=await review(text,{format:'azweave'})
  assert.equal(JSON.stringify(after),before)
  const asked=new Map(after.findings.map(f=>[f.id,f]))
  assert.equal(asked.get('auth-without-identity').question,'Which managed identity does api use to reach db?')
  assert.equal(asked.get('residency-region').question,'Does db in eastus store or replicate data covered by the EU residency requirement?')
  for(const id of ['auth-without-identity','residency-region','availability-redundancy'])assert.deepEqual(Object.keys(asked.get(id)).filter(key=>['outcome','gating','tracked'].includes(key)),[],id)
  // The same questions without any companion, and whatever a check concludes.
  const judged=review(text.replace('private-endpoint','public'),{format:'azweave'})
  assert.deepEqual((await judged).findings.map(f=>[f.id,f.question]),after.findings.map(f=>[f.id,f.question]))
})

test('node checks read declared service fields, and a value that cannot be read is unknown',async()=>{
  const text=`# azweave: 0.2
zone: "Spoke" {
  boundary: vnet; region: westeurope
  api: "Orders API" {service: azure.app-service; identity: system-assigned; region: northeurope}
  db: "Orders database" {service: azure.sql-database; region: "West Europe"}
}
user: "Customer"
user -> zone.api: "Place order" {protocol: HTTPS}
`
  const node=id=>({node:id}),call={edge:{src:'user',dst:'zone.api',index:0}}
  const run=await evaluate(text,withChecks(
    {id:'api-identity',target:node('zone.api'),field:'identity',op:'in',expected:['system-assigned','user-assigned']},
    {id:'api-region',target:node('zone.api'),field:'region',expected:'northeurope'},
    {id:'api-europe',target:node('zone.api'),field:'region',op:'in',expected:['westeurope','swedencentral']},
    {id:'db-region',target:node('zone.db'),field:'region',expected:'westeurope'},
    {id:'db-identity',target:node('zone.db'),field:'identity',expected:'none'},
    {id:'user-region',target:node('user'),field:'region',expected:'westeurope'},
    {id:'zone-region',target:node('zone'),field:'region',expected:'westeurope'},
    {id:'call-protocol',target:call,field:'protocol',expected:'HTTPS'},
    {id:'call-http2',target:call,field:'protocol',op:'in',expected:['HTTP/2','https']}))
  assert.deepEqual(run.diagnostics,[])
  assert.deepEqual(run.results.map(({id,outcome,observed,pointer,reason})=>[id,outcome,observed,pointer,reason]),[
    ['api-europe','violated','northeurope','/services/0/region','node zone.api declares region northeurope, not one of westeurope, swedencentral.'],
    ['api-identity','satisfied','system-assigned','/services/0/identity',null],
    ['api-region','satisfied','northeurope','/services/0/region',null],
    // A protocol is one exact token: no list, and no case folding.
    ['call-http2','violated','HTTPS','/connections/0/protocol','connection user → zone.api [0] declares protocol HTTPS, not one of HTTP/2, https.'],
    ['call-protocol','satisfied','HTTPS','/connections/0/protocol',null],
    ['db-identity','unknown',null,'/services/1','node zone.db declares no identity.'],
    // A display name is recognized by Review, but only the canonical value is compared.
    ['db-region','unknown','West Europe','/services/1/region','node zone.db declares region "West Europe", which is not a recognized value, so it is not compared. Write it as westeurope.'],
    ['user-region','unknown',null,null,'node user is not declared as a service in the model, so it has no region to read.'],
    // A boundary has a region of its own, which its members do not inherit and a check does not read.
    ['zone-region','unknown',null,null,'node zone is not declared as a service in the model, so it has no region to read.']
  ])
  assert.deepEqual(outcomeCounts(run.results),{satisfied:3,violated:2,unknown:4,'not-applicable':0})
  assert.deepEqual(Object.keys(outcomeCounts([])),outcomes)
  assert.equal(checksText(run.results),'3 satisfied · 2 violated · 4 unknown')
  assert.deepEqual(run.summary[0],{requirement:'sql-private',method:'model',gating:true,status:'violated',blocking:true,
    checks:run.results.map(r=>r.id),reason:'Violated: api-europe, call-http2.'})
  for(const [region,hint] of [['mars-1',''],['WESTEUROPE',' Write it as westeurope.']]){
    const {results:[odd]}=await evaluate(text.replace('"West Europe"',region),withChecks({id:'db-region',target:node('zone.db'),field:'region',expected:'westeurope'}))
    assert.deepEqual([odd.outcome,odd.reason],['unknown',`node zone.db declares region "${region}", which is not a recognized value, so it is not compared.${hint}`])
  }
})

test('parallel connections are read by index and never by default',async()=>{
  const read='api -> db: "Read order" {connectivity: public}\n',second={edge:{src:'api',dst:'db',index:1}}
  const spec=withChecks({id:'write-path',target:sqlPath,field:'connectivity',expected:'private-endpoint'},{id:'read-path',target:second,field:'connectivity',expected:'private-endpoint'})
  const both=await evaluate(orders+read,spec)
  assert.deepEqual([both.diagnostics,brief(both)],[[],[['read-path','violated','public','/connections/1/connectivity'],['write-path','satisfied','private-endpoint','/connections/0/connectivity']]])
  // Swapped in the source, each index reads the other connection.
  const swapped=await evaluate(orders.replace(/^api -> db[\s\S]+$/m,'')+read+'api -> db: "Insert order" {connectivity: private-endpoint}\n',spec)
  assert.deepEqual(brief(swapped),[['read-path','satisfied','private-endpoint','/connections/1/connectivity'],['write-path','violated','public','/connections/0/connectivity']])
  // A wildcard draws a connection the model does not declare, so the pairing is not settled.
  for(const extra of ['* -> db: "Probe"\n','api -> *: "Probe"\n','(api -> db)[0]: null\n* -> db: "Probe"\n']){
    const blurred=await evaluate(orders+extra)
    assert.equal(blurred.index.links[0].connection,null,extra)
    assert.deepEqual([blurred.diagnostics,brief(blurred)],[[],[['sql-path','unknown',null,null]]])
    assert.equal(blurred.results[0].reason,'The connections drawn from api to db cannot be paired one to one with those declared in the model, so no connectivity is read. Declare each with its own -> statement.')
  }
  // The reverse direction is another address.
  assert.deepEqual(found(await evaluate(orders+'db -> api: "Change feed" {connectivity: public}\n',
    withChecks({id:'feed',target:{edge:{src:'db',dst:'api',index:1}},field:'connectivity',expected:'public'}))),[['missing-target','/checks/0/target']])
})

test('only an agreed mandatory requirement gates, a retired one is not applicable and no checks claim nothing',async()=>{
  const state=change=>edit(spec=>{Object.assign(spec.requirements[0],change)})
  const open=orders.replace('private-endpoint','public')
  for(const [change,gating] of [[{},true],[{status:'proposed'},false],[{priority:'recommended'},false],[{priority:'optional',status:'proposed'},false]]){
    // Evaluated for information either way.
    const run=await evaluate(open,state(change))
    assert.deepEqual([run.results[0].outcome,run.results[0].gating,run.summary[0].gating,run.summary[0].blocking],['violated',gating,gating,gating],JSON.stringify(change))
  }
  const retired=await evaluate(open,state({status:'retired'}))
  assert.deepEqual(retired.results,[{id:'sql-path',requirement:'sql-private',basis:'model',outcome:'not-applicable',gating:false,target:sqlPath,field:'connectivity',op:'eq',
    expected:'private-endpoint',observed:null,pointer:null,reason:'Requirement sql-private is retired.'}])
  assert.deepEqual(retired.summary[0],{requirement:'sql-private',method:'model',gating:false,status:'not-applicable',blocking:false,checks:['sql-path'],reason:'Requirement sql-private is retired.'})
  assert.equal(checksText(retired.results),'0 satisfied · 0 violated · 0 unknown · 1 not applicable')
  // not-applicable is used for nothing else.
  for(const text of [orders,open,orders.replace(declared,''),orders.replace(/^api -> db[\s\S]+$/m,'')])
    assert.notEqual((await evaluate(text)).results[0].outcome,'not-applicable')

  // A model requirement needs a check; a review requirement does not.
  const bare=await evaluate(orders,edit(spec=>{spec.checks=[]}))
  assert.deepEqual([bare.results,bare.diagnostics],[[],[]])
  assert.deepEqual(bare.summary.map(({requirement,method,status,blocking,reason})=>[requirement,method,status,blocking,reason]),[
    ['sql-private','model','missing-check',true,'Requirement sql-private is verified by model and has no check. Add at least one check that names it.'],
    ['audit-owner','review','not-checked',false,'Requirement audit-owner has no check. It is verified by review.']])
  assert.equal(checksText(bare.results),'No checks')
  assert.match(fitnessScope(bare.results),/^Traceability only:[\s\S]+defines no checks, so nothing was compared and no assurance is claimed\.[\s\S]+not that the design meets it\.$/)
  assert.match(fitnessScope((await evaluate(orders)).results),/^Declared model fields only: 1 check was compared[\s\S]+not the deployed system, and unknown is not a pass\. Nothing was deployed, measured or certified as compliant\.$/)
  assert.deepEqual((await evaluate(orders,edit(spec=>{
    delete spec.checks
    spec.requirements[0].status='proposed'
  }))).summary[0],{requirement:'sql-private',method:'model',gating:false,status:'missing-check',blocking:false,checks:[],
    reason:'Requirement sql-private is verified by model and has no check. Add at least one check that names it.'})
  // A check on a review requirement counts as well, and a pass there still leaves the review to a person.
  const extra=edit(spec=>{
    spec.links.push({requirement:'audit-owner',target:sqlPath})
    spec.checks.push({...spec.checks[0],id:'audit-path',requirement:'audit-owner'})
  })
  assert.deepEqual((await evaluate(orders,extra)).summary[1],{requirement:'audit-owner',method:'review',gating:true,status:'satisfied',blocking:false,checks:['audit-path'],
    reason:'The declared design satisfies each check. Requirement audit-owner is verified by review, which a check does not replace.'})
  assert.deepEqual((await evaluate(open,extra)).summary.map(row=>[row.status,row.blocking]),[['violated',true],['violated',true]])
  // Requirements can precede the design: every target is missing, and nothing passes.
  const early=evaluateChecks(parseSpec(companion))
  assert.deepEqual([found(early),brief(early)],[[['missing-target','/checks/0/target']],[['sql-path','unknown',null,null]]])
})

test('G5. a review requirement stands on dated evidence when a record names it, and as before when none does',async()=>{
  const run=await evaluate(orders),[,before]=run.summary
  assert.deepEqual(before,{requirement:'audit-owner',method:'review',gating:true,status:'not-checked',blocking:false,checks:[],reason:'Requirement audit-owner has no check. It is verified by review.'})
  // The result evidence.mjs returns for dated evidence: nothing compared, the record selected or expired.
  const dated=(outcome,reason=null,state='selected')=>({id:'audit-owner',requirement:'audit-owner',basis:'observation',outcome,gating:true,target:{goal:null},field:'expiresAt',op:null,expected:null,observed:null,
    pointer:null,reason,evidenceRefs:[{id:'audit-report',digest:'a'.repeat(64),capturedAt:null,expiresAt:null,measuredMs:null,state,reason:null}]})
  const stands=results=>verificationSummary(run.parsed,results)[1]
  assert.deepEqual(stands([...run.results,dated('satisfied')]),{...before,status:'satisfied',
    reason:'User-supplied evidence audit-report is current for this design. AzWeave did not open or attest it. Requirement audit-owner is verified by review, which evidence does not replace.'})
  // Expired evidence, or evidence for another design, is unknown and blocks. It never reads as satisfied or as not checked.
  const expired=stands([...run.results,dated('unknown','The newest evidence for requirement audit-owner, audit-report, expired.','expired')])
  assert.deepEqual(expired,{...before,status:'unknown',blocking:true,reason:'The newest evidence for requirement audit-owner, audit-report, expired. An unknown result is not a pass.'})
  assert.deepEqual(stands([...run.results,dated('not-applicable','Requirement audit-owner is retired.')]),before)
  // The model check of another requirement is untouched, and a measurement for a review is never read as one.
  assert.deepEqual(verificationSummary(run.parsed,[...run.results,dated('unknown','Expired.','expired')])[0],run.summary[0])
  // Beside a check of its own: a violated check wins, an unknown check stays unknown, and satisfied needs both.
  const checked=withChecks({id:'sql-path',target:sqlPath,field:'connectivity',expected:'private-endpoint'},{id:'audit-path',requirement:'audit-owner',target:sqlPath,field:'connectivity',expected:'private-endpoint'})
  const both=await evaluate(orders,checked),rows=results=>verificationSummary(both.parsed,results)[1]
  assert.deepEqual([rows(both.results).status,rows(both.results).reason],['satisfied','The declared design satisfies each check. Requirement audit-owner is verified by review, which a check does not replace.'])
  assert.deepEqual([rows([...both.results,dated('satisfied')]).status,rows([...both.results,dated('satisfied')]).reason],
    ['satisfied','The declared design satisfies each check. User-supplied evidence audit-report is current for this design. AzWeave did not open or attest it. Requirement audit-owner is verified by review, which neither replaces.'])
  assert.deepEqual([rows([...both.results,dated('unknown','Expired.','expired')]).status,rows([...both.results,dated('unknown','Expired.','expired')]).blocking],['unknown',true])
  const open=await evaluate(orders.replace('private-endpoint','public'),checked)
  assert.deepEqual([verificationSummary(open.parsed,[...open.results,dated('satisfied')])[1].status,verificationSummary(open.parsed,[...open.results,dated('unknown','Expired.','expired')])[1].status],['violated','violated'])
  const undeclared=await evaluate(orders.replace(declared,''),checked)
  assert.equal(verificationSummary(undeclared.parsed,[...undeclared.results,dated('satisfied')])[1].status,'unknown')
})
