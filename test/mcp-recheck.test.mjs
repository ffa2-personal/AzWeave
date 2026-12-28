import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {test} from 'node:test'
import assert from 'node:assert/strict'

async function session(t,...flags){
  const dir=mkdtempSync(join(tmpdir(),'aw50-recheck-'))
  const client=new Client({name:'aw50-recheck',version:'1'})
  t.after(async()=>{try{await client.close()}finally{rmSync(dir,{recursive:true,force:true})}})
  await client.connect(new StdioClientTransport({command:process.execPath,
    args:[join(import.meta.dirname,'..','mcp.mjs'),...flags],env:{AZWEAVE_DIR:dir}}))
  return {dir,client,call:async(name,args)=>{
    const result=await client.callTool({name,arguments:args})
    assert.ok(!result.isError,result.content[0].text)
    return result.structuredContent
  }}
}

for(const [name,header] of [['Web.azweave','# azweave: 0.2\n'],['Web.d2','']]){
  test('a changed caller asks for a recheck and a new label does not, '+name,async t=>{
    const {call}=await session(t)
    const text=header+'web: Front end\napi: API\ndb: Database\nweb -> api: Request\napi -> db: Query\n'
    const created=await call('create_diagram',{name,text})
    const relabelled=text.replace('Query','Read and write')
    const same=await call('update_diagram',{name,text:relabelled,revision:created.revision})
    assert.equal(same.recheck,undefined)
    const direct=relabelled.replace('web -> api: Request','browser: Browser\nbrowser -> api: Request')
    const {recheck}=await call('update_diagram',{name,text:direct,revision:same.revision})
    assert.deepEqual(recheck.components,{added:['browser'],removed:[]})
    assert.deepEqual(recheck.connections,{added:['browser -> api'],removed:['web -> api']})
    assert.match(recheck.next,name.endsWith('.d2')?/validate_d2/:/compile_azweave/)
    assert.match(recheck.next,/review_design/)
  })
}

test('replacing a service at the same ID asks for a recheck',async t=>{
  const {call}=await session(t)
  const name='Host.azweave',text='# azweave: 0.2\nweb: Front end {service: azure.app-service}\n'
  const {revision}=await call('create_diagram',{name,text})
  const {recheck}=await call('update_diagram',{name,revision,text:text.replace('app-service','static-web-apps')})
  assert.deepEqual(recheck.services,['web'])
})

test('startup instructions lead with when to use the tools and fit client limits',async t=>{
  for(const flags of [[],['--read-only']]){
    const {client}=await session(t,...flags)
    const text=client.getInstructions()
    assert.match(text.slice(0,200),/sketch/)
    assert.match(text,/review_design's ask and give the remaining count/)
    assert.match(text,/remain(s)? proposed/)
    // Claude Code cuts longer server instructions.
    assert.ok(text.length<=2000,'length '+text.length)
  }
})

test('a saved file that no longer compiles can still be repaired',async t=>{
  const {call,dir}=await session(t)
  const name='Broken.d2'
  await call('create_diagram',{name,text:'a -> b\n'})
  writeFileSync(join(dir,name),'a: {\n')
  const {revision}=await call('read_diagram',{name})
  const saved=await call('update_diagram',{name,revision,text:'a -> c\n'})
  assert.equal(saved.connections,1)
  assert.equal((await call('inspect_diagram',{name})).expectationsMet,null)
})

for(const [tool,header] of [['compile_azweave','# azweave: 0.2\n'],['validate_d2','']]){
  test('coverage is unknown until components and connections are both supplied, '+tool,async t=>{
    const {call}=await session(t,'--read-only')
    const text=header+'web: Front end\napi: API\nweb -> api: Request\n'
    const check=args=>call(tool,{text,...args})
    const none=await check({})
    assert.equal(none.coverage,'unknown')
    assert.equal(none.expectationsMet,null)
    assert.match(none.coverageNote,/dependency map/)
    // Components alone say nothing about who calls whom.
    const nodes=await check({expectedNodes:['web','api']})
    assert.equal(nodes.coverage,'unknown')
    const matched=await check({expectedNodes:['web','api'],expectedEdges:[{src:'web',dst:'api'}]})
    assert.equal(matched.coverage,'matched')
    assert.equal(matched.expectationsMet,true)
    assert.equal(matched.coverageNote,undefined)
    const missing=await check({expectedEdges:[{src:'api',dst:'web'}]})
    assert.equal(missing.coverage,'missing')
    assert.equal(missing.expectationsMet,false)
  })
}

test('replacing a design points to the existing preview before saving',async t=>{
  const {client}=await session(t)
  const {tools}=await client.listTools()
  const {description}=tools.find(x=>x.name==='update_diagram')
  assert.match(description,/compare_designs/)
  assert.match(description,/before saving/)
  assert.match(description,/Permission to save is not customer agreement/)
  assert.match(client.getInstructions(),/show the change .*before saving/)
})

test('saving checks the supplied map, refuses a missing connection and reports coverage',async t=>{
  const {client,call}=await session(t)
  const name='Save.azweave',text='# azweave: 0.2\nweb: Front end {service: azure.app-service}\napi: API {service: azure.app-service}\nweb -> api: Request\n'
  const map={expectedNodes:['web','api'],expectedEdges:[{src:'web',dst:'api'}]}
  const wrong={expectedNodes:['web','api'],expectedEdges:[{src:'api',dst:'web'}]}
  const refused=async(tool,args)=>{
    const result=await client.callTool({name:tool,arguments:args})
    assert.equal(result.isError,true)
    assert.match(result.content[0].text,/Not saved.*api -> web/)
  }
  await refused('create_diagram',{name,text,...wrong})
  assert.deepEqual((await call('list_diagrams',{})).items,[])
  const created=await call('create_diagram',{name,text,...map})
  assert.equal(created.coverage,'matched')
  const direct=text.replace('web -> api: Request','browser: Browser\nbrowser -> api: Request')
  // The old map no longer fits the changed caller.
  const stale=await client.callTool({name:'update_diagram',arguments:{name,text:direct,revision:created.revision,...map}})
  assert.equal(stale.isError,true)
  assert.equal((await call('read_diagram',{name})).revision,created.revision)
  const unchecked=await call('update_diagram',{name,text:direct,revision:created.revision})
  assert.equal(unchecked.coverage,'unknown')
  assert.match(unchecked.recheck.next,/tell the user/i)
  const checked=await call('update_diagram',{name,text,revision:unchecked.revision,...map})
  assert.equal(checked.coverage,'matched')
  assert.doesNotMatch(checked.recheck.next,/dependency map/)
})

test('drawings without services or a map save without a coverage note',async t=>{
  const {call}=await session(t)
  const saved=await call('create_diagram',{name:'Flow.d2',text:'start -> stop\n'})
  assert.equal(saved.coverage,undefined)
})

const before=`# azweave: 0.2
customer: Customer {shape: person}
web: Web server {service: azure.app-service}
api: Orders API {service: azure.app-service; identity: system-assigned}
db: Orders database {service: azure.sql-database}
customer -> web: HTTPS
web -> api: Request
api -> db: Query {authentication: managed-identity}
`
const after=before.replace('web -> api: Request','customer -> api: Request with token')

test('a new file that revises a saved design asks for a recheck',async t=>{
  const {call}=await session(t)
  await call('create_diagram',{name:'Private.azweave',text:before})
  const {recheck}=await call('create_diagram',{name:'Direct.azweave',text:after,revises:'Private.azweave'})
  assert.deepEqual(recheck.connections,{added:['customer -> api'],removed:['web -> api']})
  assert.match(recheck.next,/check_layout and review_design/)
  const copy=await call('create_diagram',{name:'Copy.azweave',text:after.replace('with token','signed in'),revises:'Direct.azweave'})
  assert.equal(copy.recheck,undefined)
})

test('an unknown earlier design is refused before anything is saved',async t=>{
  const {client,call}=await session(t)
  const result=await client.callTool({name:'create_diagram',arguments:{name:'New.azweave',text:after,revises:'Missing.azweave'}})
  assert.equal(result.isError,true)
  assert.match(result.content[0].text,/not found/)
  assert.deepEqual((await call('list_diagrams',{})).items,[])
})

test('a new file without an earlier design says how to compare with one, only when another is saved',async t=>{
  const {call}=await session(t)
  const first=await call('create_diagram',{name:'Private.azweave',text:before})
  assert.equal(first.revisionNote,undefined)
  const second=await call('create_diagram',{name:'Direct.azweave',text:after})
  assert.equal(second.recheck,undefined)
  assert.match(second.revisionNote,/compare_designs/)
  assert.match(second.revisionNote,/review_design/)
})

test('the first question after a change is about the new caller, not the unchanged database',async t=>{
  const {call}=await session(t)
  const {revision}=await call('create_diagram',{name:'Web.azweave',text:before})
  assert.equal((await call('review_design',{name:'Web.azweave'})).priorities.ask.rule,'restore')
  const {recheck}=await call('update_diagram',{name:'Web.azweave',text:after,revision})
  assert.deepEqual(recheck.ask.ids,['customer','api'])
  assert.match(recheck.ask.question,/Customer.*Orders API.*\?$/)
  assert.match(recheck.next,/ask/)
})

test('a question recorded on the new connection is asked in its own words, and an answered one is not asked again',async t=>{
  const {call}=await session(t)
  const record=status=>after+`questions: {waf: "Do you want a firewall in front of the API?" {on: "customer -> api"${status}}}\n`
  const {revision}=await call('create_diagram',{name:'Web.azweave',text:before})
  const {recheck,...saved}=await call('update_diagram',{name:'Web.azweave',text:record(''),revision})
  assert.equal(recheck.ask.question,'Do you want a firewall in front of the API?')
  const back=await call('update_diagram',{name:'Web.azweave',text:before,revision:saved.revision})
  const again=await call('update_diagram',{name:'Web.azweave',text:record('; status: answered; answer: Yes'),revision:back.revision})
  assert.notDeepEqual(again.recheck.ask?.ids,['customer','api'])
})

test('a service added by the change is asked about when no existing component gains a caller',async t=>{
  const {call}=await session(t)
  const text='# azweave: 0.2\nweb: Front end {service: azure.app-service}\n'
  const {revision}=await call('create_diagram',{name:'Web.azweave',text})
  const {recheck}=await call('update_diagram',{name:'Web.azweave',revision,text:text+'db: Data {service: azure.sql-database}\nweb -> db: Query\n'})
  assert.equal(recheck.ask.rule,'restore')
  const removed=await call('update_diagram',{name:'Web.azweave',text,revision:(await call('read_diagram',{name:'Web.azweave'})).revision})
  assert.equal(removed.recheck.ask,undefined)
})

test('renamed and moved components do not hide which one gained a caller',async t=>{
  const {call}=await session(t)
  const earlier=before.replaceAll('api','vnet.api').replace('customer: Customer','vnet: Private network {boundary: virtual-network}\ncustomer: Customer')
    .replace('web -> vnet.api','signin: Sign-in {service: azure.entra-external-id}\nweb -> signin: Token\nweb -> vnet.api')
  const later=before.replaceAll('customer','browser').replace('web -> api: Request','signin: Sign-in {service: azure.entra-external-id}\nbrowser -> signin: Token\nbrowser -> api: Request with token')
  await call('create_diagram',{name:'Private.azweave',text:earlier})
  const {recheck}=await call('create_diagram',{name:'Direct.azweave',text:later,revises:'Private.azweave'})
  assert.deepEqual(recheck.ask.ids,['browser','api'])
})

test('a second person who gains access is asked about, not taken for a rename',async t=>{
  const {call}=await session(t)
  const {revision}=await call('create_diagram',{name:'Web.azweave',text:before})
  const {recheck}=await call('update_diagram',{name:'Web.azweave',revision,text:before+'partner: Partner {shape: person}\npartner -> web: HTTPS\n'})
  assert.deepEqual(recheck.ask.ids,['partner','web'])
})

const fronted=`# azweave: 0.2
customer: Customer {shape: person}
edge: Front Door {service: azure.front-door}
web: Web server {service: azure.app-service}
api: Orders API {service: azure.app-service; identity: system-assigned}
db: Orders database {service: azure.sql-database}
customer -> edge: HTTPS
edge -> web: Pages
web -> api: Request
api -> db: Query {authentication: managed-identity}
`
const exposed=fronted.replace('web -> api: Request','edge -> api: API calls')

test('a new route through a gateway is traced to its real caller, and agreeing the change does not settle who approves it',async t=>{
  const {call}=await session(t)
  const {revision}=await call('create_diagram',{name:'Web.azweave',text:fronted})
  const agreed=exposed+'decisions: {direct: "The browser calls the API directly" {status: agreed; on: "edge -> api"}}\n'
  const {recheck}=await call('update_diagram',{name:'Web.azweave',text:agreed,revision})
  assert.deepEqual([recheck.ask.ids,recheck.ask.via],[['customer','api'],['edge']])
  assert.match(recheck.ask.question,/^Customer now reaches Orders API through Front Door\. Who confirms/)
})

test('a question on one hop of the new route is asked in its own words until it is answered',async t=>{
  const {call}=await session(t)
  const record=status=>exposed+`questions: {exposure: "Does security accept an API that the internet can reach?" {on: "edge -> api"${status}}}\n`
  const {revision}=await call('create_diagram',{name:'Web.azweave',text:fronted})
  const {recheck,...saved}=await call('update_diagram',{name:'Web.azweave',text:record(''),revision})
  assert.equal(recheck.ask.question,'Does security accept an API that the internet can reach?')
  const back=await call('update_diagram',{name:'Web.azweave',text:fronted,revision:saved.revision})
  const again=await call('update_diagram',{name:'Web.azweave',text:record('; status: answered; answer: Yes'),revision:back.revision})
  assert.doesNotMatch(again.recheck.ask?.question??'',/now (reaches|connects)/)
})

test('a private endpoint placed in front of a component adds no caller to ask about',async t=>{
  const {call}=await session(t)
  const {revision}=await call('create_diagram',{name:'Web.azweave',text:before})
  const text=before.replace('web -> api: Request','pe: API entry {service: azure.private-endpoint}\nweb -> pe: Request\npe -> api: Private Link')
  const {recheck}=await call('update_diagram',{name:'Web.azweave',text,revision})
  assert.deepEqual(recheck.components.added,['pe'])
  assert.doesNotMatch(recheck.ask?.question??'',/now (reaches|connects)/)
})
