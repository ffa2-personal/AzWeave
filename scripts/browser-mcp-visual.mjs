import assert from 'node:assert/strict'
import {join} from 'node:path'
import {rmSync} from 'node:fs'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {blankAzWeave} from '../src/core/azweave.mjs'
import {loginSequence} from '../src/core/sequence.mjs'

export async function checkVisualMcp(browser,base,dir){
  const client=new Client({name:'studio-parity',version:'1'})
  const files=[],errors=[]
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(10000)
  const loc=s=>page.locator(s),dialog=loc('#studioDialog'),panel=loc('#sequencePanel')
  const press=el=>el.press('Enter')
  const button=(root,name)=>root.getByRole('button',{name,exact:true})
  const field=name=>dialog.getByLabel(name,{exact:true})
  const ready=async()=>{
    await dialog.waitFor({state:'hidden'})
    await loc('#presentNow:enabled').waitFor({state:'attached'})
    await loc('#status:not(.busy)').waitFor({state:'attached'})
  }
  const tool=async name=>{
    if(await loc('#designTools').isHidden())await press(loc('[data-action=tools]'))
    await press(name.startsWith('#')?loc(name):button(loc('#designTools'),name))
    await dialog.waitFor()
  }
  const save=async name=>{
    await press(button(dialog,name))
    await ready()
  }
  const call=async(name,args)=>{
    const r=await client.callTool({name,arguments:args})
    assert.ok(!r.isError,r.content[0].text)
    return r.structuredContent
  }
  async function open(name,text,edits){
    let {revision}=await call('create_diagram',{name,text})
    files.push(join(dir,name))
    for(const edit of edits)revision=(await call('apply_visual_edit',{name,revision,edit})).revision
    await page.goto(base)
    await press(loc('.previewBrand'))
    await press(button(page,'Open '+name))
    await loc('#fileSwitch[data-filename="'+name+'"]').waitFor({state:'attached'})
    await ready()
    return ()=>call('inspect_visual',{name})
  }
  try{
    await client.connect(new StdioClientTransport({command:process.execPath,
      args:[join(import.meta.dirname,'..','mcp.mjs')],env:{...process.env,AZWEAVE_DIR:dir}}))
    for(const ext of ['azweave','d2']){
      const prefix=ext==='azweave'?blankAzWeave:''
      const inspect=await open('Parity.'+ext,prefix+'team: {a: Intake; b: Review}\nteam.a -> team.b\n',[
        {kind:'table',id:'users',action:{op:'create',members:[{name:'id',type:'int'}]}},
        {kind:'class',id:'User',action:{op:'create',members:[{name:'run()',type:'void',visibility:'+'}]}},
        {kind:'style',name:'accent',properties:{fill:'#ddeeff'},targets:['team.a']},
        {kind:'grid',group:'team',action:{op:'set',axis:'grid-columns',count:2,gap:20}},
        {kind:'view',action:{op:'create',preset:'selection',name:'Operations',include:['team.a']}},
        {kind:'board',action:{op:'create',type:'scenarios',name:'Proposed',label:'Draft'}}
      ])
      for(const [kind,id] of [['table','users'],['class','User']]){
        await tool('#'+kind+'Designer')
        await field('Edit').selectOption(id)
        await field('Display name').fill('Updated '+id)
        await save('Save '+kind)
      }
      for(const name of ['Shared styles','Grid layout']){
        await tool(name)
        if(name==='Shared styles'){
          await field('Style').selectOption('accent')
          await field('Fill').fill('#abcdef')
        }else await field('Gap (px)').fill('32')
        await press(button(dialog,'Preview'))
        await dialog.locator('.layoutImage svg').first().waitFor()
        await save('Apply')
      }
      const original=await inspect()
      await tool('#editBoards')
      await field('Board').selectOption(original.boards[0].key)
      await field('Component label').fill('Approved')
      await press(button(dialog,'Preview changes'))
      await dialog.locator('.viewActions .primary:enabled').waitFor()
      await save('Save board')
      await press(loc('#modebar .front .outline'))
      await loc('#perspective').selectOption(original.views[0].id)
      await loc('#saveViewSvg:enabled').waitFor({state:'attached'})
      await press(loc('#manageViews'))
      await field('View name').fill('Updated operations')
      await save('Update view')
      const after=await inspect()
      assert.equal(after.tables[0].label,'Updated users')
      assert.equal(after.classes[0].label,'Updated User')
      assert.equal(after.styles[0].properties.fill,'#abcdef')
      assert.equal(Number(after.groups.find(g=>g.id==='team').gap),32)
      assert.equal(after.views[0].name,'Updated operations')
      assert.equal(after.boards[0].nodes.length,original.boards[0].nodes.length+1)
      const timeline=await open('Timeline parity.'+ext,prefix+loginSequence,[
        {kind:'sequence',action:{op:'span',actor:'App',index:0,end:1}}
      ])
      await press(panel.locator('.seqItem').filter({hasText:'Verify credentials'}))
      await press(button(panel,'Add note'))
      await panel.getByLabel('Note text',{exact:true}).fill('Review credentials')
      await press(button(panel,'Save note'))
      await panel.getByText('Review credentials',{exact:false}).first().waitFor()
      await page.waitForFunction(()=>document.querySelector('#status span')?.textContent==='Saved locally')
      const {sequence}=await timeline()
      assert.equal(sequence.messages[1].annotations[0].text,'Review credentials')
      assert.equal(sequence.spans.length,1)

      // A component removed by either interface takes the same connections.
      const removal='# @layout elk\napi: Client\ndb: Orders\ncache: Cache\napi -> db: Read\napi -> cache\ncache -> db\n'
      const remaining=await open('Removal parity.'+ext,prefix+removal,[{kind:'component',action:{op:'remove',ids:['cache']}}])
      const byMcp=await remaining()
      const twin=await open('Removal twin.'+ext,prefix+removal,[])
      await loc('#drawing g.node[data-id="cache"]').click()
      await page.keyboard.press('Delete')
      await loc('#drawing g.node[data-id="cache"]').waitFor({state:'detached'})
      await page.waitForFunction(()=>document.querySelector('#status span')?.textContent==='Saved locally')
      const byStudio=await twin()
      assert.deepEqual(byStudio.shapes.map(n=>n.id).sort(),['api','db'])
      // Studio pins the remaining components, so only their geometry differs.
      const same=({pos,...shape})=>shape
      assert.deepEqual(byStudio.shapes.map(same),byMcp.shapes.map(same))
      assert.deepEqual(byStudio.edges,byMcp.edges)

      // Both interfaces must preserve the same MCP-created blocks and arrows.
      const name='Content parity.'+ext
      const blockSource=prefix+'# @layout elk\n# keep me\napi: Client\ndb: Orders\napi -> db: Read\napi -> db: Write\n'
      const inspectContent=await open(name,blockSource,[
        {kind:'content',action:{op:'create',format:'markdown',id:'brief',content:'## Initial scope'}},
        {kind:'content',action:{op:'create',format:'code',id:'query',content:'SELECT 1',language:'sql'}},
        {kind:'explanation',action:{op:'add',from:'brief',to:'api'}}
      ])
      const before=await inspectContent()
      assert.equal(before.edges.length,2)
      assert.equal(before.explanations.length,1)
      const line=loc('#drawing path.explanatory')
      await line.waitFor()
      const brief=loc('#drawing [data-id="brief"] .md-native')
      await brief.click()
      await loc('#inspectorBody button[aria-label="Edit label"]').click()
      await field('Label content').fill('## Reviewed by Studio')
      await press(button(dialog,'Save label'))
      await brief.filter({hasText:'Reviewed by Studio'}).waitFor()
      await ready()
      const edited=await inspectContent()
      assert.notEqual(edited.revision,before.revision)
      assert.equal(edited.blocks.find(b=>b.id==='brief').content,'## Reviewed by Studio')
      assert.equal(edited.blocks.find(b=>b.id==='query').content,'SELECT 1')
      assert.deepEqual(edited.explanations,before.explanations)
      assert.deepEqual(edited.edges,before.edges)
      await page.reload()
      await line.waitFor()
      await brief.filter({hasText:'Reviewed by Studio'}).waitFor()
      const doc=await call('read_diagram',{name})
      assert.ok(doc.text.includes('# keep me'))
      assert.equal(doc.revision,edited.revision)
      const request=async(action,data)=>{
        const response=await page.request.post(new URL('/api/'+action,base).href,{data})
        assert.equal(response.status(),200,await response.text())
        return response.json()
      }
      const edit={kind:'explanation',action:{op:'remove',from:'brief',to:'api'}}
      const planned=await request('studioPreview',{text:doc.text,format:ext,edit})
      const viaMcp=await call('preview_visual_edit',{name,edit})
      assert.equal(planned.text,viaMcp.text)
      assert.deepEqual(planned.edgeIds,viaMcp.edgeIds)
      assert.equal((await inspectContent()).revision,doc.revision)
      if(ext==='d2'){
        const from={name,revision:doc.revision},to='Workshop parity.azweave'
        const plan=await request('workshopCopy',from)
        assert.deepEqual(plan.blockers,[])
        assert.equal(plan.text,(await call('migrate_azweave',{name})).text)
        const made=await request('workshopCopy',{...from,to})
        files.push(join(dir,to))
        const copy=await call('inspect_visual',{name:to})
        assert.equal(copy.revision,made.revision)
        assert.deepEqual(copy.explanations,edited.explanations)
        assert.deepEqual(copy.edges,edited.edges)
        assert.equal((await call('read_diagram',{name})).text,doc.text)
        await page.reload()
        await press(loc('.previewBrand'))
        await press(button(page,'Open '+to))
        await loc('#fileSwitch[data-filename="'+to+'"]').waitFor({state:'attached'})
        await line.waitFor()
        await loc('#startWorkshop:enabled').waitFor({state:'attached'})
        await ready()
      }
    }
    console.log('PASS: Studio and MCP preserve standalone Markdown, code, explanations and parallel arrows, including a Workshop copy.')
    assert.deepEqual(errors,[])
    console.log('Studio and MCP round trips passed for all seven visual editors in both formats.')
  }finally{
    await page.close()
    await client.close()
    for(const file of files)rmSync(file,{force:true})
  }
}
