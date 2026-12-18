import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'

test('local assistant can edit a diagram without overwriting concurrent changes',async t=>{
  const dir=fs.mkdtempSync(join(tmpdir(),'azweave-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  async function connect(...flags){
    const client=new Client({name:'editor-test',version:'1'})
    await client.connect(new StdioClientTransport({
      command:process.execPath,args:[join(import.meta.dirname,'..','mcp.mjs'),...flags],
      env:{...process.env,AZWEAVE_DIR:dir}
    }))
    t.after(()=>client.close())
    return client
  }
  const client=await connect()
  const call=(name,args)=>client.callTool({name,arguments:args})
  const data=async result=>JSON.parse((await result).content[0].text)
  const name='Demo.d2',text='direction: right\nA -> B'
  const docs=await client.listResources()
  assert.ok(docs.resources.some(r=>r.uri==='azweave://docs/agent-guide'))
  const guide=(await client.readResource({uri:'azweave://docs/agent-guide'})).contents[0].text
  const example=guide.match(/```d2\n([\s\S]*?)```/)[1]
  const validated=await data(call('validate_d2',{text:example}))
  assert.equal(validated.shapes.length,5)
  assert.equal(validated.edges.length,3)
  assert.deepEqual(validated.warnings,[])
  assert.ok((await client.listPrompts()).prompts.some(p=>p.name==='learn_d2'))
  assert.match((await client.getPrompt({name:'learn_d2',arguments:{topic:'containers'}})).messages[0].content.text,/region\.network\.gateway/)
  assert.equal((await data(call('d2_reference',{query:'foreign keys SQL'}))).results[0].topic,'schema')
  assert.match((await data(call('d2_reference',{topic:'styles'}))).markdown,/style\.stroke/)
  const problem=await call('validate_d2',{text:'a.shape: database'})
  assert.equal(problem.isError,true)
  assert.equal(problem.structuredContent.topic,'shapes')
  assert.equal(problem.structuredContent.line,1)
  const draft=await data(call('format_d2',{text:'cloud: {a;b}\na -> b'}))
  const accidental=await data(call('validate_d2',{text:draft.text,expectedNodes:['cloud.a','cloud.b'],expectedEdges:[{src:'cloud.a',dst:'cloud.b'}]}))
  assert.equal(accidental.expectationsMet,false)
  assert.equal(accidental.warnings[0].code,'missing_expected_edge')
  assert.match((await client.getPrompt({name:'review_architecture',arguments:{name}})).messages[0].content.text,/Demo\.d2/)
  assert.equal((await call('create_diagram',{name:'Demo.mmd',text})).isError,true)
  assert.equal((await call('create_diagram',{name,text:'flowchart LR\n A --> B'})).isError,true)
  const {revision}=await data(call('create_diagram',{name,text}))
  assert.deepEqual(await data(call('list_diagrams',{})),[name])
  assert.equal((await call('create_diagram',{name:'../outside.d2',text})).isError,true)
  assert.equal((await call('create_diagram',{name,text})).isError,true)
  const ref={title:'Docs',node:'A',url:'https://learn.microsoft.com/en-us/fabric/'}
  assert.equal((await call('add_reference',{name,revision,...ref,url:'javascript:alert(1)'})).isError,true)
  await data(call('add_reference',{name,revision,...ref}))
  assert.equal((await call('update_diagram',{name,revision,text})).isError,true)
  const doc=await data(call('read_diagram',{name}))
  assert.deepEqual(doc.references,[ref])
  assert.equal((await call('update_diagram',{name,revision:doc.revision,text:'A: {'})).isError,true)
  const updated=await data(call('update_diagram',{name,revision:doc.revision,text:doc.text+' B -> C'}))
  assert.match(fs.readFileSync(join(dir,name),'utf8'),/B -> C$/)
  assert.equal((await call('set_story',{name,revision:updated.revision,scenes:[{title:'Wrong',ids:['bad']}]})).isError,true)
  await data(call('set_story',{name,revision:updated.revision,scenes:[{title:'Intro',mode:'only',ids:['A'],notes:'Private'}]}))
  const inspected=await data(call('inspect_diagram',{name}))
  assert.equal(inspected.scenes[0].title,'Intro')
  assert.ok(!JSON.stringify(inspected).includes('Private'))
  assert.ok((await data(call('search_icons',{query:'Lakehouse'}))).some(i=>i.icon==='fabric:lakehouse'))
  assert.ok((await call('search_icons',{query:'AKS'})).structuredContent.items.some(i=>i.icon==='azure:kubernetes-services'))
  const viewer=await connect('--read-only')
  for(const session of [client,viewer]){
    assert.match(session.getInstructions(),/service_catalog and architecture_guidance/)
    const args={brief:'Private API with Azure SQL'}
    const plan=(await session.getPrompt({name:'research_dependencies',arguments:args})).messages[0].content.text
    assert.match(plan,/Private API with Azure SQL/)
    assert.match(plan,/Do not draft D2 or write files/)
    const design=(await session.getPrompt({name:'design_architecture',arguments:args})).messages[0].content.text
    assert.match(design,/architecture_guidance[\s\S]+unverified assumptions[\s\S]+validate_d2[\s\S]+review_design/)
    if(session===viewer)assert.doesNotMatch(design,/Save a new/)
  }
  const guidance=await viewer.callTool({name:'architecture_guidance',arguments:{query:'private dns'}})
  assert.ok(guidance.structuredContent.items.some(r=>r.sources.some(s=>s.url.includes('/private-endpoint-dns'))))
  const profiles=await viewer.callTool({name:'service_catalog',arguments:{query:'azure:app-services'}})
  assert.match(profiles.structuredContent.items[0].learn,/app-service\/overview/)
  const reviewed=await viewer.callTool({name:'review_design',arguments:{name}})
  assert.equal(reviewed.structuredContent.revision,inspected.revision)
  assert.ok(reviewed.structuredContent.findings.some(f=>f.ids.includes('A')))
  assert.ok(reviewed.structuredContent.findings.every(f=>f.sources.length&&f.appliesWhen&&f.rationale))
  assert.ok(!JSON.stringify(reviewed).includes('Private'))
  assert.equal((await call('review_design',{name,text})).isError,true)
  assert.ok((await viewer.listTools()).tools.every(t=>t.annotations.readOnlyHint))
  assert.ok((await viewer.callTool({name:'get_agent_guide',arguments:{}})).structuredContent.readOnly)
  const legacy='Order.mmd',original='flowchart LR\n A -->|Orders| B'
  fs.writeFileSync(join(dir,legacy),original)
  const converted=await viewer.callTool({name:'convert_mermaid',arguments:{name:legacy}})
  assert.match(converted.structuredContent.text,/A -> B: "Orders"/)
  const exported=await viewer.callTool({name:'export_mermaid',arguments:{name}})
  assert.match(exported.structuredContent.text,/flowchart LR/)
  assert.ok(!exported.structuredContent.text.includes('Private'))
  assert.deepEqual(fs.readdirSync(dir).sort(),[name,legacy])
  assert.equal(fs.readFileSync(join(dir,legacy),'utf8'),original)
  assert.equal((await call('convert_mermaid',{name:legacy,text:original})).isError,true)
  assert.equal((await call('validate_d2',{text:'A: {'})).isError,true)
})
