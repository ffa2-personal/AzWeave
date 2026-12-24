import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'

export default async function run({browser,dir,env,origin}){
  // Exercise native D2 imports, guarded copying and assistant results in a fresh library.
  const file=name=>join(dir,name),read=name=>readFileSync(file(name),'utf8')
  const client=new Client({name:'workshop-guard',version:'1'})
  const errors=[],requests=[]
  const log=step=>{console.log('PASS',step)}
  try{
    await client.connect(new StdioClientTransport({command:process.execPath,args:['mcp.mjs'],env}))
    const call=async(name,args={})=>{
      const result=await client.callTool({name,arguments:args})
      assert.ok(!result.isError,result.content[0].text.slice(0,200))
      return result.structuredContent
    }
    const original='# @explain {"version":1,"links":[["context","a"]]}\ncontext: |md\n  **Customer intake**\n|\na: Intake\nb: Reporting\na -> b: One\na -> b: Two\nb -> a: Response\n'
    const taken='Taken.azweave',existing='# azweave: 0.7\nlegacy: Original\n'
    await call('create_diagram',{name:taken,text:existing})
    const page=await browser.newPage({viewport:{width:1440,height:900}})
    page.setDefaultTimeout(20000)
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',r=>{
      const u=new URL(r.request().url())
      if(u.protocol.startsWith('http')&&u.origin!==origin){requests.push(u.hostname);return r.abort()}
      return r.continue()
    })
    const $=s=>page.locator(s).first(),click=s=>$(s).click()
    const focus=async name=>{
      await $('#fileSwitch[data-filename="'+name+'"]').waitFor({state:'attached'})
      await page.waitForFunction(()=>document.querySelector('#status span')?.textContent==='Saved locally'&&document.querySelector('#presentNow:enabled'))
    }
    const importD2=async(name,source)=>{
      await $('#file').setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from(source)})
      await click('dialog[open] form button.primary:text-is("Import")')
      await focus(name)
      assert.equal(read(name),source)
      assert.equal(await $('.meet').getAttribute('aria-label'),'Enable Workshop')
      await click('.meet')
    }
    await page.goto(origin+'/#studio')
    await focus(taken)
    const incompatible='questions: {legacy: Child}\n'
    await importD2('Reserved.d2',incompatible)
    await $('.workshopCopy .error:has-text("reserved")').waitFor()
    assert.equal(await page.locator('.copyName').count(),0)
    assert.equal(await $('.workshopCopy .primary').innerText(),'Review in Code')
    await click('.workshopCopy .primary')
    assert.equal(await $('body').getAttribute('data-mode'),'code')
    assert.equal(read('Reserved.d2'),incompatible)
    assert.ok(!existsSync(file('Reserved workshop.azweave')))
    log('Reserved D2 shapes block creation and open the original in Code')
    const name='Imported.d2',to='Regional pilot.azweave'
    await importD2(name,original)
    const input=$('.copyName input')
    await input.fill('Taken')
    await click('.workshopCopy .primary')
    await $('.workshopCopy .error:has-text("already in use")').waitFor()
    assert.equal(read(taken),existing)
    assert.equal(read(name),original)
    log('Existing destination cannot be overwritten')
    const initial=await call('read_diagram',{name})
    const newer=original+'# Added by an assistant\n'
    await call('update_diagram',{name,revision:initial.revision,text:newer})
    await input.fill('Regional pilot')
    await click('.workshopCopy .primary')
    await $('.workshopCopy .error:has-text("changed")').waitFor()
    assert.ok(!existsSync(file(to)))
    assert.equal(read(name),newer)
    await click('.copyActions .outline')
    log('Concurrent MCP change blocks an outdated Studio copy')
    const docs=await call('list_documentation',{name})
    const note={id:'pricing',target:{node:'a'},kind:'markdown',title:'Internal',content:'PrivateCostMarker'}
    await call('set_documentation',{name,revision:docs.revision,documentationRevision:docs.documentationRevision,item:note})
    const graph=await call('inspect_visual',{name})
    assert.equal(graph.explanations.length,1)
    assert.equal(graph.explanations[0].broken,false)
    const plan=await call('migrate_azweave',{name})
    assert.ok(!JSON.stringify(plan).includes(note.content))
    assert.deepEqual(plan.blockers,[])
    assert.deepEqual(plan.topology.before,plan.topology.after)
    assert.equal(plan.topology.after.edges.length,3)
    const made=await call('create_diagram',{name:to,text:plan.text,workshopFrom:{name,revision:plan.revision}})
    assert.equal(read(to),plan.prefix+newer)
    const copy=await call('inspect_visual',{name:to})
    assert.deepEqual(copy.explanations,graph.explanations)
    assert.deepEqual(copy.blocks.map(b=>b.content),graph.blocks.map(b=>b.content))
    assert.equal((await call('get_documentation',{name,id:note.id})).items[0].content,note.content)
    assert.deepEqual((await call('list_documentation',{name:to})).items,[])
    log('Original keeps attached private documentation. Copy retains visible Markdown and the separate explanatory link.')
    const question='Who owns the incoming request?'
    await call('record_question',{name:to,revision:made.revision,text:question,on:'a'})
    const saved=read(to)
    const orders='Assistant proposal.azweave',keep='Which pilot region?',skip='Internal comments only'
    const proposal=await call('propose_design',{spec:JSON.parse(readFileSync('examples/Orders API private.spec.json')),clarifications:[keep,skip],retainClarifications:[keep]})
    await call('create_diagram',{name:orders,text:proposal.text})
    const open=async design=>{
      await click('#fileSwitch')
      await click('#studioDialog .results button:has-text("'+design.split('.')[0]+'")')
      await focus(design)
    }
    await page.reload()
    await focus(name)
    await open(to)
    await $('#drawing .explanatory').waitFor({state:'attached'})
    await click('.meet')
    await $('#workshop').getByRole('button',{name:'Recap',exact:true}).click()
    await $('#workshop pre').waitFor()
    assert.ok((await $('#workshop pre').innerText()).includes(question))
    await $('#workshop').getByRole('button',{name:'Back to Design',exact:true}).click()
    assert.equal(read(to),saved)
    assert.equal(read(name),newer)
    log('Assistant-created Workshop copy with parallel arrows and a targeted question opens in Studio')
    await open(orders)
    await click('#go-review')
    await $('.reviewRow:has-text("Which pilot region")').waitFor()
    assert.ok(!(await $('body').innerText()).includes(skip))
    assert.ok(!read(orders).includes(skip))
    assert.deepEqual(errors,[])
    assert.deepEqual(requests,[])
    log('Assistant-selected proposal clarification appears in Studio Review with no unchecked text')
  }finally{await client.close()}
}
