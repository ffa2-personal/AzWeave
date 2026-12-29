import test from 'node:test'
import assert from 'node:assert/strict'
import {review} from '../src/intelligence/intelligence.mjs'
import {services,findServices} from '../src/intelligence/services.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {readFileSync} from 'node:fs'
import {guidance,modelChecks} from '../src/intelligence/guidance.mjs'
import {durationSeconds} from '../src/core/azweave.mjs'
import {sources} from '../src/intelligence/guidance-sources.mjs'
import {findingTarget} from '../src/core/records.mjs'

test.after(disposeD2)
test('origin restrictions apply only to direct edge-to-compute paths',async()=>{
  const result=await review(`edge: {service: azure.front-door}
gateway: {service: azure.application-gateway}
api: {service: azure.container-apps}
web: {service: azure.app-service}
storage: {service: azure.managed-redis}
proxy: {service: azure.api-management}
edge -> api
edge -> api
web <- gateway
web -> edge
gateway -- api
edge -> storage
edge -> proxy -> web`,{format:'azweave'})
  const origins=result.findings.filter(f=>f.id==='front-door-origin')
  assert.deepEqual(origins.map(f=>f.ids),[['edge','api'],['gateway','web']])
  assert.ok(guidance('application gateway').some(r=>r.id==='front-door-origin'))
})
test('prompt filtering applies only to direct app-to-generative-model paths',async()=>{
  const result=await review(`web: {service: azure.app-service}
app: {service: power.power-apps}
worker: {service: azure.functions}
proxy: {service: azure.api-management}
model: {service: azure.openai}
catalog: {service: azure.foundry-models}
hub: {service: azure.foundry}
speech: {service: azure.speech}
filter: {service: azure.content-safety}
web -> model
web -> model
catalog <- app
worker -> hub
model -> worker
app -- model
web -> speech
web -> filter
proxy -> catalog`,{format:'azweave'})
  const filtered=result.findings.filter(f=>f.id==='content-safety')
  assert.deepEqual(filtered.map(f=>f.ids),[['web','model'],['app','catalog'],['worker','hub']])
  assert.equal(filtered[0].question,'Where are prompts and responses filtered, and who reviews blocked content?')
  assert.deepEqual(filtered[0].sources.map(s=>s.url),['https://learn.microsoft.com/en-us/azure/well-architected/ai/responsible-ai','https://learn.microsoft.com/en-us/azure/foundry/guardrails/guardrails-overview'])
  assert.ok(guidance('foundry models').some(r=>r.id==='content-safety'))
})
test('guidance is searchable and traces every rule to an official source',()=>{
  const all=guidance()
  assert.equal(new Set(all.map(r=>r.id)).size,all.length)
  const used=new Set()
  for(const r of all){
    assert.ok(r.appliesWhen&&r.rationale&&r.sources.length,r.id)
    for(const s of r.sources){
      assert.equal(new URL(s.url).origin,'https://learn.microsoft.com')
      used.add(s.id)
    }
  }
  assert.deepEqual(used,new Set(Object.keys(sources)))
  assert.ok(guidance('landing zone').some(r=>r.sources.some(s=>s.collection==='Cloud Adoption Framework')))
  assert.ok(guidance('queue').some(r=>r.sources.some(s=>s.id==='queue')))
})
const text=`cloud: {
  web: Web {icon: "azure:app-services"}
  db: Orders {icon: "azure:sql-database"}
  web -> db: Query
}`
test('service profiles resolve to Learn and review distinguishes evidence from suggestions',async()=>{
  for(const s of services)assert.equal(new URL(s.learn).origin,'https://learn.microsoft.com')
  assert.equal(findServices('APIM')[0].role,'Gateway')
  const r=await review(text)
  assert.ok(r.findings.some(f=>f.pillar==='Reliability'&&f.ids.includes('cloud.db')))
  assert.ok(!r.suggestions.some(s=>s.dst==='cloud.db'))
  const suggestion=r.suggestions.find(s=>s.target.icon==='azure:application-insights')
  assert.ok(suggestion.sources.some(s=>s.id==='telemetry'))
  const next=await review(text+'\n'+suggestion.d2)
  assert.ok(next.flows.some(e=>e.src==='cloud.web'&&e.dst==='cloud.application_insights'))
  assert.ok(!next.suggestions.some(s=>s.target.icon==='azure:application-insights'))
})
test('managed identity guidance follows directed paths, not proximity or label text',async()=>{
  for(const [edge,expected] of [['web -> db',1],['db <- web',1],['db -> web',0],['db -- web',0],['web -> proxy -> db',0],['web -> db; web -> db',1]]){
    const result=await review(text.replace('web -> db',edge))
    const matched=result.findings.filter(f=>f.id==='managed-sql')
    assert.equal(matched.length,expected,edge)
    if(expected)assert.deepEqual(matched[0].ids,['cloud.web','cloud.db'])
  }
})
test('findings covered by a question or decision are marked tracked and stay listed',async()=>{
  const design='api: {service: azure.app-service}\ndb: {service: azure.sql-database}\ncopy: {service: azure.sql-database}\napi -> db: Insert\napi -> copy\n'
  const found=async(records='',header='# azweave: 0.2\n')=>(await review(header+records+design,{format:'azweave'})).findings
  const marks=findings=>findings.filter(f=>f.tracked).map(f=>[f.id,f.ids,f.tracked])
  const question=(fields,id='sql-auth')=>`questions: {${id}: "How does the API sign in?" {${fields}}}\n`
  const plain=await found()
  assert.deepEqual(plain.map(f=>[f.id,f.ids]).slice(0,3),[['managed-sql',['api','db']],['managed-sql',['api','copy']],['flow-labels',['api','copy']]])
  assert.ok(plain.every(f=>!Object.hasOwn(f,'tracked')))
  // A connection target tracks that path only; the finding keeps its place and content.
  const path=await found(question('rule: managed-sql; on: "api -> db"'))
  assert.deepEqual(marks(path),[['managed-sql',['api','db'],{kind:'question',id:'sql-auth',status:'open'}]])
  assert.deepEqual(path.map(({tracked,...f})=>f),plain)
  // A node target tracks findings naming that node; no target tracks the rule everywhere.
  assert.deepEqual(marks(await found(question('rule: managed-sql; on: copy; status: dropped'))),[['managed-sql',['api','copy'],{kind:'question',id:'sql-auth',status:'dropped'}]])
  assert.deepEqual(marks(await found(question('rule: restore; on: db'))).map(([id,ids])=>[id,ids]),[['restore',['db','copy']]])
  assert.deepEqual(marks(await found(question('rule: managed-sql'))).map(([,ids])=>ids),[['api','db'],['api','copy']])
  for(const fields of ['rule: managed-sql; on: "db -> api"','rule: managed-sql; on: api.db','rule: private-dns; on: "api -> db"','on: "api -> db"'])
    assert.deepEqual(marks(await found(question(fields))),[],fields)
  // A live decision outranks a question; a superseded one gives way.
  const decided=status=>question('rule: managed-sql')+`decisions: {use-mi: "Use managed identity" {status: ${status}; rule: managed-sql; on: "api -> db"}}\n`
  assert.deepEqual(marks(await found(decided('agreed'))).map(([,,t])=>t),[{kind:'decision',id:'use-mi',status:'agreed'},{kind:'question',id:'sql-auth',status:'open'}])
  assert.deepEqual(marks(await found(decided('superseded'))).map(([,,t])=>t.kind),['question','question'])
  // In 0.1 the same words are shapes, so nothing is tracked.
  assert.ok((await found(question('rule: managed-sql'),'')).every(f=>!f.tracked))
  // A new record points at the finding's node or drawn connection, else at the whole diagram.
  const {findings,flows}=await review(design+'copy <- db\n',{format:'azweave'})
  const target=id=>findingTarget(findings.find(f=>f.id===id),flows)
  assert.deepEqual(['managed-sql','capacity','restore'].map(target),['api -> db','api',undefined])
  assert.deepEqual(findings.find(f=>f.id==='restore').ids,['db','copy'])
  // `copy <- db` is drawn, so only db -> copy can be a target, and only for a rule about connections.
  assert.deepEqual([['copy','db'],['db','copy']].map(ids=>findingTarget({id:'flow-labels',ids},flows)),[undefined,'db -> copy'])
  assert.equal(findingTarget({id:'auth-without-identity',ids:['api','db']},flows),'api -> db')
})
const modelIds=['residency-region','residency-unplaced','availability-redundancy','rpo-redundancy','identity-unused','auth-without-identity']
const declared=async(source,format='azweave')=>(await review(source,{format})).findings.filter(f=>modelIds.includes(f.id))
const orders=readFileSync(new URL('../examples/Orders API.azweave',import.meta.url),'utf8')
test('residency questions need a known region outside a known geography',async()=>{
  const placed=(residency,region)=>declared(`requirements: {data-residency: ${residency}}\ndb: {service: azure.sql-database; region: ${region}}`)
  const [found,...rest]=await placed('EU','eastus')
  assert.deepEqual([found.id,found.ids,found.pillar,rest.length],['residency-region',['db'],'Governance',0])
  assert.equal(found.question,'Does db in eastus store or replicate data covered by the EU residency requirement?')
  assert.match(found.evidence,/region eastus, data-residency EU/)
  assert.ok(found.appliesWhen&&found.rationale&&found.sources.some(s=>s.id==='regions'))
  assert.deepEqual((await placed('eu','"East US"')).map(f=>f.id),['residency-region'])
  for(const [residency,region] of [['EU','westeurope'],['EU','"West Europe"'],['EU','mars-1'],['Atlantis','eastus'],['Atlantis','mars-1']])
    assert.deepEqual(await placed(residency,region),[],`${residency} ${region}`)
  const unplaced=await declared('requirements: {data-residency: UK}\ndb: {service: azure.sql-database}\nweb: {service: azure.app-service}')
  assert.deepEqual(unplaced.map(f=>[f.id,f.ids,f.question]),[['residency-unplaced',['db'],'Where will db store its data and backups?']])
  assert.deepEqual(await declared('requirements: {data-residency: Atlantis}\ndb: {service: azure.sql-database}'),[])
})
test('availability and recovery point targets ask about undeclared redundancy',async()=>{
  const web=(availability,fields='')=>declared(`requirements: {availability: ${availability}}\nweb: {service: azure.app-service${fields}}\nedge: {service: azure.front-door}`)
  const [found,...rest]=await web('99.95%')
  assert.deepEqual([found.id,found.ids,found.pillar,rest.length],['availability-redundancy',['web'],'Reliability',0])
  assert.equal(found.question,'Which redundancy for web supports the 99.95% target, including its dependencies?')
  assert.deepEqual((await web('99.9')).map(f=>f.id),['availability-redundancy'])
  assert.deepEqual(await web('99.95%','; redundancy: zone'),[])
  for(const availability of ['99.5%','high','999%'])assert.deepEqual(await web(availability),[],availability)
  const sql=(rpo,fields='')=>declared(`requirements: {recovery-point: ${rpo}}\ndb: {service: azure.sql-database${fields}}\nweb: {service: azure.app-service}`)
  const [point,...others]=await sql('PT30M')
  assert.deepEqual([point.id,point.ids,point.pillar,others.length],['rpo-redundancy',['db'],'Reliability',0])
  assert.equal(point.question,'How will db meet a PT30M recovery point: backups, geo-replication or both?')
  for(const rpo of ['1h','0','"45 minutes"'])assert.deepEqual((await sql(rpo)).map(f=>f.id),['rpo-redundancy'],rpo)
  assert.deepEqual(await sql('PT30M','; redundancy: geo'),[])
  for(const rpo of ['4h','PT1H1S','soon','200ms'])assert.deepEqual(await sql(rpo),[],rpo)
})
test('recovery targets ask what protects each data store when no vault is shown',async()=>{
  const protection=async(requirements,extra='')=>(await review(`requirements: {${requirements}}
db: {service: azure.sql-database; redundancy: geo}
files: {service: azure.storage-account}
web: {service: azure.app-service}
web -> db
${extra}`,{format:'azweave'})).findings.filter(f=>f.id==='backup-target')
  const found=await protection('recovery-time: 4h; recovery-point: 15m')
  assert.deepEqual(found.map(f=>[f.ids,f.pillar]),[[['db'],'Reliability'],[['files'],'Reliability']])
  assert.equal(found[0].question,'Which service protects db, and how often are restores tested?')
  assert.equal(found[0].evidence,'Declared: recovery-time 4h, recovery-point 15m, no backup or recovery service shown.')
  assert.deepEqual(found[0].sources.map(s=>s.url),['https://learn.microsoft.com/en-us/azure/well-architected/reliability/disaster-recovery','https://learn.microsoft.com/en-us/azure/backup/backup-overview'])
  assert.equal((await protection('recovery-time: 4h'))[0].evidence,'Declared: recovery-time 4h, no backup or recovery service shown.')
  assert.equal((await protection('recovery-point: soon; recovery-time: PT1H')).length,2)
  // Near misses: a vault is shown, or no usable recovery target is declared.
  for(const vault of ['vault: {service: azure.recovery-services-vault}','vault: {service: azure.backup-vault}','vault: {service: Microsoft.RecoveryServices/vaults}','vault: {icon: "azure:backup-vault"}'])
    assert.deepEqual(await protection('recovery-time: 4h; recovery-point: 15m',vault),[],vault)
  assert.equal((await protection('recovery-point: 15m','ops: {service: azure.automation-account}')).length,2)
  for(const requirements of ['availability: 99.99%; data-residency: EU','recovery-time: soon','recovery-point: 15','recovery-time: 200ms'])
    assert.deepEqual(await protection(requirements),[],requirements)
  assert.ok(guidance('backup').some(r=>r.id==='backup-target'))
})
test('capacity uses only valid declared performance targets and keeps recovery targets separate',async()=>{
  const findings=async(goals,version='0.2')=>(await review(`# azweave: ${version}
requirements: {${goals}}
api: {service: azure.app-service}
db: {service: azure.sql-database}
api -> db: Read`,{format:'azweave'})).findings
  const capacity=async(...args)=>(await findings(...args)).find(f=>f.id==='capacity')
  const both=await findings('latency: 200ms; throughput: 500/s; recovery-time: 4h')
  const peak=both.find(f=>f.id==='capacity'),restore=both.find(f=>f.id==='restore')
  assert.equal(peak.question,'How was 500/s at 200ms validated?')
  assert.match(peak.evidence,/Declared targets: latency: 200ms, throughput: 500\/s\.$/)
  assert.match(restore.evidence,/Declared targets: recovery-time: 4h\.$/)
  assert.equal((await capacity('latency: 200ms; throughput: fast')).question,'How was latency of 200ms validated?')
  assert.equal((await capacity('throughput: 12.5/m')).question,'How was throughput of 12.5/m validated?')
  const baseline=await capacity('recovery-time: 4h')
  assert.deepEqual(await capacity('latency: quick; throughput: fast'),baseline)
  assert.deepEqual(await capacity('latency: 200ms; throughput: 500/s','0.1'),baseline)
})
test('landing zone evidence identifies only owners of matching Azure boundaries',async()=>{
  const {findings}=await review(`# azweave: 0.2
zone: {boundary: subscription; owner: Platform; api: {service: azure.app-service; owner: Apps}}
other: {boundary: network; owner: Partners; client}
other.client -> zone.api: Request`,{format:'azweave'})
  const landing=findings.find(f=>f.id==='landing-zone')
  assert.deepEqual(landing.ids,['zone'])
  assert.match(landing.evidence,/Declared boundary owners: zone: Platform\.$/)
  assert.doesNotMatch(landing.evidence,/Partners|Apps/)
})
test('sensitive-public needs both declarations on the same path and tracks the directed endpoints',async()=>{
  const {findings,flows}=await review(`# azweave: 0.2
questions: {access: "Which clients need access?" {rule: sensitive-public; on: "api -> db"}}
db <- api: Read {data: confidential; connectivity: public; encryption: "TLS 1.2"}
api -> db: Write {data: confidential; connectivity: public}
api -> storage: Upload {data: restricted; connectivity: public}
api -> privateStore: Read {data: confidential; connectivity: private}
api -> files: Write {data: restricted; connectivity: private-endpoint}
api -> news: Read {data: public; connectivity: public}
api -> cache: Read {data: internal; connectivity: public}
api -> misc: Read {data: secret; connectivity: public}
api -> logs: Log {data: confidential}
api -> logs: Ping {connectivity: public}`,{format:'azweave'})
  const matches=findings.filter(f=>f.id==='sensitive-public')
  assert.deepEqual(matches.map(f=>findingTarget(f,flows)),['api -> db','api -> storage'])
  assert.equal(matches[0].question,'Is public network access acceptable for confidential data between api and db?')
  assert.equal(matches[1].question,'Is public network access acceptable for restricted data between api and storage?')
  assert.equal(matches[0].pillar,'Security')
  assert.match(matches[0].evidence,/data confidential, connectivity public/)
  assert.deepEqual(matches[0].sources.map(s=>s.url),['https://learn.microsoft.com/en-us/azure/well-architected/security/networking'])
  assert.deepEqual(matches.map(f=>f.tracked?.id),['access',undefined])
})
test('durations convert every accepted form and reject the rest',()=>{
  for(const [value,seconds] of [['0',0],['30s',30],['15m',900],['4h',14400],['2d',172800],['1h 30m',5400],['1h30m',5400],['1.5h',5400],
    ['45 seconds',45],['1 minute',60],['2 hours',7200],['1 day',86400],['PT30M',1800],['pt1h',3600],['PT1H30M15S',5415]])
    assert.equal(durationSeconds(value),seconds,value)
  for(const value of ['','soon','15','1w','P1D','PT',' 5m',null,undefined,900])assert.equal(durationSeconds(value),null,String(value))
})
test('identity questions compare a declared identity with authenticated calls',async()=>{
  const identity=async source=>(await declared(source)).filter(f=>f.pillar==='Security')
  assert.deepEqual(await identity(orders),[])
  const [missing,...rest]=await identity(orders.replace(/^\s*identity:.*\n/m,''))
  assert.deepEqual([missing.id,missing.ids,rest.length],['auth-without-identity',['api','db'],0])
  assert.equal(missing.question,'Which managed identity does api use to reach db?')
  // For a call to SQL, the dependency question already asks how the app signs in.
  const silent=orders.replace(/^\s*authentication:.*\n/m,'')
  assert.deepEqual((await declared(silent)).filter(f=>f.id==='identity-unused'),[])
  const [unused,...more]=await identity(silent.replace('azure.sql-database','azure.storage-account'))
  assert.deepEqual([unused.id,unused.ids,more.length],['identity-unused',['api'],0])
  assert.equal(unused.question,'Which connections from api use its system-assigned identity?')
  // The caller is the arrow's source; a shape without a service has no identity to declare.
  const pair='api: {service: azure.app-service}\ndb: {service: azure.sql-database; identity: system-assigned}\n'
  // Only db can hold the managed identity here, so the one question is which end calls.
  assert.deepEqual((await identity(pair+'db <- api: {authentication: managed-identity}')).map(f=>[f.id,f.ids]),
    [['auth-without-identity',['api','db']]])
  assert.deepEqual((await identity(pair+'db -> api: {authentication: managed-identity}')).map(f=>f.id),[])
  assert.deepEqual(await identity('db: {service: azure.sql-database}\nuser -> db: {authentication: managed-identity}'),[])
})
test('an identity is used when the arrow follows the data into its service',async()=>{
  const unused=async(source,target='lake')=>(await declared(source)).filter(f=>f.id==='identity-unused'&&f.ids[0]===target).map(f=>f.evidence)
  const read=(identity,authentication,storage='')=>`storage: {service: azure.storage-account${storage}}
lake: {service: fabric.lakehouse; identity: ${identity}}
storage -> lake: "Read"${authentication?` {authentication: ${authentication}}`:''}`
  assert.deepEqual(await unused(read('workspace-identity','workspace-identity')),[])
  assert.deepEqual(await unused(read('user-assigned','managed-identity')),[])
  const evidence=['Declared: identity workspace-identity, no connection shown using it.']
  assert.deepEqual(await unused(read('workspace-identity')),evidence)
  assert.deepEqual(await unused(read('workspace-identity','key')),evidence)
  // The source has an identity of its own, so managed-identity describes that caller.
  assert.equal((await unused(read('system-assigned','managed-identity','; identity: system-assigned'))).length,1)
})
test('model checks need an .azweave model and are searchable by ID',async()=>{
  const source=`requirements: {availability: 99.99%; recovery-point: 5m; data-residency: EU}
web: {service: azure.app-service; identity: system-assigned}
db: {service: azure.sql-database; region: eastus}
files: {service: azure.storage-account}
web -> db: {authentication: managed-identity}
files -> db: {authentication: managed-identity}`
  assert.deepEqual(new Set((await declared(source)).map(f=>f.id)),new Set(modelIds.filter(id=>id!=='identity-unused')))
  // In D2 the same words are ordinary child shapes, not declarations.
  const drawn=await review(source.replace(/: \{authentication.*/g,'').replace(/service: azure\.([\w-]+)/g,'icon: "azure:$1"'))
  assert.equal(drawn.model,undefined)
  assert.ok(drawn.nodes.some(n=>n.id==='db.region')&&drawn.nodes.some(n=>n.id==='db'&&n.service.role==='Storage'))
  assert.deepEqual(drawn.findings.filter(f=>modelIds.includes(f.id)),[])
  assert.deepEqual(await declared(text,'d2'),[])
  const expected=[...modelIds,'backup-target','sensitive-public','repeat-delivery']
  assert.deepEqual(modelChecks.map(r=>r.id),expected)
  for(const id of expected){
    const [rule]=guidance(id)
    assert.equal(rule.id,id)
    assert.ok(rule.question&&rule.pillar&&rule.sources.every(s=>sources[s.id]===s))
    // A lookup has no finding, so its question must read without placeholders.
    assert.doesNotMatch(rule.question,/[{}]|undefined/)
  }
})
// AW-52 G4 and G2: a declared fact settles a question, and is reported apart from the findings.
const reviewed=async source=>{
  const {findings,settled,warnings}=await review(source,{format:'azweave'})
  return {findings,settled,warnings,ids:id=>findings.filter(f=>f.id===id).map(f=>f.ids),facts:id=>settled.filter(s=>s.id===id).map(s=>[s.ids,s.fact])}
}
test('managed-sql is settled only when every managed identity call declares the caller\'s permission on the database',async()=>{
  const pair=(calls,head='# azweave: 0.7\n')=>reviewed(`${head}api: {service: azure.app-service; identity: system-assigned}
other: {service: azure.app-service; identity: system-assigned}
db: {service: azure.sql-database}
logs: {service: azure.sql-database}
${calls}`)
  const granted='api -> db: Insert {operation: write-claim; authentication: managed-identity; principal: api; action: insert; scope: db}'
  const settled=await pair(granted)
  assert.deepEqual(settled.ids('managed-sql'),[])
  assert.deepEqual(settled.facts('managed-sql'),[[['api','db'],'Declared: permission insert for api on db (operation write-claim).']])
  assert.ok(settled.settled[0].title&&!('question' in settled.settled[0]))
  // The arrow can follow the data: the caller is still the principal.
  assert.deepEqual((await pair(granted.replace('api -> db','db <- api'))).ids('managed-sql'),[])
  // Near misses keep the question, and it asks for the permission once managed identity is declared.
  const open=['api -> db: Insert {authentication: managed-identity}',
    granted+'\napi -> db: Read {operation: read-claim; authentication: managed-identity}',
    granted+'\napi -> db: Read {authentication: sql-login}',
    // The other direction and an undirected line are still connections between the two.
    granted+'\ndb -> api: Rows {authentication: sql-login}',
    granted+'\napi -- db: Admin {authentication: sql-login}',
    granted+'\napi -- db: Admin {authentication: managed-identity}',
    // A grant to a separately drawn identity is not the caller's own.
    'id: {service: azure.managed-identity}\n'+granted.replace('principal: api','principal: id'),
    granted.replace('principal: api','principal: other'),
    granted.replace('scope: db','scope: logs')]
  for(const calls of open){
    const {findings,settled}=await pair(calls)
    const found=findings.filter(f=>f.id==='managed-sql'&&f.ids.join()==='api,db')
    assert.equal(found.length,1,calls)
    assert.deepEqual(settled,[],calls)
    assert.equal(found[0].sources.length,2)
  }
  assert.equal((await pair(open[0])).findings.find(f=>f.id==='managed-sql').question,'Which database permissions does the managed identity need, and how will you verify them?')
  // Older files keep their meaning: the question and its wording are unchanged.
  for(const head of ['','# azweave: 0.2\n','# azweave: 0.6\n']){
    const {findings,settled}=await pair('api -> db: Insert {authentication: managed-identity}',head)
    assert.equal(findings.find(f=>f.id==='managed-sql').question,'Which database permissions does the managed identity need, and how will you verify them?',head)
    assert.deepEqual(settled,[],head)
    assert.equal((await pair('api -> db: Insert',head)).findings.find(f=>f.id==='managed-sql').question,'Can the application use managed identity with a least-privileged database user?',head)
  }
})
test('private-dns drops the endpoints whose network has a linked private DNS zone',async()=>{
  const design=(extra='')=>reviewed(`net: {boundary: virtual-network
  api: {service: azure.app-service}
  pe: {service: azure.private-endpoint}
  data: {boundary: subnet; pe2: {service: azure.private-endpoint}}
}
spoke: {boundary: virtual-network; pe: {service: azure.private-endpoint}}
loose: {service: azure.private-endpoint}
db: {service: azure.sql-database}
net.api -> net.pe: Query
net.pe -> db: Link
${extra}`)
  const all=[['net.pe','net.data.pe2','spoke.pe','loose']]
  assert.deepEqual((await design()).ids('private-dns'),all)
  const zone='dns: {service: Microsoft.Network/privateDnsZones}\n'
  const linked=await design(zone+'dns -> net: Link')
  assert.deepEqual(linked.ids('private-dns'),[['spoke.pe','loose']])
  assert.deepEqual(linked.facts('private-dns'),[[['net.pe','net.data.pe2'],'Declared: private DNS zone dns linked to network net.']])
  assert.match(linked.findings.find(f=>f.id==='private-dns').question,/resolve to its private IP\?$/)
  // Either direction of the link counts, and every network needs its own.
  assert.deepEqual((await design(zone+'net -- dns')).ids('private-dns'),[['spoke.pe','loose']])
  const both=await design(zone+'dns -> net\ndns -> spoke\ndns -> loose')
  assert.deepEqual(both.ids('private-dns'),[['loose']])
  assert.deepEqual(both.facts('private-dns').map(([ids])=>ids),[['net.pe','net.data.pe2'],['spoke.pe']])
  // Near misses: public DNS, a zone that is drawn but not linked to the network, a record without a link.
  for(const extra of ['dns: {service: azure.dns}\ndns -> net','dns: {service: azure.dns}\ndns -> net: Link\ndns -> net.pe',zone,zone+'dns -> net.pe: A record',zone+'net.api -> dns: Resolve',zone+'dns -> net.data'.replace('net.data','db')]){
    const {ids,settled}=await design(extra)
    assert.deepEqual(ids('private-dns'),all,extra)
    assert.deepEqual(settled,[],extra)
  }
  // A network is recognized as the network view recognizes it.
  for(const boundary of ['boundary: Virtual Network','boundary: vnet','boundary: spoke; address-space: 10.0.0.0/16']){
    const {ids,settled}=await reviewed(`net: {${boundary}; pe: {service: azure.private-endpoint}}\n${zone}dns -> net: Link`)
    assert.deepEqual([ids('private-dns'),settled.length],[[],1],boundary)
  }
  assert.deepEqual((await reviewed(`rg: {boundary: resource-group; pe: {service: azure.private-endpoint}}\n${zone}dns -> rg: Link`)).ids('private-dns'),[['rg.pe']])
  // No endpoint left to ask about: no finding.
  const {findings,settled}=await reviewed(`net: {boundary: virtual-network; pe: {service: azure.private-endpoint}}\n${zone}dns -> net: Link`)
  assert.deepEqual(findings.filter(f=>f.id==='private-dns'),[])
  assert.equal(settled.length,1)
})
test('backup-target accepts a connected replica of the same service in another region',async()=>{
  const stores=(extra,region='northeurope')=>reviewed(`requirements: {recovery-time: 1h}
db: {service: azure.sql-database; region: westeurope}
replica: {service: azure.sql-database${region?'; region: '+region:''}}
files: {service: azure.storage-account; region: northeurope}
${extra}`)
  const replicated=await stores('db -> replica: Replicate')
  assert.deepEqual(replicated.ids('backup-target'),[['files']])
  assert.deepEqual(replicated.facts('backup-target'),[
    [['db'],'Declared: replica (region northeurope) is connected to db (region westeurope) and is the same service.'],
    [['replica'],'Declared: db (region westeurope) is connected to replica (region northeurope) and is the same service.']])
  assert.deepEqual((await stores('replica <- db')).ids('backup-target'),[['files']])
  assert.deepEqual((await stores('db -- replica','"North Europe"')).ids('backup-target'),[['files']])
  // Near misses: not connected, the same region however written, a region the catalog
  // does not recognize, no region, another service.
  const all=[['db'],['replica'],['files']]
  for(const [extra,region] of [['',undefined],['db -> replica','"West Europe"'],['db -> replica','west-europe'],['db -> replica','mars-1'],['db -> replica',''],['db -> files',undefined]]){
    const {ids,settled}=await stores(extra,region)
    assert.deepEqual(ids('backup-target'),all,extra+region)
    assert.deepEqual(settled,[],extra+region)
  }
  // A vault still answers for every store, as before, and adds nothing to settled.
  const vault=await stores('vault: {service: azure.backup-vault}')
  assert.deepEqual([vault.ids('backup-target'),vault.settled],[[],[]])
})
test('an explicit redundancy of none does not answer an availability target',async()=>{
  const db=(availability,redundancy)=>reviewed(`requirements: {availability: ${availability}}\ndb: {service: azure.sql-database${redundancy?'; redundancy: '+redundancy:''}}`)
  const stated=await db('99.99%','none')
  assert.deepEqual(stated.ids('availability-redundancy'),[['db']])
  const [found]=stated.findings.filter(f=>f.id==='availability-redundancy')
  assert.equal(found.evidence,'Declared: availability 99.99%, redundancy none.')
  assert.equal(found.question,'Which redundancy for db supports the 99.99% target, including its dependencies?')
  assert.deepEqual((await db('99.9','None')).ids('availability-redundancy'),[['db']])
  assert.equal((await db('99.9')).findings.find(f=>f.id==='availability-redundancy').evidence,'Declared: availability 99.9, no redundancy.')
  // Any other value, and a lower target, behave as before.
  for(const [availability,redundancy] of [['99.99%','geo'],['99.99%','zone-redundant'],['99.99%','nonexistent'],['99.5%','none'],['high','none']])
    assert.deepEqual((await db(availability,redundancy)).ids('availability-redundancy'),[],availability+redundancy)
})
test('an open question about a settled rule keeps the rule\'s place in the priorities',async()=>{
  const source=granted=>`# azweave: 0.7
questions: {grants: "Which grants does the API need?" {rule: managed-sql; on: "api -> db"}}
api: {service: azure.app-service; identity: system-assigned}
db: {service: azure.sql-database}
api -> db: Insert {operation: write; authentication: managed-identity${granted?'; principal: api; action: insert; scope: db':''}}`
  const item=async granted=>{
    const {priorities,settled}=await review(source(granted),{format:'azweave'})
    const {rank,audience,record}=priorities.items.find(i=>i.record==='grants')
    return [rank,audience,record,settled.length]
  }
  assert.deepEqual(await item(false),[2,'team','grants',0])
  assert.deepEqual(await item(true),[2,'team','grants',1])
})
test('settled facts never reach findings or warnings, and D2 has none',async()=>{
  const source=`# azweave: 0.7
requirements: {recovery-time: 1h}
net: {boundary: virtual-network; pe: {service: azure.private-endpoint}}
dns: {service: Microsoft.Network/privateDnsZones}
api: {service: azure.app-service; identity: system-assigned}
db: {service: azure.sql-database; region: westeurope}
replica: {service: azure.sql-database; region: northeurope}
dns -> net: Link
db -> replica: Replicate
api -> db: Insert {operation: write; authentication: managed-identity; principal: api; action: insert; scope: db}`
  const {findings,settled,warnings}=await reviewed(source)
  assert.deepEqual(settled.map(s=>s.id),['managed-sql','private-dns','backup-target','backup-target'])
  for(const id of ['managed-sql','private-dns','backup-target'])
    assert.ok(![...findings,...warnings].some(item=>item.id===id||item.code===id),id)
  for(const s of settled)assert.deepEqual(Object.keys(s),['id','title','ids','fact'])
  const drawn=await review('api: {icon: "azure:app-services"}\ndb: {icon: "azure:sql-database"}\npe: {icon: "azure:private-endpoints"}\napi -> db')
  assert.deepEqual(drawn.settled,[])
  assert.deepEqual(['managed-sql','private-dns'].map(id=>drawn.findings.some(f=>f.id===id)),[true,true])
})
