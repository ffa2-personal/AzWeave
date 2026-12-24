import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'

export async function checkDocumentation(browser,base,dir){
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(r.url().startsWith('http')&&new URL(r.url()).origin!==new URL(base).origin)errors.push(r.url())})
  page.setDefaultTimeout(9000)
  const loc=s=>page.locator(s)
  const dialog=loc('#studioDialog')
  const action=name=>dialog.getByRole('button',{name,exact:true}).click()
  const field=name=>dialog.getByLabel(name,{exact:true})
  const open=()=>loc('#inspectorBody').getByRole('button',{name:/^Documentation/}).click()
  const find=title=>dialog.locator('button.studioLink').filter({hasText:title})
  const close=()=>page.keyboard.press('Escape')
  const note='## Private guide\n\n- **ClientMarker239**\n<img src="https://invalid.example/never"> ![a](https://invalid.example/not-fetched)'
  async function create(id,title,body,code=false){
    await action(code?'Add snippet':'Add note')
    await field('Document ID').fill(id)
    await field('Title').fill(title)
    await field(code?'Code':'Markdown').fill(body)
    await dialog.locator('summary').click()
    if(!code){
      await dialog.locator('.documentationPreview strong').filter({hasText:'ClientMarker239'}).waitFor()
      assert.equal(await dialog.locator('.documentationPreview :is(img,a)').count(),0)
    }
    await action('Save documentation')
    await find(title).waitFor()
  }
  const client=new Client({name:'documentation-test',version:'1'})
  try{
    await client.connect(new StdioClientTransport({
      command:process.execPath,args:[join(import.meta.dirname,'..','mcp.mjs')],env:{...process.env,AZWEAVE_DIR:dir}
    }))
    const call=async(name,args)=>{
      const result=await client.callTool({name,arguments:args})
      assert.ok(!result.isError,result.content[0].text)
      return result.structuredContent
    }
    await page.goto(base)
    for(const ext of ['d2','azweave']){
      const az=ext==='azweave'
      const name='Attached notes.'+ext
      const text=(az?'# azweave: 0.3\n':'')+'# @layout elk\napi: API\ndb: Store\napi -> db: Persist'+(az?' {operation: persist}':'')
      await loc('#file').setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from(text)})
      await loc('dialog[open] form button.primary:text-is("Import")').click()
      await page.waitForFunction(name=>document.querySelector('#fileSwitch').dataset.filename===name,name)
      await loc('#drawing g.node[data-id=api]').click()
      await open()
      await create('guide','Private guide',note)
      await create('example','Query sample','SELECT QueryMarker429',true)
      const before=await call('list_documentation',{name})
      assert.equal(before.items.length,2)
      assert.deepEqual(before.items[0].target,{node:'api'})
      assert.equal((await call('get_documentation',{name,id:'guide'})).items[0].content,note)
      await find('Private guide').click()
      await action('Edit')
      await field('Title').fill('Stale title')
      const {revision,documentationRevision}=before
      await call('set_documentation',{name,revision,documentationRevision,item:{
        id:'guide',kind:'markdown',target:{node:'api'},title:'Changed via MCP',content:note
      }})
      await action('Save documentation')
      await dialog.getByRole('alert').filter({hasText:/changed/i}).waitFor()
      await close()
      await open()
      await find('Changed via MCP').click()
      await action('Edit')
      await field('Title').fill('Revised guide')
      await action('Save documentation')
      await find('Revised guide').waitFor()
      await field('Include Query sample').check()
      await action('Preview selected')
      const preview=await dialog.locator('pre').innerText()
      assert.doesNotMatch(preview,/ClientMarker239/)
      const done=page.waitForEvent('download')
      await action('Download selected JSON')
      assert.equal(readFileSync(await (await done).path(),'utf8'),preview)
      assert.deepEqual(JSON.parse(preview).items.map(i=>i.id),['example'])
      await close()
      await loc('#quick').click()
      await dialog.locator('input').fill('Persist')
      await find('Persist').first().click()
      await open()
      await create('connection','Connection notes','SELECT EdgeMarker453',true)
      assert.deepEqual((await call('get_documentation',{name,id:'connection'})).items[0].target,
        az?{operation:'persist'}:{src:'api',dst:'db'})
      await find('Connection notes').click()
      await action('Delete')
      await action('Confirm deletion')
      await find('Revised guide').waitFor()
      assert.equal(await find('Connection notes').count(),0)
      await close()
      assert.equal(readFileSync(join(dir,name),'utf8'),text)
      await loc('#export').click()
      const summary=page.waitForEvent('download')
      await dialog.locator('[data-format=md]').click()
      await dialog.locator('.primary').click()
      assert.doesNotMatch(readFileSync(await (await summary).path(),'utf8'),/ClientMarker239|QueryMarker429|Revised guide/)
    }
    assert.deepEqual(errors,[])
    console.log('PASS: Studio documentation, MCP conflicts, private preview and selected download for both formats.')
  }finally{await client.close();await page.close()}
}
