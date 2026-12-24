import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {unzipSync,strFromU8} from 'fflate'
import {sha256} from '../../src/core/digest.mjs'
import {compileAzWeave} from '../../src/core/azweave.mjs'
import {verifyContract} from '../../src/core/contract-verification.mjs'
import {readStory} from '../../src/core/story-source.mjs'

export default async function run({browser,dir,env,origin,base},only=false){
  // Real Studio and MCP, fictional data in a fresh local library only.
  const file='Regional sales pilot.azweave',seed=readFileSync('examples/Fabric sales intelligence.azweave','utf8').replace('# Sample architecture','# InternalCommentSE718\n# Sample architecture')
  const clients=[],errors=[],warnings=[],requests=[]
  let page,stage
  const reader=async readOnly=>{
    const c=new Client({name:'se-workflow',version:'1'})
    clients.push(c)
    await c.connect(new StdioClientTransport({command:process.execPath,args:['mcp.mjs',...readOnly?['--read-only']:[]],env}))
    const call=async(name,args={})=>{
      const r=await c.callTool({name,arguments:args})
      if(r.isError)throw Error(r.content[0].text.slice(0,400))
      return r.structuredContent??r.content
    }
    await call('get_agent_guide')
    return {call,c}
  }
  const log=(key,data)=>{console.log('PASS',key,JSON.stringify(data||''))}
  const fail=(key,data)=>{warnings.push({key,data});console.log('GAP',key,data)}
  const $=s=>page.locator(s).first(),click=s=>$(s).click()
  const btn=(name,root='#ideas')=>page.locator(root).getByRole('button',{name,exact:true}).first()
  const hit=(...args)=>btn(...args).click()
  const meet=name=>hit(name,'#workshop'),story=name=>hit(name,'#story'),modal=name=>hit(name,'#studioDialog')
  const field=(name,root='#workshop')=>page.locator(root).getByLabel(name,{exact:true})
  const read=()=>readFileSync(join(dir,file),'utf8')
  const wait=async fn=>{for(let i=0;i<100;i++){if(fn())return;await page.waitForTimeout(125)}throw Error('Timed out '+fn)}
  const saved=async()=>{await $('#presentNow:enabled').waitFor({state:'attached'});await $('#status:not(.busy)').waitFor({state:'attached'})}
  const after=async text=>{await wait(()=>read().includes(text));await saved()}
  const download=async (name,root)=>{
    const [d]=await Promise.all([page.waitForEvent('download',{timeout:30000}),hit(name,root)])
    return readFileSync(await d.path())
  }
  const pack=async (audience,withSource=false)=>{
    await click('[data-deliver=package]')
    await hit(audience)
    if(withSource)await $('.deliveryCard input[aria-label="Editable source"]').check()
    await hit('Preview package')
    await $('.packagePreview :is(.fileOption,.error)').waitFor()
    assert.equal(await $('.packagePreview .error').count(),0,await $('.packagePreview').innerText())
    assert.ok(await btn('Download ZIP').isDisabled())
    await click('.packagePreview input')
    const items=unzipSync(await download('Download ZIP'))
    const files=Object.fromEntries(Object.entries(items).map(([n,v])=>[n,strFromU8(v)]))
    const manifest=JSON.parse(files['manifest.json'])
    assert.equal(manifest.audience,audience)
    assert.equal(manifest.state,'draft')
    for(const item of manifest.files)assert.equal(sha256(files[item.path]),item.sha256)
    assert.deepEqual(Object.keys(files).sort(),[...manifest.files.map(f=>f.path),'manifest.json'].sort())
    return files
  }
  async function recap(tag,expected){
    await meet('Recap')
    await $('#workshop pre,#workshop .sessionNotice:text-matches("Unable|error","i")').waitFor()
    if(await $('#workshop pre').isVisible()){
      const text=await $('#workshop pre').innerText()
      for(const s of expected)assert.ok(text.includes(s),s)
      const md=(await download('Export .md','#workshop')).toString()
      for(const s of expected)assert.ok(md.includes(s),s)
      const counts=await page.locator('#workshop .sessionCounts button strong').allTextContents()
      const wanted={'outcome-only':['0','0','0'],'open-question':['0','1','0'],'agreed-decision':['1','1','1'],'decision-only':['0','0','0']}
      if(wanted[tag])assert.deepEqual(counts,wanted[tag])
      log(tag,{chars:md.length,counts})
      return md
    }
    fail(tag,await $('#workshop .sessionNotice').innerText())
  }
  try{
    const {call,c}=await reader(true)
    const {call:write}=await reader(false)
    stage='prepare'
    const model=await call('compile_azweave',{text:seed})
    const graph=await call('inspect_visual',{text:seed,format:'azweave'})
    const ids=d=>[d.shapes.map(x=>x.id).sort(),d.edges.map(x=>[x.id,x.src,x.dst]).sort()]
    assert.deepEqual(ids(graph),ids(model))
    assert.equal(graph.edges.length,6)
    assert.equal(graph.blocks.length,3)
    assert.ok(graph.shapes.some(n=>n.id==='report'))
    const {revision}=await write('create_diagram',{name:file,text:seed})
    const name={name:file}
    const prep=await c.getPrompt({name:'prepare_customer_meeting',arguments:{name:file,audience:'Regional sales managers'}})
    assert.ok(prep.messages.length)
    await call('design_summary',name)
    await call('review_design',name)
    assert.equal(read(),seed)
    log('read-only meeting prep with real MCP',{scenes:model.scenes.length,blocks:graph.blocks.map(b=>b.id),connections:graph.edges.length})
    const edit={kind:'explanation',action:{op:'add',from:'brief',to:'report'}}
    await call('preview_visual_edit',{...name,edit})
    assert.equal(read(),seed)
    await write('apply_visual_edit',{...name,revision,edit})
    const visual=await call('inspect_visual',name)
    assert.equal(visual.explanations[0].broken,false)
    assert.deepEqual(ids(visual),ids(graph))
    log('assistant preview and revision-checked explanatory link')
    const open=async()=>{
      page=await browser.newPage({viewport:{width:1440,height:900}})
      page.setDefaultTimeout(20000)
      page.on('pageerror',e=>errors.push(e.message))
      await page.route('**/*',async r=>{
        const url=new URL(r.request().url())
        if(url.protocol.startsWith('http')&&url.origin!==origin){requests.push(url.hostname);return r.abort()}
        return r.continue()
      })
      await page.goto(origin)
      await $('#drawing [data-id]').waitFor()
      await saved()
    }
    if(only){
      await open()
      await click('.meet');await meet('Recap')
      await $('#workshop pre,#workshop .sessionNotice:text-matches("Unable|error","i")').waitFor()
      if(!await $('#workshop pre').isVisible())fail('initial recap',await $('#workshop .sessionNotice').innerText())
      await click('#workshop .sessionCounts button:first-child')
      await $('#ideas[open][data-view=questions]').waitFor()
      assert.equal(await page.locator('.reviewRow').count(),0)
      log('recap links to empty Review with no answers')
      await page.close()
      const orderFile='Order intent.azweave',orderText=readFileSync(join('examples',orderFile),'utf8')
      const order=await call('compile_azweave',{text:orderText})
      const v=await call('inspect_visual',{text:orderText,format:'azweave'})
      assert.deepEqual(ids(order),ids(v))
      assert.ok(!order.model.questions?.length&&order.model.decisions.length===1)
      await write('create_diagram',{name:orderFile,text:orderText})
      await open()
      await click('#fileSwitch')
      await click('#studioDialog .results button:has-text("Order intent")')
      await $('#fileSwitch[data-filename="Order intent.azweave"]').waitFor({state:'attached'})
      await saved()
      await click('.meet')
      await recap('decision-only',[])
      await meet('Back to Design')
      assert.equal(readFileSync(join(dir,orderFile),'utf8'),orderText)
    }else{
      await open()
      stage='design'
      const node=id=>$('#drawing g.node[data-id="'+id+'"]')
      await $('#drawing .explanatory').waitFor({state:'attached'})
      await node('brief').click()
      await hit('Edit content','#inspector')
      await $('.labelEditor textarea').fill('## Regional pilot\n\nReconcile net sales hourly for the East region.')
      await modal('Save label')
      await after('Reconcile net sales hourly')
      await node('report').click()
      await page.locator('#inspectorBody').getByRole('button',{name:/^Documentation/}).click()
      await modal('Add note')
      await field('Document ID','#studioDialog').fill('internal')
      await field('Title','#studioDialog').fill('Internal opportunity')
      await field('Markdown','#studioDialog').fill('PrivateMarginSE589')
      await modal('Save documentation')
      await $('#studioDialog .studioLink:has-text("Internal opportunity")').waitFor()
      await page.keyboard.press('Escape')
      assert.ok((await call('get_documentation',{...name,id:'internal'})).items[0].content.includes('PrivateMarginSE589'))
      assert.ok(!read().includes('PrivateMarginSE589'))
      const manual=await call('inspect_visual',name)
      assert.deepEqual(ids(graph),ids(manual))
      for(const id of ['query','metrics'])assert.deepEqual(manual.blocks.find(b=>b.id===id).content,graph.blocks.find(b=>b.id===id).content)
      assert.match(manual.blocks.find(b=>b.id==='brief').content,/Regional pilot/)
      log('Studio corrects assistant design and saves private documentation separately')
      stage='workshop'
      const goal='Reconcile hourly regional totals before rollout'
      const pending='Who will validate access and the provisional 3s target at 25 concurrent users for the East region?'
      const question='Which region will join the pilot?'
      const agreement='Start the pilot in the East region'
      await click('.meet')
      await field('Customer outcome').fill(goal)
      await field('latency').fill('3s')
      await field('availability').fill('99.9%')
      await field('data-residency').fill('EU')
      await meet('Apply outcome')
      await after(goal)
      await recap('outcome-only',[goal])
      const ask=async(target,text,owner)=>{
        await meet('Design')
        await field('Service or connection').selectOption(target)
        await meet('Ask about this')
        await field('Linked to').waitFor()
        assert.equal(await field('Linked to').inputValue(),target)
        await field('Question').fill(text)
        await field('Owner').fill(owner)
        await field('Due date').fill('2027-02-10')
        await meet('Save question')
        await after(text)
        await $('#workshop .sessionPanel h3:has-text("'+text+'")').waitFor()
    }
    await ask('report',pending,'Regional lead')
    await recap('open-question',[goal,pending,'Regional lead','2027-02-10'])
    await ask('fabric.model',question,'Sales lead')
    await field('Answer').fill(agreement)
    await meet('Record decision')
    assert.ok(await btn('Confirm decision','#workshop').isDisabled())
    await click('.sessionAgreement input[type=checkbox]')
    await meet('Confirm decision')
    await after(agreement)
    const records=(await call('review_design',name)).model
    assert.equal(records.questions.length,2)
    const q=records.questions.find(q=>q.text===question),d=records.decisions.find(d=>d.id===q.decision)
    assert.equal(q.status,'answered');assert.equal(d.status,'agreed');assert.equal(d.owner,'Sales lead')
    assert.equal(d.on.node,'fabric.model');assert.equal(records.questions.find(q=>q.status==='open').on.node,'report')
    const md=await recap('agreed-decision',[goal,agreement,pending,'Regional lead','2027-02-10'])
    log('recorded one agreement, one open action, targets and owners in the saved model')
    stage='presentation'
    await meet('Present')
    await $('.storyItem').waitFor()
    await click('.storyItem:nth-child(5)')
    await story('Edit story')
    await $('#sceneTitle').fill('Pilot next steps')
    await $('#sceneCaption').fill('Confirm who can sign off the regional pilot.')
    await $('#sceneNotes').fill('InternalPricingSE824')
    await $('#sceneQuestions').check()
    await click('#storySave')
    await after('InternalPricingSE824')
    await page.reload();await node('report').waitFor();await saved()
    await click('.storyChoice');await click('.storyItem:nth-child(5)');await click('#storyPlay')
    await $('#sceneHeading:text-is("Pilot next steps")').waitFor()
    const caption=await $('#sceneDetail').innerText()
    assert.ok(caption.includes(pending)&&!caption.includes(question),caption)
    assert.ok(!(await page.locator('body').innerText()).includes('InternalPricingSE824'))
    await click('#storyStop')
    await story('Back to Design')
    log('saved and replayed five scenes with only the outstanding question')
    stage='requirements'
    await click('#go-review')
    await click('[data-review-tab=requirements]')
    await hit('Add requirement')
    const requirement='Reconcile net sales by region'
    await field('Statement','#studioDialog').fill(requirement)
    await field('Acceptance criteria','#studioDialog').fill('Match totals to the source for the pilot hour.')
    await field('Owner','#studioDialog').fill('Regional lead')
    await click('.reviewChoices summary')
    await page.locator('.reviewChoices label').filter({hasText:'· report'}).first().locator('input').check()
    await page.locator('.reviewChoices label').filter({hasText:'Decision · '+agreement}).first().locator('input').check()
    await modal('Apply to companion')
    await $('.reviewDraft').waitFor()
    const spec=await download('Download companion')
    const parsed=JSON.parse(spec)
    assert.equal(parsed.requirements[0].status,'proposed')
    assert.ok(parsed.links.some(l=>l.target.decision===d.id)&&parsed.links.some(l=>l.target.node==='report'))
    await page.reload();await node('report').waitFor();await saved()
    await click('#go-review');await click('[data-review-tab=requirements]')
    await $('#specFile').setInputFiles({name:'Regional sales pilot.spec.json',mimeType:'application/json',buffer:spec})
    await $('[data-requirement]').waitFor()
    log('reopened companion with proposed requirement linked to report and agreed decision')
    stage='deliver'
    await click('#go-deliver')
    const customer=await pack('Customer')
    assert.ok(customer['workshop.md']&&customer['diagram.svg']&&customer['presentation.html'])
    assert.ok(!customer['records.json']&&!customer['architecture.azweave'])
    assert.match(customer['diagram.svg'],/class="explanatory"/)
    assert.equal(customer['workshop.md'],md)
    assert.ok(customer['executive-summary.md'].includes(agreement))
    assert.match(customer['executive-summary.md'],/DRAFT/)
    for(const value of ['99.9%','EU','3s']){
      assert.ok(customer['executive-summary.md'].includes(value+' · Provisional'))
      assert.ok(customer['workshop.md'].includes('| '+value+' |'))
    }
    assert.match(customer['workshop.md'],/Provisional target/)
    const internal=/InternalPricingSE824|PrivateMarginSE589|InternalCommentSE718/
    assert.doesNotMatch(JSON.stringify(customer),internal)
    const offline=await browser.newPage()
    await offline.context().setOffline(true)
    const html=join(base,'audience.html')
    writeFileSync(html,customer['presentation.html'])
    await offline.goto(pathToFileURL(html).href)
    const images=await offline.evaluate(async()=>{
      const results=[]
      for(const image of document.images){
        await image.decode()
        const uri=image.src,raw=uri.includes('base64,')?atob(uri.split(',')[1]):decodeURIComponent(uri.slice(uri.indexOf(',')+1))
        results.push({width:image.naturalWidth,private:/InternalPricingSE824|PrivateMarginSE589|InternalCommentSE718/.test(raw)})
      }
      return results
    })
    assert.equal(images.length,5);assert.ok(images.every(i=>i.width>0&&!i.private))
    for(let i=1;i<5;i++)await offline.locator('section:visible label').filter({hasText:'Next'}).click()
    assert.ok((await offline.locator('section:visible').innerText()).includes(pending))
    assert.equal(await offline.locator('footer a').count(),3)
    await offline.close()
    log('offline customer ZIP, all scenes, recap, linked SVG, references, three private markers excluded',Object.keys(customer))
    const engineering=await pack('Engineering')
    const contract=JSON.parse(engineering['implementation.contract.json'])
    assert.equal(verifyContract(contract).manifest.state,'draft')
    assert.ok(engineering['spec-kit/mapping.json'])
    assert.match(verifyContract(contract).brief,/Provisional design targets/)
    assert.ok(verifyContract(contract).brief.includes(pending))
    assert.ok(engineering['spec-kit/architecture-context.md'].includes(pending))
    assert.match(engineering['spec-kit/architecture-context.md'],/Provisional design targets/)
    assert.deepEqual(JSON.parse(engineering['architecture.spec.json']),parsed)
    const logbook=JSON.parse(engineering['records.json'])
    assert.deepEqual(logbook.questions,records.questions);assert.deepEqual(logbook.decisions,records.decisions)
    assert.ok(engineering['spec-kit/mapping.json'].includes(parsed.requirements[0].id))
    assert.doesNotMatch(JSON.stringify(engineering),/PrivateMarginSE589/)
    log('verified draft contract, complete records, companion and Spec Kit mapping',Object.keys(engineering))
    const editable=await pack('Engineering',true)
    assert.doesNotMatch(JSON.stringify(editable),/InternalPricingSE824|PrivateMarginSE589/)
    await click('.packagePreview details:has-text("architecture.azweave") summary')
    assert.equal(await $('.packageFile:has-text("architecture.azweave") pre').textContent(),editable['architecture.azweave'])
    const architect=await pack('Architect')
    assert.equal(architect['architecture.azweave'],editable['architecture.azweave'])
    const withoutStory=text=>text.replace(/^# @story .*$/m,'')
    assert.equal(withoutStory(architect['architecture.azweave']),withoutStory(read()))
    assert.doesNotMatch(JSON.stringify(architect),/InternalPricingSE824/)
    assert.ok(read().includes('InternalPricingSE824'))
    assert.deepEqual(readStory(architect['architecture.azweave']),readStory(read()).map(s=>({...s,notes:''})))
    assert.doesNotMatch(JSON.stringify(architect),/PrivateMarginSE589/)
    const final=await call('inspect_visual',name)
    assert.deepEqual(ids(graph),ids(final));assert.equal(final.explanations[0].broken,false)
    assert.equal(readStory(read()).length,5)
    log('editable copy omits only presenter notes, original intact, six original arrows and explanation preserved')
    }
    assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
    log('no page errors or non-local requests from Studio')
    assert.deepEqual(warnings,[])
  }catch(error){
    throw Error('Solution Engineer workflow failed during '+stage,{cause:error})
  }finally{for(const c of clients)await c.close()}
}
