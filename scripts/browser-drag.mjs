import {navigateStudio,expandEvidence} from './browser-navigation.mjs'
// Real pointer regression tests. Uses an installed Chrome/Edge or AZWEAVE_BROWSER.
// Starts a separate server and temporary library; never edits the user's files.
import {checkDocumentation} from './browser-documentation.mjs'
import {checkIntent} from './browser-intent.mjs'
import {checkAlternatives} from './browser-alternatives.mjs'
import {checkInteractions} from './browser-interactions.mjs'
import {checkObjectives} from './browser-objectives.mjs'
import {checkJourneys} from './browser-journeys.mjs'
import {checkOperations} from './browser-operations.mjs'
import {checkLabels} from './browser-labels.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {starters as d2Starters} from '../src/core/d2-source.mjs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import net from 'node:net'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {chromium} from 'playwright-core'
import {checkOffline,richLabels} from './browser-offline.mjs'
import {prepareBaseline,approve,verifyBaseline,readBaseline,baselineText} from '../src/core/baseline.mjs'
import {compileAzWeave} from '../src/core/azweave.mjs'
import {parseSpec} from '../src/core/architecture-spec.mjs'
import {checkReport} from '../src/intelligence/fitness.mjs'
import {parsePolicy} from '../src/intelligence/policy-packs.mjs'
import ordersPolicy from '../examples/policies/orders.json' with {type:'json'}
import {inspect} from '../src/core/inspect.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {buildContract,verifyContract} from '../src/core/implementation-contract.mjs'
import {prepareSpecKitContext} from '../src/core/spec-kit-context.mjs'
import {checkAccessibility} from './browser-accessibility.mjs'
import {checkSequence} from './browser-sequence.mjs'
import {checkSwimlanes} from './browser-lanes.mjs'
import {checkFlowchart} from './browser-flowchart.mjs'
import {checkBlank} from './browser-blank.mjs'
import {checkDesigners} from './browser-designers.mjs'
import {checkCanvasTools} from './browser-canvas-tools.mjs'
import {checkViews} from './browser-views.mjs'
import {checkVisualMcp} from './browser-mcp-visual.mjs'
import {checkVisualA11y} from './browser-visual-a11y.mjs'
import {checkStudio} from './browser-studio.mjs'
import {checkStudioContinuity} from './browser-continuity.mjs'
import {checkConflict} from './browser-conflict.mjs'
import {checkEditing} from './browser-editing.mjs'
import {checkInspector,checkBoardText} from './browser-inspector.mjs'
import {checkLinks} from './browser-links.mjs'
import {checkPages} from './browser-pages.mjs'
import {checkResize} from './browser-resize.mjs'
import {checkEveryday} from './browser-everyday.mjs'
import {checkLargeEdits} from './browser-large-edits.mjs'

const root=new URL('../',import.meta.url)
const candidates=[process.env.AZWEAVE_BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome']
const executablePath=candidates.find(p=>p&&fs.existsSync(p))
assert.ok(executablePath,'Install Chrome/Edge or set AZWEAVE_BROWSER to its executable.')
const dir=fs.mkdtempSync(join(tmpdir(),'azweave-drag-'))
const listener=net.createServer().listen(0,'127.0.0.1')
await once(listener,'listening')
const port=listener.address().port
await new Promise(resolve=>listener.close(resolve))
const base=`http://127.0.0.1:${port}`
const file=join(dir,'Icons.mmd')
fs.copyFileSync(new URL('../examples/Fabric and Foundry.mmd',import.meta.url),file)
const server=spawn(process.execPath,['server.mjs'],{
  cwd:root,env:{...process.env,AZWEAVE_DIR:dir,AZWEAVE_PORT:String(port)},stdio:['ignore','pipe','pipe']
})
server.stderr.pipe(process.stderr)
let browser
const errors=[]
try{
  await Promise.race([
    once(server.stdout,'data'),
    once(server,'exit').then(([code])=>{throw Error(`Test server exited: ${code}`)})
  ])
  browser=await chromium.launch({executablePath,headless:true})
  await checkStudioContinuity(browser,base,dir)
  await checkOperations(browser,base,dir)
  await checkLabels(browser,base,dir)
  await checkFlowchart(browser,base,dir)
  for(const format of ['azweave','d2']){
    await checkSwimlanes(browser,base,dir,format)
    await checkSequence(browser,base,dir,format)
  }
  await checkAccessibility(browser,base,dir)
  await checkBlank(browser,base,dir)
  await checkDesigners(browser,base,dir)
  await checkCanvasTools(browser,base,dir)
  await checkViews(browser,base,dir)
  await checkVisualMcp(browser,base,dir)
  await checkVisualA11y(browser,base,dir)
  await checkStudio(browser,base,dir)
  await checkConflict(browser,base,dir)
  await checkEveryday(browser,base,dir)
  await checkEditing(browser,base,dir)
  await checkInspector(browser,base,dir)
  await checkBoardText(browser,base,dir)
  await checkLinks(browser,base,dir)
  await checkPages(browser,base,dir)
  await checkResize(browser,base,dir)
  await checkLargeEdits(browser,base,dir)
  await checkJourneys(browser,base,dir)
  await checkDocumentation(browser,base,dir)
  await checkObjectives(browser,base,dir)
  await checkInteractions(browser,base,dir)
  await checkIntent(browser,base,dir)
  await checkAlternatives(browser,base,dir)
  await checkWorkspace()
}finally{
  await browser?.close()
  await disposeD2()
  if(server.exitCode===null&&server.signalCode===null){
    const stopped=once(server,'exit')
    server.kill()
    await stopped
  }
  fs.rmSync(dir,{recursive:true,force:true})
}

async function checkWorkspace(){
  const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1.25})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('requestfailed',r=>{
    if(r.url().startsWith(base+'/api/')&&r.failure()?.errorText!=='net::ERR_ABORTED')
      console.warn(r.url(),r.failure()?.errorText)
  })
  await page.goto(base)
  page.setDefaultTimeout(8000)
  const go=name=>navigateStudio(page,name)
  const settings=async()=>{
    await go('settings')
    await page.locator('#studioDialog .studioLink').filter({hasText:'Connect assistant'}).click()
  }
  const newDiagram=async()=>{await go('home');await page.locator('#createDiagram').click()}
  async function tools(){
    if(await page.locator('#designTools').isHidden())await page.locator('[data-action=tools]').click()
  }
  async function view(name){
    if(await page.locator('#ideas:modal').count())await page.locator('#ideas [data-close]').click()
    if(name==='baseline')return go('handoff')
    if(name==='catalog')return go('catalog')
    if(!await page.locator('#ideas[open][data-reviewing=true]').count())await go('review')
    const tab=page.locator('[data-review-tab="'+name+'"]')
    await tab.waitFor({state:'attached'})
    if(!await tab.isVisible())await page.click('.reviewExtra summary')
    await tab.click()
    if(name==='requirements')await expandEvidence(page)
  }
  async function showCard(selector){
    const card=page.locator('#ideaList '+selector)
    await card.waitFor({state:'attached'})
    if(!await card.isVisible()){
      const i=await card.evaluate(el=>[...el.parentElement.children].filter(e=>e.tagName==='DIV').indexOf(el))
      await page.locator('.reviewRow').nth(i).click()
    }
    await card.waitFor()
  }
  async function editing(){
    await tools()
    if(await page.locator('#inspector').isHidden())await page.click('#modebar [data-action=inspector]')
    if(!await page.locator('#preview.editing').count())await page.locator('button[data-tool=select]').click()
  }
  async function present(){
    await go('present')
    if(await page.locator('#sceneEditor').isHidden())await page.locator('#storyTop [aria-label="Edit story"]').click()
  }
  async function split(){
    await page.locator('button[data-mode=split]').click()
  }
  const pngTimeout=45000
  const downloadFile=async(format,warning)=>{
    await page.locator('#export').click()
    if(format==='html')page.once('dialog',dialog=>dialog.accept())
    // Encoding the largest routed PNG blocks the page for longer than the default
    // timeout. The click cannot return until then, so it needs the same allowance.
    const timeout=format==='png'?pngTimeout:8000
    const done=page.waitForEvent('download',{timeout})
    // A step that fails must report its own error, not the abandoned download.
    done.catch(()=>{})
    await page.locator(`#studioDialog [data-format=${format}]`).click({timeout})
    if(warning)await page.locator('#studioDialog .error').filter({hasText:warning}).waitFor()
    if(format==='md')await page.locator('#studioDialog .primary').click()
    return done
  }
  const exportViewer=async file=>(await downloadFile('html')).saveAs(join(dir,file+'.html'))
  await settings()

  await page.locator('#client').selectOption('codex')
  assert.match(await page.locator('#config').textContent(),/--read-only.*--tools=core/)
  await page.locator('#testAssistant').click()
  await page.locator('#setupResult').filter({hasText:'AzWeave and D2 compile passed'}).waitFor({timeout:15000})
  await page.locator('#writeAccess').check()
  assert.doesNotMatch(await page.locator('#config').textContent(),/--read-only/)
  await page.locator('#allTools').check()
  assert.doesNotMatch(await page.locator('#config').textContent(),/--tools/)
  assert.match(await page.locator('#accessSummary').textContent(),/visual editing/)
  await page.locator('#allTools').uncheck()
  assert.match(await page.locator('#config').textContent(),/--tools=core/)
  await page.locator('#client').selectOption('copilot')
  const cfg=JSON.parse(await page.locator('#config').textContent())
  assert.equal(cfg.mcpServers.azweave.env.AZWEAVE_DIR,dir)
  assert.equal(cfg.mcpServers.azweave.type,'local')
  assert.deepEqual(cfg.mcpServers.azweave.tools,['*'])
  assert.match(await page.locator('#manualHelp').textContent(),/~\/\.copilot\/mcp-config\.json/)
  await page.locator('#client').selectOption('cloud')
  assert.equal(await page.locator('#installAssistant').isVisible(),false)
  await page.locator('#setup [data-close]').click()
  // Simulate a detected client, without touching any installed configuration.
  await page.route('**/api/setup',async route=>{
    const response=await route.fetch()
    await route.fulfill({response,json:{...await response.json(),clients:['claude']}})
  })
  const registrations=[]
  await page.route('**/api/installAssistant',async route=>{
    registrations.push(route.request().postDataJSON())
    await route.fulfill({json:{message:'Test registration complete'}})
  })
  await settings()
  await page.locator('#client').selectOption('claude')
  assert.equal(await page.locator('#writeAccess').isChecked(),false)
  assert.equal(await page.locator('#installAssistant').textContent(),'Add MCP only')
  page.once('dialog',dialog=>dialog.dismiss())
  await page.locator('#installPlugin').click()
  assert.deepEqual(registrations,[])
  page.once('dialog',dialog=>dialog.accept())
  await page.locator('#installPlugin').click()
  await page.locator('#setupResult').filter({hasText:'Test registration complete'}).waitFor()
  assert.deepEqual(registrations,[{client:'claude',write:false,all:false,plugin:true}])
  await page.locator('#client').selectOption('codex')
  assert.equal(await page.locator('#installPlugin').isVisible(),false)
  await page.locator('#setup [data-close]').click()
  // Earlier versions remembered this choice as vscode.
  await page.evaluate(()=>localStorage.setItem('assistant','vscode'))
  await settings()
  await page.locator('#setup[open]').waitFor()
  assert.equal(await page.locator('#client').inputValue(),'copilot')
  assert.match(await page.locator('#setupHelp').textContent(),/Install GitHub Copilot CLI/)
  assert.equal(await page.locator('#manualSetup').getAttribute('open')!==null,true)
  await page.locator('#setup [data-close]').click()
  await page.unroute('**/api/setup')
  await page.unroute('**/api/installAssistant')
  // The previous SVG stays mounted during a render, which can outlast autosave.
  // Story is enabled only when the preview matches the current source.
  const waitForReady=async()=>page.waitForFunction(()=>
    document.querySelector('#drawing svg')&&document.querySelector('#presentNow:enabled')&&document.querySelector('#syntaxError').hidden&&
    document.querySelector('#status span')?.textContent==='Saved locally')
  await go('home')
  await page.locator('#legacy').click()
  await page.locator('#legacyFiles button').first().click()
  await page.locator('dialog[open] form button.primary:text-is("Import")').click()
  // A previous diagram can still be ready while the import is in flight.
  await page.waitForSelector('#fileSwitch[data-filename="Icons.d2"]',{state:'attached'})
  await waitForReady()
  assert.equal(await page.locator('#fileSwitch').getAttribute('data-filename'),'Icons.d2')
  assert.ok(fs.existsSync(file))
  assert.equal(await page.locator('#drawing .node image').count(),6)
  assert.equal(await page.locator('#starter option[value="mermaid"]').count(),0)
  await view('review')
  await page.locator('.reviewRow').filter({hasText:'Reliability'}).first().click()
  assert.equal(await page.locator('[data-review-tab=questions]').count(),0)

  await page.locator('#ideaList div:visible > details summary').first().click()
  await page.locator('#ideaList .guidanceNote a:visible').first().waitFor()
  await view('guidance')
  await page.locator('#findGuidance').fill('landing zone')
  await page.locator('#ideaList a[href*="/cloud-adoption-framework/ready/landing-zone/"]').first().waitFor()
  await view('catalog')
  await page.locator('#findService').fill('Microsoft.Web/sites')
  const schemas=page.getByText('Bicep · Microsoft.Web/sites',{exact:true})
  assert.equal(await schemas.count(),2)
  await schemas.first().click()
  await page.locator('#ideaList details[open] a[href*="Azure/bicep-types-az"]').waitFor()
  await page.locator('#findService').fill('Microsoft.Compute/virtualMachines')
  await page.getByText('Microsoft.Compute/virtualMachines',{exact:true}).waitFor()
  await page.locator('#findService').fill('APIM')
  assert.match(await page.locator('#ideaList a').first().getAttribute('href'),/api-management/)
  await view('suggest')
  await showCard('div:has(> button:text-is("Attach Learn link")) >> nth=0')
  await page.getByText('Attach Learn link').first().click()
  await page.locator('#drawing .azweave-link').nth(2).waitFor()
  await waitForReady()
  assert.equal(await page.locator('#drawing .azweave-link').count(),3)

  await view('catalog')
  await page.locator('#findService').fill('APIM')
  await page.getByText('Add to diagram',{exact:true}).click()
  await page.locator('#drawing [data-id="api_management_services"]').first().waitFor()
  await waitForReady()
  const create=async(key,title)=>{
    await newDiagram()
    assert.equal(await page.locator('#starter').inputValue(),'blankAzWeave')
    await page.locator('#starter').selectOption(key)
    await page.selectOption('#diagramFormat','d2')
    await page.getByLabel('Diagram name').fill(title)
    await page.getByRole('button',{name:'Create',exact:true}).click()
    await page.waitForFunction(n=>document.querySelector('#fileSwitch').dataset.filename===n+'.d2',title)
    await page.waitForSelector('#drawing [data-d2-version],#syntaxError:not([hidden])')
    assert.equal(await page.locator('#syntaxError').isVisible(),false,await page.locator('#syntaxError').textContent())
    await waitForReady()
  }
  // Keep raw icon replacement covered on a plain D2 import.
  await go('home')
  await page.locator('#file').setInputFiles({name:'Analytics.d2',mimeType:'text/plain',buffer:Buffer.from(d2Starters.fabric)})
  await page.locator('dialog[open] form .primary').click()
  await page.waitForSelector('#fileSwitch[data-filename="Analytics.d2"]',{state:'attached'})
  await waitForReady()
  await go('explore')
  await page.locator('#exploreCanvas svg').first().waitFor()
  await page.locator('#foldAll').click()
  await page.locator('#exploreCanvas svg').first().waitFor({timeout:5000})
  await page.locator('#findComponent').fill('platform.curated')
  await page.locator('#exploreList button').last().click()
  await page.locator('#exploreCanvas .located').waitFor()
  await page.locator('#geometryDetails summary').first().click()
  await page.locator('#geometryDetails p').waitFor()
  await go('design')
  assert.equal(await page.locator('#drawing image[href^="data:"]').count(),4)
  assert.equal(await page.locator('#drawing .azweave-link').count(),1)
  await editing()
  const lake=page.locator('#drawing [data-id="platform.curated"] image')
  // Opening the tools changes the available canvas width. Let ResizeObserver
  // finish fitting the SVG before measuring the start of this pointer drag.
  await lake.evaluate(async image=>{
    const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
    await frame()
    for(let i=0;i<60;i++){
      const before=image.getBoundingClientRect()
      await frame()
      const after=image.getBoundingClientRect()
      if(before.x===after.x&&before.y===after.y&&before.width===after.width)return
    }
    throw Error('Canvas did not settle before dragging the lakehouse.')
  })
  const rect=await lake.boundingBox()
  const path=page.locator('#drawing path.connection').first()
  const original=await path.getAttribute('d')
  const unrelated=()=>page.evaluate(()=>document.querySelector('#drawing svg').d2.edges
    .filter(e=>![e.src,e.dst].includes('platform.curated')).map(e=>e.group.innerHTML))
  const stationary=await unrelated()
  assert.ok(stationary.length)
  await page.mouse.move(rect.x+8,rect.y+8)
  await page.mouse.down()
  await page.mouse.move(rect.x+67,rect.y+28,{steps:8})
  assert.notEqual(await path.getAttribute('d'),original)
  assert.deepEqual(await unrelated(),stationary)
  await page.mouse.up()
  await page.waitForFunction(()=>document.querySelector('#layoutBadge').textContent==='D2 · Manual')
  await waitForReady()
  const movedLake=await lake.boundingBox()
  assert.ok(Math.abs(movedLake.x-rect.x-59)<2,JSON.stringify({rect,movedLake}))
  await page.locator('#nodeLabel').fill('Sales lakehouse')
  await page.locator('#nodeLabel').press('Enter')
  await page.waitForFunction(()=>document.querySelector('[data-id="platform.curated"]')?.textContent.includes('Sales lakehouse'))
  await waitForReady()
  await page.locator('#nodeIconBtn').click()
  assert.equal(await page.locator('#azTarget').inputValue(),'platform.curated')
  await page.locator('#azSearch').fill('OneLake')
  await page.locator('#azGrid button[title="fabric:onelake"]').click()
  await page.waitForSelector('#drawing [data-id="platform.curated"] image[aria-label="OneLake"]')
  await waitForReady()
  await page.locator('.az-edit-port').dragTo(page.locator('#drawing [data-id="source"] image'))
  await page.waitForFunction(()=>document.querySelectorAll('#drawing path.connection').length===4)
  await waitForReady()
  await page.reload()
  await waitForReady()
  await tools()
  assert.equal(await page.locator('#layoutBadge').innerText(),'D2 · Manual')

  const portable=await downloadFile('portable')
  const portableText=fs.readFileSync(await portable.path(),'utf8')
  assert.equal((portableText.match(/data:image\/svg\+xml;base64,/g)||[]).length,5)
  const check=await page.request.post(base+'/api/d2',{data:{text:portableText}})
  assert.ok(check.ok(),(await check.text()).slice(0,160))
  let warning
  page.once('dialog',dialog=>{warning=dialog.message();return dialog.dismiss()})
  await page.locator('#export').click()
  await page.locator('[data-format=html]').click()
  assert.match(warning,/entire base diagram.*collapsed groups and filtered content/)

  const iconLabels=await page.locator('#drawing image[href^="data:"]').evaluateAll(images=>images.map(el=>el.getAttribute('aria-label')))
  await exportViewer('icons')
  for(const layout of ['elk','dagre','tala']){
    await split()
    await page.locator('#d2Layout').selectOption(layout)
    await page.waitForFunction(key=>document.querySelector('#layoutBadge').textContent==='D2 · '+key.toUpperCase(),layout)
  }
  await page.locator('#d2Format').click()
  await page.waitForFunction(()=>document.querySelector('#drawing image')&&document.querySelector('#syntaxError').hidden)
  await create('workshop','Workshop')
  assert.equal(await page.locator('#drawing .node').count(),4)
  await split()
  await page.locator('#d2Insert').selectOption('Python')
  await page.waitForFunction(()=>document.querySelectorAll('#drawing .node').length===5)
  await waitForReady()
  for(const format of ['d2','mmd','svg','png']){
    const download=await downloadFile(format)
    assert.equal(download.suggestedFilename(),'Workshop.'+format)
    assert.ok(fs.statSync(await download.path()).size>100)
  }
  await split()
  await page.locator('#d2Insert').selectOption('Story boards')
  await waitForReady()
  await present()
  assert.equal(await page.locator('#sceneMode optgroup option').count(),4)
  await page.locator('#sceneList').selectOption('4')
  const finalStep=await page.locator('#sceneImage').evaluate(async img=>{
    await img.decode()
    return decodeURIComponent(img.src.split(',')[1])
  })
  assert.ok(finalStep.includes('Ingest')&&finalStep.includes('Report')&&finalStep.includes('data:image/svg+xml;base64,'))
  await page.locator('#storySave').click()
  await waitForReady()
  await waitForReady()
  const boardDeck=await downloadFile('story')
  assert.match(fs.readFileSync(await boardDeck.path(),'utf8'),/story_report/)
  {
    const title='Canvas.d2'
    await newDiagram()
    await page.locator('#starter').selectOption('simple')
    await page.selectOption('#diagramFormat','d2')
    await page.getByLabel('Diagram name').fill('Canvas')
    await page.getByRole('button',{name:'Create',exact:true}).click()
    await page.waitForFunction(n=>document.querySelector('#fileSwitch').dataset.filename===n,title)
    await waitForReady()
    await editing()
    await page.locator('#paletteBtn').click()
    const canvas=page.locator('#canvas')
    const rect=await canvas.boundingBox()
    const icons=page.locator('#drawing .node image')
    for(const [i,code] of ['fabric:onelake','azure:sql-database'].entries()){
      await page.locator('#paletteSearch').fill(code)
      const tile=page.locator(`#paletteItems [data-code="${code}"]`)
      const x=150+i*235,y=140
      await tile.dragTo(canvas,{targetPosition:{x,y}})
      await page.waitForFunction(n=>document.querySelectorAll('#drawing .node image').length===n,i+1)
      await waitForReady()
      const r=await icons.nth(i).boundingBox()
      assert.ok(Math.hypot(r.x+r.width/2-rect.x-x,r.y+r.height/2-rect.y-y)<12,`Missed ${code} drop: ${JSON.stringify(r)}`)
    }
    await icons.first().click()
    await icons.last().click({modifiers:['Shift']})
    assert.equal(await page.locator('g.node.selected').count(),2)
    const before=await Promise.all([icons.first().boundingBox(),icons.last().boundingBox()])
    const {x,y}=before[0]
    await page.mouse.move(x+8,y+8)
    await page.mouse.down()
    await page.mouse.move(x+48,y+63,{steps:7})
    await page.mouse.up()
    await waitForReady()
    for(const [i,p] of before.entries()){
      const q=await icons.nth(i).boundingBox()
      assert.ok(Math.hypot(p.x+40-q.x,p.y+55-q.y)<2,'Both icons must move by the same delta')
    }
    await page.keyboard.press('Escape')
    await page.keyboard.down('Shift')
    await page.mouse.move(rect.x+50,rect.y+50)
    await page.mouse.down()
    await page.mouse.move(rect.x+510,rect.y+250,{steps:5})
    await page.mouse.up()
    await page.keyboard.up('Shift')
    assert.equal(await page.locator('g.node.selected').count(),2)
    await tools()
    await page.locator('#arrange').selectOption('y0')
    await waitForReady()
    const top=await icons.first().boundingBox()
    assert.ok(Math.abs(top.y-(await icons.last().boundingBox()).y)<2)
    await page.keyboard.press('Escape')
    await tools()
    await page.locator('#snapMode').selectOption('guides')
    await page.mouse.move(top.x+8,top.y+8)
    await page.mouse.down()
    await page.mouse.move(top.x+33,top.y+12,{steps:4})
    assert.ok(await page.locator('#guides i').count())
    await page.mouse.up()
    await waitForReady()
    assert.ok(Math.abs(top.y-(await icons.first().boundingBox()).y)<2)
    await tools()
    await page.locator('#snapMode').selectOption('grid')
    const startIcon=await icons.first().boundingBox()
    await page.mouse.move(startIcon.x+8,startIcon.y+8)
    await page.mouse.down()
    await page.mouse.move(startIcon.x+31,startIcon.y+31,{steps:4})
    await page.mouse.up()
    await waitForReady()
    const manualText=fs.readFileSync(join(dir,title),'utf8')
    const gridPos=JSON.parse(manualText.match(/@azweave (.*)/)[1]).positions
    assert.ok(Object.entries(gridPos).some(([key,p])=>key.startsWith('svc_')&&p.every(n=>n%16===0)))
    await tools()
    await page.locator('#snapMode').selectOption('off')
    await page.locator('#portsBtn').click()
    await page.locator('#portFrom').selectOption('left')
    await page.locator('#portTo').selectOption('right')
    await page.locator('#savePorts').click()
    await waitForReady()
    await page.reload()
    await waitForReady()
    await editing()
    const ends=await page.locator('.edge-hit').first().evaluate(p=>{
      const len=p.getTotalLength()
      return [p.getPointAtLength(1).x-p.getPointAtLength(0).x,p.getPointAtLength(len).x-p.getPointAtLength(len-1).x]
    })
    assert.ok(ends.every(v=>v<-.9),`Expected left exit and right entry, got ${ends}`)
    await page.locator('#portsBtn').click()
    assert.equal(await page.locator('#portFrom').inputValue(),'left')
    assert.equal(await page.locator('#portTo').inputValue(),'right')
    await page.locator('#portsDialog [data-close]').click()
    assert.equal(await icons.count(),2)
    await icons.first().click()
    await icons.last().click({modifiers:['Shift']})
    await page.locator('#groupBtn').click()
    await page.locator('#groupName').fill('Analytics')
    await page.locator('#applyGroup').click()
    const waitGroup=async()=>{
      await page.waitForSelector('#drawing .cluster,#groupError:not(:empty),#syntaxError:not([hidden])',{timeout:4000})
      assert.equal(await page.locator('#groupError').textContent(),'')
      assert.equal(await page.locator('#syntaxError').isVisible(),false,await page.locator('#syntaxError').textContent())
      await waitForReady()
    }
    await waitGroup()
    const titleLabel=page.locator('#drawing .cluster-label').first()
    assert.equal(await titleLabel.textContent(),'Analytics')
    await page.locator('#groupBtn').click()
    await page.locator('#groupTarget').selectOption('group_1')
    await page.locator('#groupName').fill('Sales')
    await page.locator('#groupFill').selectOption('#E4F7F1')
    await page.locator('#groupWidth').fill('520')
    await page.locator('#groupHeight').fill('240')
    await page.locator('#applyGroup').click()
    await page.waitForFunction(()=>document.querySelector('#drawing .cluster-label')?.textContent==='Sales')
    await waitForReady()
    for(const action of ['groupAdd','groupBadge']){
      await page.locator('#groupBtn').click()
      await page.locator('#'+action).click()
      await page.locator('#azSearch').fill('Lakehouse')
      await page.locator('#azGrid button[title="fabric:lakehouse"]').click()
      await waitForReady()
    }
    await page.reload()
    await waitForReady()
    assert.equal(await icons.count(),3)
    assert.equal(await page.locator('#drawing .cluster image').count(),1)
    const size=await page.locator('#drawing .cluster rect').first().evaluate(r=>[r.getBBox().width,r.getBBox().height])
    assert.ok(size[0]>=520&&size[1]>=240,`Expected minimum group dimensions, got ${size}`)
    const file=fs.readFileSync(join(dir,title),'utf8')
    assert.match(file,/group_1\.svc_lakehouse:/)
    await editing()
    await page.locator('#groupBtn').click()
    await page.locator('#groupTarget').selectOption('')
    await page.locator('#groupMembers input[value$="svc_lakehouse"]').check({timeout:2000})
    await page.locator('#applyGroup').click()
    await page.waitForFunction(()=>!document.querySelector('#groupDialog').open||document.querySelector('#groupError').textContent)
    assert.equal(await page.locator('#groupError').textContent(),'')
    await waitForReady()
    assert.equal(await icons.count(),3)
    assert.equal(await page.locator('#groupDialog').isVisible(),false)
    await page.locator('#paletteBtn').click()
    await page.locator('#paletteSearch').fill('Power BI')
    const groupBox=await page.locator('#drawing .cluster').first().boundingBox()
    const area=await canvas.boundingBox()
    await page.locator('#paletteItems [data-code="fabric:power-bi"]').dragTo(canvas,{targetPosition:{
      x:groupBox.x+groupBox.width/2-area.x,y:groupBox.y+groupBox.height/2-area.y
    }})
    await page.waitForFunction(()=>document.querySelectorAll('#drawing .node image').length===4)
    await waitForReady()
    const savedGroup=fs.readFileSync(join(dir,title),'utf8')
    assert.match(savedGroup,/group_1\.svc_power_bi:/)
    await page.locator('#mapBtn').click()
    await page.waitForFunction(()=>document.querySelector('#minimap img').naturalWidth>0)
    const prior=await icons.first().boundingBox()
    await page.locator('#minimap').click({position:{x:20,y:50}})
    const after=await icons.first().boundingBox()
    assert.ok(Math.hypot(prior.x-after.x,prior.y-after.y)>10)
    await page.locator('#mapBtn').click()
    await page.locator('#fit').click()
    await icons.first().click()
    await page.keyboard.press('Control+c')
    await page.keyboard.press('Control+v')
    await waitForReady()
    assert.equal(await icons.count(),5)
    const selectedIcon=page.locator('#drawing .node.selected image')
    const copied=await selectedIcon.boundingBox()
    await page.keyboard.press('Shift+ArrowRight')
    await waitForReady()
    assert.ok((await selectedIcon.boundingBox()).x>copied.x+1)
    await page.locator('#nodeActions').selectOption('lock')
    await waitForReady()
    await page.reload()
    await waitForReady()
    await editing()
    const fixed=page.locator('#drawing .position-locked image')
    await fixed.click({timeout:3000})
    const lockedPos=await fixed.boundingBox()
    await page.keyboard.press('Shift+ArrowDown')
    await waitForReady()
    assert.equal((await fixed.boundingBox()).y,lockedPos.y)
    await page.locator('#nodeActions').selectOption('lock')
    await waitForReady()
    await page.keyboard.press('Control+d')
    await waitForReady()
    assert.equal(await icons.count(),6)
    await page.keyboard.press('Control+z')
    await waitForReady()
    assert.equal(await icons.count(),5)
    await present()
    await page.locator('#sceneTitle').fill('Source <systems>')
    await page.locator('#sceneNotes').fill('Internal talking point 574')
    await page.locator('#sceneMode').selectOption('only')
    await page.locator('#sceneClear').click()
    await page.locator('#sceneNodes input').first().check()
    await page.locator('#sceneAdd').click()
    await page.locator('#sceneTitle').fill('Next step')
    await page.locator('#sceneMode').selectOption('reveal')
    await page.locator('#sceneClear').click()
    await page.locator('#sceneNodes input').nth(1).check()
    await page.locator('#sceneFlow').check()
    await page.locator('#sceneList').selectOption('0')
    await page.locator('#storyPlay').click()
    assert.equal(await page.locator('#sceneHeading').textContent(),'Source <systems>')
    assert.ok(await page.locator('#scenePrompt').isHidden())
    await page.locator('#sceneShowNotes').click()
    assert.equal(await page.locator('#scenePrompt').innerText(),'Internal talking point 574')
    await page.keyboard.press('ArrowRight')
    assert.equal(await page.locator('#sceneHeading').textContent(),'Next step')
    await page.locator('#storyStop').click()
    await page.locator('#storySave').click()
    await waitForReady()
    await page.reload()
    await waitForReady()
    const storyDownload=await downloadFile('story')
    const storyHtml=fs.readFileSync(await storyDownload.path(),'utf8')
    assert.ok(!storyHtml.includes('Internal talking point')&&!storyHtml.includes('Internal%20talking'))
    const deck=await browser.newPage()
    await deck.context().setOffline(true)
    await deck.setContent(storyHtml)
    const countVisible=()=>deck.locator('section:visible img').evaluate(async img=>{
      await img.decode()
      const xml=new DOMParser().parseFromString(decodeURIComponent(img.src.split(',')[1]),'image/svg+xml')
      return xml.querySelectorAll('g.node[data-id]').length
    })
    assert.equal(await countVisible(),1)
    await deck.getByText('Next →').click()
    assert.equal(await countVisible(),2)
    await deck.close()
  }
  const records=fs.readFileSync(new URL('../examples/Orders API decisions.azweave',import.meta.url),'utf8')
  await page.locator('#file').setInputFiles({name:'Records.azweave',mimeType:'text/plain',buffer:Buffer.from(records)})
  await page.locator('dialog[open] form button.primary:text-is("Import")').click()
  await page.waitForFunction(()=>document.querySelector('#fileSwitch').dataset.filename==='Records.azweave')
  await waitForReady()
  assert.equal(await page.locator('#drawing g.node[data-id]').count(),2)
  // Click several tabs in the same turn, before a server response is possible.
  // Only Decisions may paint. A failed review can be retried on the same source.
  const reviewCalls=[]
  const countReviews=r=>{if(r.url().endsWith('/api/review'))reviewCalls.push(r.postDataJSON().text)}
  page.on('request',countReviews)
  await page.route('**/api/review',route=>route.fulfill({status:503,body:'Review unavailable'}),{times:1})
  await go('review')
  await page.locator('#ideaStatus.error:text-is("Review unavailable")').waitFor()
  await page.evaluate(()=>{
    for(const id of ['review','questions','changes','decisions'])document.querySelector(`[data-review-tab=${id}]`).click()
  })

  await page.locator('#ideaList [data-decision]').first().waitFor()
  assert.deepEqual(reviewCalls,[records,records])
  assert.deepEqual(await page.locator('#ideaList h3').allTextContents(),['Decisions · agreed (1)','Decisions · proposed (1)'])
  assert.deepEqual(await page.locator('#ideaList [data-decision]').evaluateAll(cards=>cards.map(card=>[card.dataset.decision,
    card.querySelector('b').textContent,card.querySelector('.fine')?.textContent,card.querySelector('.locateTarget').title])),[
    ['sql-auth','Use managed identity from the API to SQL','Data platform team · 2026-12-10 · Guidance: managed-sql','api → db'],
    ['sql-network','Keep SQL public during the pilot',undefined,'db']])
  const rationale=page.locator('#ideaList [data-decision=sql-auth] details')
  assert.equal(await rationale.evaluate(el=>el.open),false)
  await rationale.locator('summary').click()
  assert.match(await rationale.locator('p').textContent(),/^Removes stored database passwords\./)
  await page.locator('#ideaList [data-decision=sql-auth] .locateTarget').click()
  assert.equal(await page.locator('#ideas').evaluate(el=>el.open),false)
  assert.equal(await page.locator('#drawing .located').evaluate(el=>el===document.querySelector('#drawing svg').d2.edges[0].group),true)

  await view('decisions')
  await showCard('[data-decision=sql-network]')
  await page.locator('#ideaList [data-decision=sql-network] .locateTarget').click()
  assert.deepEqual(await page.locator('#drawing .located').evaluateAll(found=>found.map(el=>el.dataset.id)),['db'])
  assert.equal(await page.locator('#questionCount').textContent(),'1')
  assert.equal(await page.locator('#questionCount').isVisible(),true)

  await view('questions')
  await page.locator('#ideaList [data-question]').first().waitFor()
  assert.deepEqual(await page.locator('#ideaList h3').allTextContents(),['open (1)','answered (1)'])
  assert.deepEqual(await page.locator('#ideaList [data-question]').evaluateAll(cards=>cards.map(card=>[card.dataset.question,
    card.querySelector('.fine')?.textContent,card.querySelector('.locateTarget').title,card.querySelectorAll('.overdue').length])),[
    ['private-access','Customer network team · Guidance: private-dns','api → db',0],
    ['sql-grants','Decision: sql-auth','db',0]])
  await page.locator('#ideaList [data-question=private-access] .locateTarget').click()
  assert.equal(await page.locator('#drawing .located').evaluate(el=>el===document.querySelector('#drawing svg').d2.edges[0].group),true)
  // Question → decision: each action is one undo step in Code and is saved by the normal flow.
  const questionsView=async()=>{

    await view('questions')
    await page.locator('#ideaList [data-question]').first().waitFor()
  }
  const savedRecords=()=>fs.readFileSync(join(dir,'Records.azweave'),'utf8')
  await questionsView()
  assert.equal(reviewCalls.length,2,'the same file can reopen Intelligence without a request')
  const access=page.locator('#ideaList [data-question=private-access]')
  assert.equal(await access.locator('.locateTarget').getAttribute('title'),'api → db')
  assert.equal(await page.locator('#ideaList [data-question=sql-grants] .locateTarget').getAttribute('title'),'db')
  assert.ok(await access.getByRole('button',{name:'Record decision'}).isDisabled())
  await access.locator('textarea').fill('Reach SQL over a private endpoint')
  await access.getByRole('button',{name:'Record decision'}).click()
  await page.click('#studioDialog input[type=checkbox]')
  await page.click('#studioDialog button:has-text("Confirm decision")')
  await page.locator('[data-decision=private-access]').waitFor()
  page.off('request',countReviews)
  assert.equal(reviewCalls.length,3,'the changed decision must invalidate the report')
  assert.match(reviewCalls[2],/Reach SQL over a private endpoint/)
  await view('decisions')
  await showCard('[data-decision=private-access]')
  assert.deepEqual(await page.locator('#ideaList [data-decision]').evaluateAll(cards=>cards.map(card=>card.dataset.decision)),['sql-auth','private-access','sql-network'])
  await go('design')
  await waitForReady()
  assert.match(savedRecords(),/decision: private-access/)
  await page.locator('#undo').click()
  await waitForReady()
  assert.equal(savedRecords(),records)
  for(const action of ['Save answer','Drop']){
    await questionsView()
    if(action==='Save answer')await access.locator('textarea').fill('Yes, through the hub network.')
    await access.getByRole('button',{name:action}).click()
    await access.getByRole('button',{name:'Reopen question'}).waitFor()
    await go('design')
    await waitForReady()
    assert.equal(await page.locator('#questionCount').isHidden(),true)
    const q=compileAzWeave(savedRecords()).model.questions.find(q=>q.id==='private-access')
    assert.equal(q.status,action==='Drop'?'dropped':'answered')
    if(action==='Save answer')assert.equal(q.answer,'Yes, through the hub network.')
    await page.locator('#undo').click()
    await waitForReady()
    assert.equal(savedRecords(),records)
  }
  // Same synthetic inputs as the strict CI workflow and evaluate_architecture.

  await view('requirements')
  await page.locator('#specFile').setInputFiles({name:'Records.spec.json',mimeType:'application/json',
    buffer:fs.readFileSync(new URL('../examples/ci/Orders API decisions.spec.json',import.meta.url))})
  const readiness=page.locator('.reviewCoverage [data-readiness]')
  await page.locator('.reviewCoverage > summary').click()
  await page.locator('[data-readiness=ready]').waitFor()
  assert.match(await readiness.textContent(),/Default: 0 · Strict: 0/)
  await readiness.locator('summary').click()
  assert.deepEqual(await readiness.locator('details p').allTextContents(),['model api-identity: satisfied','model sql-auth: satisfied'])
  await page.keyboard.press('Escape')
  // An overdue marker comes from the browser's date alone: the saved source never changes.
  const dated=records.replace('rule: private-dns','rule: private-dns\n    due: 2020-01-31')+'questions: {capacity: "Which SKU covers the peak?" {due: 2999-01-01}; cache: "Do we need a cache?" {status: dropped}}\n'
  await page.locator('#file').setInputFiles({name:'Dated.azweave',mimeType:'text/plain',buffer:Buffer.from(dated)})
  await page.locator('dialog[open] form button.primary:text-is("Import")').click()
  await page.waitForFunction(()=>document.querySelector('#fileSwitch').dataset.filename==='Dated.azweave')
  await waitForReady()
  await page.waitForFunction(()=>document.querySelector('#questionCount').textContent==='2')

  await view('questions')
  await page.locator('#ideaList [data-question]').first().waitFor()
  assert.deepEqual(await page.locator('#ideaList h3').allTextContents(),['open (2)','answered (1)','dropped (1)'])
  assert.deepEqual(await page.locator('#ideaList [data-question]').evaluateAll(cards=>cards.map(card=>[card.dataset.question,card.querySelectorAll('.overdue').length])),
    [['private-access',1],['capacity',0],['sql-grants',0],['cache',0]])
  assert.match(await page.locator('#ideaList [data-question=private-access] .fine').textContent(),/Due 2020-01-31/)
  await page.keyboard.press('Escape')
  assert.equal(fs.readFileSync(join(dir,'Dated.azweave'),'utf8'),dated)
  // A requirements companion is selected explicitly, read against the current model and stored nowhere.
  const spec=JSON.parse(fs.readFileSync(new URL('../examples/Orders API.spec.json',import.meta.url),'utf8'))
  spec.requirements.push({id:'order-loss',statement:'Lose at most the agreed window of orders.',kind:'quality',priority:'recommended',status:'proposed',
    owner:'Business owner',source:'Workshop notes, https://example.com/notes',goalRef:'recovery-point'},
    {id:'one-region',statement:'Host in one region.',kind:'constraint',priority:'optional',status:'retired'})
  // The example links sql-private to the connection. A proposed decision and a question are context only.
  spec.links.push({requirement:'audit-owner',target:{decision:'sql-network'}},{requirement:'order-loss',target:{question:'private-access'}})
  const selectSpec=async value=>{
    if(!await page.locator('#ideas[open][data-view=requirements]').count())await view('requirements')
    await page.locator('#specFile').setInputFiles({name:'Dated.spec.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))})
  }

  await view('requirements')
  await page.locator('#ideaBody button:text-is("Select companion file")').waitFor()
  assert.equal(await page.locator('#ideaBody [data-requirement]').count(),0)
  await selectSpec(spec)
  await page.locator('#ideaBody [data-requirement]').first().waitFor()
  assert.equal(await page.locator('#ideaStatus').textContent(),'Requirements: 4 · Agreed: 2 · Proposed: 1 · Retired: 1')
  assert.deepEqual(await page.locator('.requirementDetail [data-requirement]').evaluateAll(rows=>rows.map(r=>r.dataset.status)),['agreed','agreed','proposed','retired'])
  assert.deepEqual(await page.locator('#ideaBody [data-requirement]').evaluateAll(cards=>cards.map(card=>[card.dataset.requirement,
    card.querySelector('h3').textContent,...Array.from(card.querySelectorAll('p'),p=>p.querySelector('button')?.title||p.textContent)])),[
    ['sql-private','The Orders API must use a private endpoint for SQL.','sql-private · constraint · mandatory','The API to SQL connection declares private-endpoint.',
      'Linked: connection api → db [0]'],
    ['audit-owner','Assign responsibility for reviewing order audit logs.','audit-owner · functional · mandatory','Record an agreed decision naming the responsible team.',
      'Context: decision sql-network (proposed)'],
    ['order-loss','Lose at most the agreed window of orders.','order-loss · quality · recommended · Business owner','Goal recovery-point: 15m','Source: Workshop notes, https://example.com/notes',
      'Context: question private-access (open)'],
    ['one-region','Host in one region.','one-region · constraint · optional']])
  // Coverage counts agreed mandatory requirements with a node, a connection or an agreed decision.
  const coverage=()=>page.locator('#ideaList [data-coverage]').evaluate(card=>[card.dataset.coverage,card.querySelector('b').textContent,...Array.from(card.querySelectorAll('p'),p=>p.textContent).slice(1)])
  assert.deepEqual(await coverage(),['1/2','Traced: 1/2 (50%)','Not traced: audit-owner'])
  assert.match(await page.locator('#ideaList [data-coverage] p').first().textContent(),/not that the design meets it\.$/)
  assert.deepEqual(await page.locator('#ideaList [data-orphans]').evaluate(card=>[card.dataset.orphans,...Array.from(card.querySelectorAll('dt,dd'),el=>el.textContent)]),
    ['1','sql-auth','Use managed identity from the API to SQL · agreed'])
  // A cited source stays text: nothing in a requirement can be followed or fetched.
  assert.equal(await page.locator('#ideaBody [data-requirement] a').count(),0)
  assert.deepEqual(await page.locator('#ideaList [data-unlinked] dt').allTextContents(),['recovery-time'])
  // The selection lasts while this diagram stays open.
  await page.keyboard.press('Escape')

  await view('requirements')
  await page.locator('#ideaBody [data-requirement=order-loss]').waitFor({state:'attached'})
  // A link names an ID. A label is reported as a broken link, never matched.
  spec.links.push({requirement:'order-loss',target:{node:'Orders database'}})
  await selectSpec(spec)
  await page.locator('#ideaList [data-diagnostic=missing-target]').waitFor()
  assert.deepEqual(await page.locator('#ideaList [data-diagnostic]').evaluateAll(cards=>cards.map(card=>[card.dataset.diagnostic,card.querySelector('b').textContent])),
    [['missing-target','/links/3/target']])
  assert.match(await page.locator('#ideaStatus.error').textContent(),/^1 broken link in Dated\.spec\.json\./)
  assert.deepEqual(await page.locator('#ideaBody [data-requirement=order-loss] [data-link]').evaluateAll(lines=>lines.map(line=>[line.dataset.link,line.querySelector('button')?.title||line.textContent])),
    [['Context','Context: question private-access (open)'],['Broken link','Broken link: node Orders database']])
  assert.equal((await coverage())[0],'1/2')
  // Linking audit-owner to an agreed decision completes coverage.
  spec.links.pop()
  spec.links[1].target={decision:'sql-auth'}
  await selectSpec(spec)
  await page.locator('#ideaList [data-coverage="2/2"]').waitFor()
  assert.deepEqual(await coverage(),['2/2','Traced: 2/2 (100%)'])
  assert.equal(await page.locator('#ideaList [data-diagnostic]').count(),0)
  assert.equal(await page.locator('#ideaStatus').textContent(),'Requirements: 4 · Agreed: 2 · Proposed: 1 · Retired: 1')
  assert.equal(await page.locator('#ideaBody [data-requirement=audit-owner] [data-link] button').getAttribute('title'),'Linked: decision sql-auth (agreed)')
  assert.deepEqual(await page.locator('#ideaList [data-orphans] dt').allTextContents(),['sql-network'])
  // With a companion selected, Changes names the requirements to review again and the summary lists them.
  const reviewAgain=async()=>{
    await go('review')
    await page.evaluate(()=>{
      for(const id of ['changes','questions','changes'])document.querySelector(`[data-review-tab=${id}]`).click()
    })

    await page.locator('#ideaStatus:text-matches("rchitecture changes since")').waitFor({state:'attached'})
    return page.locator('#ideaList [data-impact]').evaluateAll(cards=>cards.map(card=>[card.dataset.impact,card.querySelector('b').textContent,...Array.from(card.querySelectorAll('p'),p=>p.textContent)]))
  }
  const retype=async next=>{
    await page.keyboard.press('Escape')
    await split()
    await page.locator('#editor .cm-content').fill(next)
    await waitForReady()
    assert.equal(fs.readFileSync(join(dir,'Dated.azweave'),'utf8'),next)
  }
  await page.keyboard.press('Escape')
  assert.deepEqual(await reviewAgain(),[])
  let comparisons=0
  const countComparisons=r=>{if(r.url().endsWith('/api/compare'))comparisons++}
  page.on('request',countComparisons)
  await retype(dated.replace('protocol: TDS','protocol: TDS\n  connectivity: public').replace('recovery-point: "15m"','recovery-point: "5m"'))
  assert.deepEqual(await reviewAgain(),[
    ['dependency','audit-owner','api → db, which decision sql-auth is recorded on, changed.','decision sql-auth · dependency'],
    ['changed','sql-private','api → db: connectivity added (public).','connection api → db [0] · changed'],
    ['changed','order-loss','Recovery point: 15m → 5m.','goal recovery-point · changed']])
  assert.deepEqual(await page.locator('#ideaList h3').allTextContents(),['Requirements to review again (3)'])
  assert.deepEqual(await page.locator('#ideaList [data-change] b').allTextContents(),['Recovery point: 15m → 5m','api → db: connectivity added (public)'])
  await page.keyboard.press('Escape')
  const traced=fs.readFileSync(await (await downloadFile('md')).path(),'utf8')
  assert.match(traced,/\n## Requirements\n\n\| ID \| Requirement \| Status \| Priority \| Acceptance \| Goal \| Linked to \|\n.+\n\| sql-private \| .+ \| connection api → db \[0\] \|\n\| audit-owner \| .+ \| decision sql-auth \(agreed\) \|\n\| order-loss \| .+ \| recovery-point: 5m \| question private-access \(open, context only\) \|\n\nTraced: 2\/2 \(100%\)\. .+ not that the design meets it\.\n\n### Goals\n/)
  assert.doesNotMatch(traced,/one-region/)
  // A companion that cannot be read compares nothing and is left out of the summary.

  await view('requirements')
  await page.locator('#ideaBody [data-requirement]').first().waitFor()
  await selectSpec('{')
  await page.locator('#ideaList [data-diagnostic]').waitFor()
  await view('changes')
  await showCard('[data-impact=unread]')
  await page.locator('#ideaList [data-impact=unread] b:text-is("Dated.spec.json was not read")').waitFor()
  page.off('request',countComparisons)
  assert.equal(comparisons,2,'share pending comparisons but refresh when the companion changes')
  assert.equal(await page.locator('#ideaList [data-change]').count(),2)
  await page.keyboard.press('Escape')
  assert.doesNotMatch(fs.readFileSync(await (await downloadFile('md',/^The companion has 1 problem, so the summary lists no requirement from it\./)).path(),'utf8'),/\| ID \| Requirement \|/)
  await retype(dated)
  assert.deepEqual(await reviewAgain(),[])
  await view('requirements')
  await selectSpec(spec)
  await page.locator('#ideaList [data-coverage="2/2"]').waitFor()
  spec.requirements[0].priority='urgent'
  spec.requirements[2].goalRef='availability'
  await selectSpec(spec)
  await page.locator('#ideaList [data-diagnostic]').first().waitFor()
  assert.deepEqual(await page.locator('#ideaList [data-diagnostic]').evaluateAll(cards=>cards.map(card=>[card.dataset.diagnostic,card.querySelector('b').textContent])),
    [['invalid-field','/requirements/0/priority'],['broken-goal-ref','/requirements/2/goalRef']])
  assert.match(await page.locator('#ideaStatus.error').textContent(),/^2 problems in Dated\.spec\.json\./)
  // Nothing is traced from a companion that did not read cleanly.
  assert.equal(await page.locator('#ideaList [data-coverage],#ideaList [data-link],#ideaList [data-orphans]').count(),0)
  assert.deepEqual(await page.locator('#ideaBody [data-requirement]').evaluateAll(cards=>cards.map(card=>card.dataset.requirement)),['audit-owner','order-loss','one-region'])
  assert.match(await page.locator('#ideaBody [data-requirement=order-loss]').textContent(),/Goal availability is not declared in this file\./)
  assert.equal(await page.locator('#ideaList [data-checks],#ideaList [data-check]').count(),0)
  // Checks compare declared model fields under their requirement. This file declares no connectivity, so sql-path is unknown, never a pass.
  const checked=JSON.parse(fs.readFileSync(new URL('../examples/Orders API private.spec.json',import.meta.url),'utf8')),sqlEdge=checked.links[0].target
  checked.requirements.push({id:'sql-keys',statement:'Allow keys for SQL during the pilot.',kind:'assumption',priority:'optional',status:'proposed'},
    {id:'api-region',statement:'Host the API in the EU.',kind:'constraint',priority:'mandatory',status:'agreed',acceptance:'The API declares an EU region.',verification:'model'})
  checked.links.push({requirement:'sql-keys',target:sqlEdge})
  checked.checks.push({id:'sql-auth',requirement:'sql-private',target:sqlEdge,field:'authentication',op:'eq',expected:'managed-identity'},
    {id:'sql-key',requirement:'sql-keys',target:sqlEdge,field:'authentication',op:'in',expected:['key','sas']})
  await selectSpec(checked)
  await page.locator('#ideaList [data-checks]').waitFor()
  assert.match(await readiness.textContent(),/Review readiness: incomplete.*Default: 0 · Strict: 1.*sql-path: check-unknown.*api-region: check-required/)
  assert.equal(await page.locator('#ideaStatus').textContent(),'Requirements: 4 · Agreed: 3 · Proposed: 1 · Retired: 0')
  assert.deepEqual(await page.locator('#ideaList [data-checks]').evaluate(card=>[card.dataset.checks,card.querySelector('b').textContent,...Array.from(card.querySelectorAll('p'),p=>p.textContent).slice(1)]),
    ['3','Checks: 1 satisfied · 1 violated · 1 unknown','Not verified: sql-private, api-region'])
  assert.match(await page.locator('#ideaList [data-checks] p').first().textContent(),/^Declared model fields only: 3 checks were compared[\s\S]+not the deployed system, and unknown is not a pass\. Nothing was deployed, measured or certified as compliant\.$/)
  const checkLines=id=>page.locator(`#ideaBody [data-requirement=${id}] [data-check],#ideaBody [data-requirement=${id}] [data-check]+.fine`).evaluateAll(lines=>lines.map(line=>[line.dataset.check,line.textContent]))
  assert.deepEqual(await checkLines('sql-private'),[
    ['satisfied','Check sql-auth: satisfied · expected authentication managed-identity · observed managed-identity'],
    ['unknown','Check sql-path: unknown · expected connectivity private-endpoint · observed no value'],
    [undefined,'connection api → db [0] declares no connectivity.']])
  assert.deepEqual(await checkLines('sql-keys'),[
    ['violated','Check sql-key: violated · expected authentication one of key, sas · observed managed-identity · for information'],
    [undefined,'connection api → db [0] declares authentication managed-identity, not one of key, sas.']])
  assert.deepEqual(await checkLines('api-region'),[['missing-check','Requirement api-region is verified by model and has no check. Add at least one check that names it.']])
  assert.deepEqual(await checkLines('audit-owner'),[])
  assert.deepEqual(await coverage(),['1/3','Traced: 1/3 (33%)','Not traced: audit-owner, api-region'])
  assert.equal(await page.locator('#ideaList [data-diagnostic]').count(),0)
  // A check whose connection is not there is a broken reference beside its link, and it does not pass.
  checked.checks[0].target={edge:{...sqlEdge.edge,index:1}}
  checked.links.push({requirement:'sql-private',target:checked.checks[0].target})
  await selectSpec(checked)
  await page.locator('#ideaList [data-diagnostic]').first().waitFor()
  assert.deepEqual(await page.locator('#ideaList [data-diagnostic]').evaluateAll(cards=>cards.map(card=>[card.dataset.diagnostic,card.querySelector('b').textContent])),
    [['missing-target','/links/2/target'],['missing-target','/checks/0/target']])
  assert.deepEqual((await checkLines('sql-private')).map(([state])=>state),['satisfied','unknown',undefined])
  assert.match((await checkLines('sql-private'))[2][1],/^Broken reference\. api → db has 1 connection, so there is no index 1\./)
  // AW-52 G1: a prohibition is listed with the connections it found, and two checks of the companion that cannot both hold are one conflict naming both owners.
  const prohibited=JSON.parse(fs.readFileSync(new URL('../examples/Orders API private.spec.json',import.meta.url),'utf8'))
  prohibited.requirements[0].owner='Security team'
  prohibited.requirements.push({id:'sql-keys',statement:'Allow keys for SQL during the pilot.',kind:'constraint',priority:'recommended',status:'agreed',owner:'Finance'})
  prohibited.links.push({requirement:'sql-keys',target:sqlEdge})
  prohibited.checks=[{id:'no-callback',requirement:'sql-private',target:{edge:{src:'db',dst:'api'}},op:'absent'},
    {id:'no-identity',requirement:'sql-keys',target:{connections:'all'},field:'authentication',op:'none',expected:'managed-identity'},
    {id:'sql-auth',requirement:'sql-private',target:sqlEdge,field:'authentication',op:'eq',expected:'managed-identity'},
    {id:'sql-key',requirement:'sql-keys',target:sqlEdge,field:'authentication',op:'eq',expected:'key'}]
  await selectSpec(prohibited)
  await page.locator('#ideaList [data-conflict]').waitFor()
  assert.equal(await page.locator('#ideaStatus.error').textContent(),'Approval blocked · Conflicting checks: 1')
  assert.deepEqual(await page.locator('#ideaList [data-conflict]').evaluateAll(cards=>cards.map(card=>[card.querySelector('b').textContent,card.querySelector('p').textContent])),
    [['Approval blocked','Conflict: sql-auth, sql-key allow no common authentication on connection api → db [0]. Requirements sql-keys (Finance) and sql-private (Security team) cannot both hold. Review the constraints with their owners.']])
  assert.match(await readiness.textContent(),/Review readiness: incomplete.*sql-auth, sql-key: policy-conflict/)
  assert.equal(await page.locator('#ideaList [data-diagnostic]').count(),0)
  assert.deepEqual(await checkLines('sql-private'),[
    ['satisfied','Check no-callback: satisfied · expected no connection db → api · found none'],
    ['satisfied','Check sql-auth: satisfied · expected authentication managed-identity · observed managed-identity']])
  assert.deepEqual(await checkLines('sql-keys'),[
    ['violated','Check no-identity: violated · expected no connection with authentication managed-identity · found (api -> db)[0] · for information'],
    [undefined,'Requirement sql-keys (Finance) prohibits authentication managed-identity, and 1 connection declares it: (api -> db)[0].'],
    ['violated','Check sql-key: violated · expected authentication key · observed managed-identity · for information'],
    [undefined,'connection api → db [0] declares authentication managed-identity, not key.']])
  // A proposed requirement is not yet asked for: the same checks are information, not a conflict.
  prohibited.requirements.at(-1).status='proposed'
  await selectSpec(prohibited)
  await page.locator('#ideaList [data-checks]').waitFor()
  assert.equal(await page.locator('#ideaList [data-conflict]').count(),0)
  assert.doesNotMatch(await readiness.textContent(),/policy-conflict/)
  // An invalid operator is a problem in the file: nothing is evaluated from it.
  checked.checks[0].op='ne'
  await selectSpec(checked)
  await page.locator('#ideaList [data-diagnostic=invalid-operator]').waitFor()
  assert.match(await readiness.textContent(),/Review readiness: invalid.*Default: 2 · Strict: 2/)
  assert.equal(await page.locator('#ideaList [data-checks],#ideaList [data-check],#ideaList [data-coverage]').count(),0)
  await selectSpec(spec)
  await page.locator('#ideaList [data-diagnostic=broken-goal-ref]').waitFor()
  // Baseline: a draft names what blocks it. Once nothing does it is submitted, approved under a name and exported.
  const blockers=()=>page.locator('#ideaList [data-blocker]').evaluateAll(cards=>cards.map(card=>[card.dataset.blocker,card.querySelector('b').textContent]))
  const candidateFields=()=>page.locator('#ideaList [data-baseline]').evaluate(card=>Object.fromEntries(Array.from(card.querySelectorAll('dt'),dt=>[dt.textContent,dt.nextElementSibling.textContent])))
  const baselineView=async state=>{
    await view('baseline')
    await page.locator(`#ideaList [data-baseline=${state}]`).waitFor()
  }
  const evaluatedAt='2026-12-18T09:30:00Z',approvedAt='2026-12-18T10:00:00Z'
  await baselineView('draft')
  assert.equal(await page.locator('.deliveryState').textContent(),'Draft')
  assert.equal((await blockers()).length,3)
  // The clock is never read: the evaluation time is typed and set.
  await page.getByLabel('Evaluated at (UTC)').fill(evaluatedAt)
  await page.locator('#ideaList button:text-is("Set time")').click()
  await page.waitForFunction(()=>document.querySelectorAll('#ideaList [data-blocker]').length===2)
  assert.deepEqual(await blockers(),[['invalid-companion','/requirements/0/priority'],['invalid-companion','/requirements/2/goalRef']])
  assert.equal(await page.locator('#ideaList button:text-is("Submit for review"),#ideaList [data-review]').count(),0)
  // An agreed mandatory requirement without coverage blocks approval and is named.
  spec.requirements[0].priority='mandatory'
  spec.requirements[2].goalRef='recovery-point'
  spec.links[1].target={decision:'sql-network'}
  await selectSpec(spec)
  await page.locator('#ideaList [data-coverage="1/2"]').waitFor()
  await baselineView('draft')
  assert.deepEqual([await blockers(),await page.locator('.deliveryState').textContent()],[[['uncovered','audit-owner']],'Draft'])
  assert.match(await page.locator('#ideaList [data-blocker=uncovered] p').first().textContent(),/^Requirement audit-owner is agreed and mandatory, but no node, connection or agreed decision is linked to it\./)
  assert.match(await page.locator('#ideaList [data-baseline] p').filter({hasText:/^Scope:/}).textContent(),/^Scope: traceability only\. A baseline covers the declared design, not what is deployed\.$/)
  const blocked=await candidateFields()
  assert.deepEqual([blocked.Traced,blocked['Mandatory requirements'],blocked['Open questions']],['1/2 (50%)','2','capacity, private-access'])
  assert.equal(await page.locator('#ideaList button:text-is("Submit for review"),#ideaList [data-review]').count(),0)
  // Resolving it enables review.
  spec.links[1].target={decision:'sql-auth'}
  await selectSpec(spec)
  await page.locator('#ideaList [data-coverage="2/2"]').waitFor()
  await baselineView('draft')
  assert.deepEqual([await blockers(),await page.locator('.deliveryState').textContent()],[[],'Draft'])
  assert.notEqual((await candidateFields())['Design digest'],blocked['Design digest'])
  assert.equal(await page.locator('#ideaList [data-review]').count(),0)
  await page.locator('#ideaList button:text-is("Submit for review")').click()
  await page.locator('#ideaList [data-baseline=in-review] ~ [data-review]').waitFor()
  // Approval needs the reviewer's acceptance of each criterion, a name and a time.
  const approveBaseline=()=>page.locator('#ideaList button:text-is("Approve baseline")').click()
  await approveBaseline()
  await page.locator('#ideaList [data-blocker]').first().waitFor()
  assert.deepEqual(await blockers(),[['reviewer-required','reviewer'],['approval-time-required','approvedAt'],['acceptance-required','audit-owner'],['acceptance-required','sql-private']])
  assert.deepEqual(await page.locator('#ideaList [data-review] label:has([data-accept])').allTextContents(),[' audit-owner: Record an agreed decision naming the responsible team.',' sql-private: The API to SQL connection declares private-endpoint.'])
  for(const id of ['audit-owner','sql-private'])await page.locator(`#ideaList [data-accept=${id}]`).check()
  await page.getByLabel('Reviewer name').fill('A. Reviewer')
  await approveBaseline()
  await page.waitForFunction(()=>document.querySelectorAll('#ideaList [data-blocker]').length===1)
  assert.deepEqual(await blockers(),[['approval-time-required','approvedAt']])
  await page.getByLabel('Approved at (UTC)').fill(approvedAt)
  await approveBaseline()
  await page.locator('#ideaList [data-baseline=approved]').waitFor()
  assert.equal(await page.locator('.deliveryState').textContent(),'Approved')
  assert.match(await page.locator('.deliveryPage:visible').innerText(),/Approved by A. Reviewer · 2026-12-18T10:00:00.000Z/)
  const exportBaseline=async()=>{
    const done=page.waitForEvent('download')
    await page.locator('#ideaBody button:text-is("Export approved baseline")').click()
    const download=await done
    return [download.suggestedFilename(),fs.readFileSync(await download.path(),'utf8')]
  }
  const [firstName,firstText]=await exportBaseline(),first=JSON.parse(firstText)
  assert.equal(firstName,`Dated.baseline-${first.baselineDigest.slice(0,12)}.json`)
  assert.deepEqual([first.state,first.approval.reviewer,first.coverage.traced,first.supersedes,first.baselineDigest],['approved','A. Reviewer',2,null,(await candidateFields())['Baseline digest']])
  // The exported record verifies against its own digests, and is the one MCP builds from the same inputs, byte for byte.
  assert.deepEqual(readBaseline(firstText).problems,[])
  const baselineInputs=async text=>{
    const {shapes,edges,model}=await inspect(text,{format:'azweave'})
    return {source:text,model,inventory:{shapes,edges},companion:JSON.stringify(spec),evaluatedAt}
  }
  const signed=(inputs,previous)=>baselineText(approve(prepareBaseline(inputs,previous),{reviewer:'A. Reviewer',action:'approve',approvedAt,inputs,previous,
    acceptances:prepareBaseline(inputs,previous).requirements.acceptance}).record)
  const reviewed=await baselineInputs(dated)
  assert.equal(firstText,signed(reviewed))
  // Contract preview is inert, tied to an explicit export time, and separate
  // from download. Exercise both sources of an existing approval.
  const contractTime=page.getByLabel('Export as of (UTC)')
  const contractDownload=page.locator('#ideaList button:text-is("Download contract")')
  async function previewContract(state,time){
    await page.click('[data-deliver=contract]')
    await contractTime.fill(time)
    assert.equal(await contractDownload.count(),0)
    await page.locator(`#ideaList button:text-is("Preview ${state} contract")`).click()
    const preview=page.locator(`#ideaList [data-contract=${state}]`).locator('..')
    await preview.waitFor()
    assert.equal(await preview.locator('details').count(),7)
    assert.equal(await preview.locator('a,img').count(),0)
    const disclosures=(await preview.locator('p').allTextContents()).join(' ')
    assert.match(disclosures,/Owner: Business owner/)
    assert.match(disclosures,/Rationale: Removes stored database passwords/)
    assert.doesNotMatch(await preview.textContent(),/example\.com\/notes|example\.invalid/)
    const done=page.waitForEvent('download')
    await contractDownload.click()
    const downloaded=await done
    assert.ok(downloaded.suggestedFilename().includes(`.${state}.contract-`))
    const contract=JSON.parse(fs.readFileSync(await downloaded.path(),'utf8'))
    assert.equal(verifyContract(contract).manifest.state,state)
    assert.equal(await preview.locator('code').textContent(),`Contract SHA-256: ${verifyContract(contract).contractDigest}`)
    return contract
  }
  const approvedContract=await previewContract('approved',approvedAt)
  assert.deepEqual(approvedContract,await buildContract({...reviewed,baseline:first},{state:'approved',asOf:approvedAt}))
  await contractTime.fill(evaluatedAt)
  assert.equal(await contractDownload.count(),0)
  await page.locator('#ideaList button:text-is("Preview approved contract")').click()
  await page.locator('#ideaStatus:text-matches("at or after approval")').waitFor({state:"attached"})
  assert.equal(await contractDownload.count(),0)
  // A previous baseline is compared with the current design; a record edited after approval is refused.
  const selectBaseline=async text=>{
    await page.click('[data-deliver=compare]')
    await page.locator('#baselineFile').setInputFiles({name:'Dated.baseline.json',mimeType:'application/json',buffer:Buffer.from(text)})
  }
  await selectBaseline(signed({...reviewed,model:{...reviewed.model,catalog:'00000000'}}))
  const catalogNotice=page.locator('#ideaList [data-previous=approved] [data-catalog-change]')
  await catalogNotice.waitFor()
  assert.match(await catalogNotice.textContent(),/catalog changed \(00000000 → [a-f0-9]{8}\).*new approval/)
  await selectBaseline(firstText)
  await catalogNotice.waitFor({state:'detached'})
  await page.locator('#ideaList [data-previous=approved]').waitFor()
  assert.deepEqual(await previewContract('approved',approvedAt),approvedContract)
  await selectBaseline(firstText.replace('A. Reviewer','B. Reviewer'))
  await page.locator('#ideaList [data-previous=invalid]').waitFor()
  assert.deepEqual(await blockers(),[['invalid-predecessor','previous']])
  const earlier=signed(await baselineInputs(dated.replace('  identity: system-assigned\n',''))),since=verifyBaseline(earlier,reviewed)
  assert.ok(since.valid&&since.diff.summary.length)
  await selectBaseline(earlier)
  await page.locator('#ideaList [data-previous=approved]').waitFor()
  assert.deepEqual(await page.locator('#ideaList [data-previous] [data-change]').allTextContents(),since.diff.summary)
  assert.deepEqual(await blockers(),[])
  // Approving the successor names the baseline it supersedes. The earlier file is only read.
  await page.click('[data-deliver=approval]')
  await approveBaseline()
  await page.locator('#ideaList [data-previous=superseded]').waitFor({state:'attached'})
  const [,secondText]=await exportBaseline(),second=JSON.parse(secondText)
  assert.deepEqual([second.supersedes,second.predecessor.baselineDigest,second.diff.summary],[JSON.parse(earlier).baselineDigest,JSON.parse(earlier).baselineDigest,since.diff.summary])
  assert.equal(secondText,signed(reviewed,earlier))
  assert.deepEqual(readBaseline(earlier).problems,[])
  assert.equal((await previewContract('approved',approvedAt)).manifest.baselineDigest,second.baselineDigest)
  // The checks of the companion are evaluated for the candidate. This file declares no connectivity, so sql-path is unknown and blocks.
  spec.checks=[{id:'sql-auth',requirement:'sql-private',target:sqlEdge,field:'authentication',op:'eq',expected:'managed-identity'},
    {id:'sql-path',requirement:'sql-private',target:sqlEdge,field:'connectivity',op:'eq',expected:'private-endpoint'}]
  await selectSpec(spec)
  await page.locator('#ideaList [data-checks="2"]').waitFor()
  await baselineView('draft')
  assert.deepEqual([await blockers(),await page.locator('.deliveryState').textContent(),(await candidateFields()).Checks],[[['check-unknown','sql-path']],'Draft','1 satisfied · 0 violated · 1 unknown'])
  assert.match(await page.locator('#ideaList [data-baseline] p').filter({hasText:/^Scope:/}).textContent(),/^Scope: traceability and checks\. /)
  assert.equal(await page.locator('#ideaList button:text-is("Submit for review"),#ideaList [data-review]').count(),0)
  // Without the check that cannot be answered, the candidate is the one MCP prepares from the same inputs.
  spec.checks.pop()
  await selectSpec(spec)
  await page.locator('#ideaList [data-checks="1"]').waitFor()
  await baselineView('draft')
  const evaluated=await baselineInputs(dated),read=parseSpec(evaluated.companion,evaluated.model)
  const expected=prepareBaseline({...evaluated,parsed:read,checks:checkReport(read,evaluated.model,evaluated.inventory)},earlier)
  assert.deepEqual([await blockers(),(await candidateFields())['Candidate digest'],(await candidateFields()).Checks],[[],expected.candidateDigest,'1 satisfied · 0 violated · 0 unknown'])
  assert.deepEqual(expected.report.results.map(({id,outcome})=>[id,outcome]),[['sql-auth','satisfied']])
  // A model check cannot establish a recovery time. The evidence must match
  // this exact design, and the summary and baseline use their own explicit times.
  spec.requirements.push({id:'restore-time',statement:'Restore orders in one hour.',kind:'quality',priority:'mandatory',status:'agreed',
    acceptance:'A restore drill meets the recovery goal.',verification:'observation',goalRef:'recovery-time'})
  spec.links.push({requirement:'restore-time',target:{node:'db'}})
  await selectSpec(spec)
  await page.locator('[data-evidence=none]').waitFor()
  await baselineView('draft')
  assert.deepEqual(await blockers(),[['evidence-required','restore-time']])
  const missingProof=await candidateFields()
  const drill={id:'drill-1',requirement:'restore-time',designDigest:missingProof['Design digest'],method:'Restore drill',
    sourceRef:'https://example.invalid/<img src="never">',capturedAt:'2026-12-01T10:00:00Z',expiresAt:'2027-01-01T00:00:00Z',measuredMs:3600000}
  const selectProof=record=>page.locator('#evidenceFile').setInputFiles({name:'Dated.evidence.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({schemaVersion:1,records:[record]}))})
  await view('requirements')
  await selectProof({...drill,measuredMs:-1})
  await page.locator('[data-evidence-diagnostic=invalid-field]').waitFor()
  await selectProof(drill)
  await page.locator('[data-requirement=restore-time] p:text-matches("No evaluation time")').waitFor({state:'attached'})
  const asOfProof=async value=>{
    await page.getByLabel('As of (UTC)').fill(value)
    await page.locator('[data-evidence=selected] button:text-is("Set time")').click()
  }
  await asOfProof(drill.expiresAt)
  await page.locator('[data-evidence-ref=expired]').waitFor({state:'attached'})
  assert.match(await readiness.textContent(),/Default: 0 · Strict: 1.*restore-time: evidence-unknown/)
  assert.match(await page.locator('[data-observation=unknown]').textContent(),/user-supplied/)
  await baselineView('draft')
  const proven=await candidateFields()
  assert.deepEqual([await blockers(),proven['Evidence records'],proven['Design digest']],[[],'1',drill.designDigest])
  assert.notEqual(proven['Candidate digest'],missingProof['Candidate digest'])
  assert.match(proven.Observations,/1 satisfied · 0 violated · 0 unknown · user-supplied/)
  const draftContract=await previewContract('draft',drill.expiresAt)
  assert.match(verifyContract(draftContract).brief,/DRAFT[\s\S]+restore-time: unknown.*expired/)
  await view('requirements')
  await asOfProof(evaluatedAt)
  await page.locator('[data-evidence-ref=selected]').waitFor({state:'attached'})
  assert.match(await readiness.textContent(),/Review readiness: ready.*Default: 0 · Strict: 0/)
  assert.deepEqual(await readiness.locator('details p').allTextContents(),['model sql-auth: satisfied','observation restore-time: satisfied'])
  assert.match(await page.locator('[data-observation=satisfied]').textContent(),/expected at most 3600000 ms · observed 3600000 ms/)
  assert.ok((await page.locator('[data-evidence-ref=selected]').textContent()).includes(drill.sourceRef))
  assert.equal(await page.locator('[data-evidence-ref] :is(img,a)').count(),0)
  // Dated evidence for a requirement verified by review (G5): its dates are shown, never a
  // missing measurement, and past its expiry the requirement is unknown and blocks.
  const datedSpec=structuredClone(spec)
  datedSpec.requirements.push({id:'pen-test',statement:'A penetration test finds no public path to the database.',kind:'constraint',priority:'mandatory',status:'agreed',
    acceptance:'The penetration test report shows no public path.',verification:'review'})
  datedSpec.links.push({requirement:'pen-test',target:{node:'db'}})
  await selectSpec(datedSpec)
  const penTest=page.locator('[data-requirement=pen-test]')
  await penTest.waitFor({state:'attached'})
  const reviewedDigest=(await page.locator('[data-evidence=selected] .fine').textContent()).match(/[a-f0-9]{64}/)[0]
  assert.notEqual(reviewedDigest,drill.designDigest)
  const penRecord={id:'pen-test-1',requirement:'pen-test',designDigest:reviewedDigest,method:'Independent penetration test',sourceRef:'PT-2025-014'}
  const selectReports=(...records)=>page.locator('#evidenceFile').setInputFiles({name:'Dated.evidence.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({schemaVersion:1,records:[{...drill,designDigest:reviewedDigest},...records]}))})
  await selectReports({...penRecord,expiresAt:'2026-06-30T00:00:00Z'})
  await penTest.locator('[data-evidence-ref=expired]').waitFor({state:'attached'})
  assert.equal(await penTest.locator('[data-evidence-ref=expired]').textContent(),
    'Evidence pen-test-1 (user-supplied): expired · no capture time · expires 2026-06-30T00:00:00.000Z · method: Independent penetration test · reference: PT-2025-014')
  assert.equal(await penTest.locator('[data-observation]').textContent(),'Dated evidence (user-supplied): unknown')
  assert.equal(await penTest.getAttribute('data-verification'),'unknown')
  assert.match(await readiness.textContent(),/Review readiness: incomplete.*pen-test: evidence-unknown/)
  assert.doesNotMatch(await page.locator('#ideaBody').textContent(),/undefined|NaN/)
  assert.match(await page.locator('[data-observations]').textContent(),/Not verified: pen-test$/)
  await baselineView('draft')
  assert.deepEqual(await blockers(),[['evidence-unknown','pen-test']])
  await view('requirements')
  await selectReports({...penRecord,capturedAt:'2026-07-01T09:00:00Z',expiresAt:'2027-06-30T00:00:00Z'})
  await penTest.locator('[data-evidence-ref=selected]').waitFor({state:'attached'})
  assert.equal(await penTest.locator('[data-evidence-ref=selected]').textContent(),
    'Evidence pen-test-1 (user-supplied): selected · captured 2026-07-01T09:00:00.000Z · expires 2027-06-30T00:00:00.000Z · method: Independent penetration test · reference: PT-2025-014')
  assert.equal(await penTest.locator('[data-observation]').textContent(),'Dated evidence (user-supplied): current · the reviewer still accepts the criterion')
  assert.match(await readiness.textContent(),/Review readiness: ready/)
  // A record without dates never expires, and the measurement beside it is shown as before.
  await selectReports(penRecord)
  await penTest.locator('[data-evidence-ref=selected]:text-matches("no capture time · no expiry")').waitFor({state:'attached'})
  assert.match(await page.locator('[data-requirement=restore-time] [data-evidence-ref=selected]').textContent(),/selected · 3600000 ms · captured 2026-12-01T10:00:00\.000Z · expires 2027-01-01T00:00:00\.000Z · method: Restore drill/)
  assert.doesNotMatch(await page.locator('#ideaBody').textContent(),/undefined|NaN/)
  await selectSpec(spec)
  await selectProof(drill)
  await page.locator('[data-requirement=restore-time] [data-evidence-ref=selected]').waitFor({state:'attached'})
  await page.keyboard.press('Escape')
  const provenSummary=fs.readFileSync(await (await downloadFile('md')).path(),'utf8')
  assert.match(provenSummary,/Observations \(user-supplied\) as of 2026-12-18T09:30:00\.000Z:[\s\S]+`restore-time`: \*\*satisfied\*\*/)
  assert.doesNotMatch(provenSummary,/example\.invalid|Restore drill/)

  await view('requirements')
  await page.locator('[data-evidence=selected] button:text-is("Remove")').click()
  await page.locator('[data-evidence=none]').waitFor()
  await baselineView('draft')
  assert.deepEqual(await blockers(),[['evidence-required','restore-time']])
  // Multiple explicitly selected packs use the same candidate as the shared evaluator.
  const otherPolicy={...ordersPolicy,id:'pilot',source:'<img src="never">',rules:[{...ordersPolicy.rules[1],expected:'public'}]}
  const policyPin=pack=>({pack:pack.id,version:pack.version,digest:parsePolicy(pack).digest})
  const policySpec={...spec,requirements:spec.requirements.slice(0,-1),links:spec.links.slice(0,-1),
    policyBindings:[ordersPolicy,otherPolicy].map(pack=>({...policyPin(pack),id:pack.id,rule:'sql-private',requirement:'sql-private',target:sqlEdge})),
    exclusions:[{...policyPin(ordersPolicy),rule:'api-identity',rationale:'Reviewed separately.'}]}
  const choosePacks=(...packs)=>page.locator('#policyFiles').setInputFiles(packs.map(pack=>({
    name:pack.id+'.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(pack))})))
  await view('requirements')
  await selectSpec(policySpec)
  await page.locator('[data-diagnostic=missing-pack]').first().waitFor()
  await choosePacks(ordersPolicy,{...otherPolicy,source:'edited'})
  await page.locator('[data-diagnostic=digest-mismatch]').waitFor()
  assert.equal(await page.locator('[data-check]').count(),0)
  await choosePacks(otherPolicy,ordersPolicy)
  await page.locator('[data-conflict]').waitFor()
  assert.match(await readiness.textContent(),/Default: 1 · Strict: 1.*policy-conflict/)
  assert.equal(await page.locator('[data-pack]').count(),2)
  assert.equal(await page.locator('[data-pack] img').count(),0)
  assert.match(await page.locator('[data-excluded]').textContent(),/Reviewed separately/)
  assert.deepEqual(await page.locator('[data-check=unknown]').evaluateAll(lines=>lines.map(item=>item.textContent.split(' ')[1])),
    ['orders:sql-private:orders:','pilot:sql-private:pilot:'])
  await baselineView('draft')
  const policyCandidate=prepareBaseline({...evaluated,companion:JSON.stringify(policySpec),policies:[ordersPolicy,otherPolicy]},earlier)
  assert.deepEqual(await blockers(),policyCandidate.blockers.map(({code,id})=>[code,id]))
  assert.equal(policyCandidate.blockers[0].code,'policy-conflict')
  assert.equal((await candidateFields())['Candidate digest'],policyCandidate.candidateDigest)
  assert.ok((await page.locator('[data-pack=orders]').textContent()).includes(policyPin(ordersPolicy).digest))
  const exportedPolicies=verifyContract(await previewContract('draft',approvedAt))
  assert.equal(exportedPolicies.manifest.designDigest,policyCandidate.designDigest)
  assert.deepEqual(exportedPolicies.spec.exclusions,policySpec.exclusions)
  await page.keyboard.press('Escape')
  const policyMarkdown=fs.readFileSync(await (await downloadFile('md')).path(),'utf8')
  assert.ok(policyMarkdown.includes(policyCandidate.designDigest))
  assert.match(policyMarkdown,/Reviewed separately[\s\S]+Policy conflict[\s\S]+orders:sql-private:orders/)

  await view('requirements')
  await page.locator('button:text-is("Remove packs")').click()
  await page.locator('[data-diagnostic=missing-pack]').first().waitFor()
  await page.keyboard.press('Escape')
  assert.equal(fs.readFileSync(join(dir,'Dated.azweave'),'utf8'),dated)
  assert.deepEqual(fs.readdirSync(dir,{recursive:true}).filter(name=>/(spec|baseline|candidate).*\.json$/i.test(name)),[])
  await newDiagram()
  await page.locator('#starter').selectOption('azweave')
  await page.getByLabel('Diagram name').fill('Workshop')
  await page.getByRole('button',{name:'Create',exact:true}).click()
  await page.waitForFunction(()=>document.querySelector('#fileSwitch').dataset.filename==='Workshop.azweave')
  await waitForReady()
  assert.equal(await page.locator('#questionCount').isVisible(),false)
  // Review → question: Track question adds the record to Code, upgrades the 0.1 header and Undo removes both.
  const workshop=fs.readFileSync(join(dir,'Workshop.azweave'),'utf8')
  assert.match(workshop,/^# azweave: 0\.1\n/)
  await view('review')
  const finding=page.locator('#ideaList [data-finding=managed-sql]')
  await showCard('[data-finding=managed-sql]')
  const form=page.locator('#studioDialog .reviewForm')
  assert.deepEqual(await finding.locator('.reviewAction').allTextContents(),['Track question','Record decision'])
  await finding.getByRole('button',{name:'Track question'}).click()
  await form.getByRole('button',{name:'Add question'}).click()
  await page.locator('[data-question=managed-sql]').waitFor()
  await view('review')
  await showCard('[data-finding=managed-sql]')
  await finding.getByText('Tracked question · open').waitFor()
  assert.equal(await finding.locator('.reviewAction').count(),0)
  assert.equal(await page.locator('#ideaList [data-finding] .reviewAction:has-text("Track question")').count(),await page.locator('#ideaList [data-finding]').count()-1)
  assert.equal(await page.locator('#ideas').evaluate(el=>el.open),true)
  const question='questions: {\n  managed-sql: "Which database permissions does the managed identity need, and how will you verify them?" {\n    status: open\n    on: "api -> db"\n    rule: managed-sql\n  }\n}\n'
  assert.ok((await page.locator('#editor .cm-content').evaluate(el=>[...el.querySelectorAll('.cm-line')].map(line=>line.textContent).join('\n'))).includes(question))
  await page.keyboard.press('Escape')
  await waitForReady()
  await page.waitForFunction(()=>document.querySelector('#questionCount').textContent==='1')
  assert.equal(await page.locator('#questionCount').isVisible(),true)
  assert.equal(fs.readFileSync(join(dir,'Workshop.azweave'),'utf8'),workshop.replace('# azweave: 0.1','# azweave: 0.2').replace('}\n\napi:',`}\n\n${question}\napi:`))
  assert.equal(await page.locator('#drawing g.node[data-id]').count(),2)
  await page.locator('#undo').click()
  await waitForReady()
  await page.waitForFunction(()=>document.querySelector('#questionCount').hidden)
  assert.equal(fs.readFileSync(join(dir,'Workshop.azweave'),'utf8'),workshop)
  // Record decision opens a form prefilled from the finding; Cancel leaves Code alone.
  await view('review')
  await showCard('[data-finding=managed-sql]')
  await finding.getByRole('button',{name:'Record decision'}).click()
  assert.equal(await form.getByLabel('Decision title').inputValue(),'Review App Service authentication to SQL')
  await form.getByRole('button',{name:'Cancel'}).click()
  await finding.getByRole('button',{name:'Record decision'}).click()
  await form.getByLabel('Decision title').fill('Use managed identity from the API to SQL')
  await form.getByRole('button',{name:'Save decision'}).click()
  await page.locator('[data-decision=managed-sql]').waitFor()
  await view('review')
  await showCard('[data-finding=managed-sql]')
  await finding.getByText('Tracked decision · proposed').waitFor()
  await page.keyboard.press('Escape')
  await waitForReady()
  assert.ok(fs.readFileSync(join(dir,'Workshop.azweave'),'utf8').includes('decisions: {\n  managed-sql: "Use managed identity from the API to SQL" {\n    status: proposed\n    on: "api -> db"\n    rule: managed-sql\n  }\n}\n'))
  await page.locator('#undo').click()
  await waitForReady()
  assert.equal(fs.readFileSync(join(dir,'Workshop.azweave'),'utf8'),workshop)
  await go('explore')
  await page.locator('#perspective').selectOption('security')
  await page.locator('#saveViewSvg:enabled').waitFor()
  const viewDownload=page.waitForEvent('download')
  await page.locator('#saveViewSvg').click()
  const viewText=fs.readFileSync(await (await viewDownload).path(),'utf8')
  assert.match(viewText,/Security view/)
  assert.doesNotMatch(viewText,/recovery-time|# azweave/)
  const pngView=page.waitForEvent('download',{timeout:pngTimeout})
  await page.locator('#saveViewPng').click({timeout:pngTimeout})
  assert.equal(fs.readFileSync(await (await pngView).path()).subarray(1,4).toString(),'PNG')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('#drawing g.node[data-id]').count(),2)

  await view('model')
  await page.locator('#ideaList dd:text-is("managed-identity")').waitFor()
  // A companion belongs to the diagram it was selected for.
  await view('requirements')
  await page.locator('#ideaBody b:text-is("No companion selected")').waitFor()
  // Compare two explicitly selected files even with no companion. Links must
  // resolve in the contract, independent of the open Workshop source.
  {
    const before=fs.readFileSync(join(dir,'Workshop.azweave'),'utf8'),files=fs.readdirSync(dir,{recursive:true})
    const fixture=ext=>fs.readFileSync(new URL(`../examples/drift/orders.${ext}`,import.meta.url),'utf8')
    const inputs={...await baselineInputs(fixture('azweave')),companion:fixture('spec.json')}
    const baseline=JSON.parse(signed(inputs))
    const contract=await buildContract({...inputs,baseline},{state:'approved',asOf:approvedAt})
    await baselineView('draft')
    await page.click('[data-deliver=implementation]')
    const choose=(label,text)=>page.getByLabel(label).setInputFiles({name:'local.json',mimeType:'application/json',buffer:Buffer.from(text)})
    const compare=()=>page.getByRole('button',{name:'Compare implementation',exact:true}).click()
    await choose('Approved contract JSON',JSON.stringify(contract))
    await choose('Implementation snapshot JSON',fixture('observed.json'))
    await page.getByLabel('Approved baseline digest').fill(baseline.baselineDigest)
    await page.getByLabel('Expected contract digest').fill(verifyContract(contract).contractDigest)
    await page.getByLabel('Expected environment').fill('other')
    await page.getByLabel('Compare as of (UTC)').fill(approvedAt)
    await page.getByLabel('Maximum snapshot age (ms)').fill('0')
    await compare()
    await page.locator('#ideaList [role=alert]:text-matches("environment mismatch")').waitFor()
    await page.getByLabel('Expected environment').fill('pilot')
    await compare()
    await page.locator('[data-implementation=observed]').waitFor()
    const region=page.locator('[data-comparison=different]').filter({hasText:'api · region'})
    assert.match(await region.textContent(),/Intended: westeurope · Observed: eastus/)
    await region.getByRole('link',{name:'Requirement orders-region'}).click()
    assert.match(await page.locator('#ideaList :focus').textContent(),/Host the Orders API in West Europe/)
    await region.getByRole('link',{name:'Decision pilot-site'}).click()
    assert.match(await page.locator('#ideaList :focus').textContent(),/Use West Europe for the pilot/)
    await choose('Implementation snapshot JSON',fixture('iac.json'))
    assert.equal(await page.locator('[data-implementation]').count(),0)
    await compare()
    await page.locator('[data-implementation=iac]').waitFor()
    assert.equal(await page.locator('[data-comparison=matched]').count(),2)
    await page.getByLabel('Compare as of (UTC)').fill('2026-12-18T10:00:01Z')
    assert.equal(await page.locator('[data-comparison]').count(),0)
    await compare()
    await page.locator('#ideaList p:text-matches("Stale snapshot")').waitFor()
    assert.equal(await page.locator('[data-comparison=unknown]').count(),2)
    assert.deepEqual(fs.readdirSync(dir,{recursive:true}),files)
    assert.equal(fs.readFileSync(join(dir,'Workshop.azweave'),'utf8'),before)
  }
  // Import an unrelated local contract without a companion. File contents
  // stay in the browser and every download is exactly the previewed text.
  await baselineView('draft')
  await page.click('[data-deliver=kit]')
  const kit=page.locator('#ideaList b:text-is("GitHub Spec Kit")').locator('..')
  const pickKit=(label,value)=>kit.getByLabel(label).setInputFiles({name:'input.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))})
  const importKit=value=>pickKit('Implementation contract JSON',value)
  const previewKit=()=>kit.getByText('Preview Spec Kit context',{exact:true}).click()
  const beforeKit=fs.readdirSync(dir,{recursive:true})
  const expectedKit=prepareSpecKitContext(approvedContract)
  const previousMapping=JSON.parse(expectedKit.entries.at(-1).text)
  previousMapping.requirements[0].tasks.push('<img src="never">','[task](https://example.invalid)')
  await importKit(approvedContract)
  await pickKit('Previous mapping.json',previousMapping)
  const pinKit=kit.getByLabel('Expected contract SHA-256')
  await pinKit.fill(expectedKit.contractDigest)
  await kit.getByLabel('Expected baseline SHA-256').fill(first.baselineDigest)
  await previewKit()
  await kit.locator('[data-spec-kit=approved]').waitFor()
  assert.deepEqual(await kit.locator('code').allTextContents(),[`Contract SHA-256: ${expectedKit.contractDigest}`,`Baseline SHA-256: ${first.baselineDigest}`])
  assert.equal(await kit.locator('a,img').count(),0)
  const mapped=prepareSpecKitContext(approvedContract,{previousMapping})
  assert.deepEqual(await kit.locator('pre').allTextContents(),mapped.entries.map(e=>e.text))
  for(const {path,text} of mapped.entries){
    const done=page.waitForEvent('download')
    await kit.getByText('Download '+path,{exact:true}).click()
    const downloaded=await done
    assert.equal(downloaded.suggestedFilename(),path)
    assert.equal(fs.readFileSync(await downloaded.path(),'utf8'),text)
  }
  await pinKit.fill('0'.repeat(64))
  assert.equal(await kit.locator('pre').count(),0)
  await previewKit()
  await kit.getByRole('alert').filter({hasText:'contract digest mismatch'}).waitFor()
  await pinKit.fill('')
  await kit.getByLabel('Expected baseline SHA-256').fill('')
  await kit.getByText('Clear previous mapping',{exact:true}).click()
  await importKit(draftContract)
  await previewKit()
  await kit.locator('[data-spec-kit=draft]').waitFor()
  assert.deepEqual(await kit.locator('pre').allTextContents(),prepareSpecKitContext(draftContract).entries.map(e=>e.text))
  const badKit=structuredClone(approvedContract)
  badKit.entries[0].text+=' '
  await importKit(badKit)
  assert.equal(await kit.locator('pre').count(),0)
  await previewKit()
  await kit.getByRole('alert').filter({hasText:'hash mismatch'}).waitFor()
  assert.equal(await kit.getByText(/^Download /).count(),0)
  assert.deepEqual(fs.readdirSync(dir,{recursive:true}),beforeKit)
  await page.keyboard.press('Escape')
  // Changes compares the buffer with the text the file had when it was opened.
  const changeLines=async()=>{

    await view('changes')
    await page.locator('#ideaStatus:text-matches("rchitecture changes since")').waitFor({state:'attached'})
    const shown=[await page.locator('#ideaStatus').textContent(),...await page.locator('#ideaList [data-change] b').allTextContents()]
    await page.keyboard.press('Escape')
    return shown
  }
  const workshopFile=join(dir,'Workshop.azweave'),workshopSource=fs.readFileSync(workshopFile,'utf8')
  const replaceSource=async edit=>{
    const next=edit(fs.readFileSync(workshopFile,'utf8'))
    await split()
    await page.locator('#editor .cm-content').fill(next)
    await waitForReady()
    assert.equal(fs.readFileSync(workshopFile,'utf8'),next)
  }
  const unchanged='No architecture changes since this file was opened.'
  assert.deepEqual(await changeLines(),[unchanged])
  await replaceSource(text=>text+'\n# @azweave {"version":1,"positions":{"api":[40,200],"db":[400,20]}}\n')
  assert.deepEqual(await changeLines(),[unchanged])
  await replaceSource(text=>text.replace('recovery-point: "15m"','recovery-point: "5m"').replace('protocol: TDS','protocol: TDS\n  connectivity: private'))
  assert.deepEqual(await changeLines(),['Architecture changes since this file was opened: 2','Recovery point: 15m → 5m','api → db: connectivity added (private)'])
  await replaceSource(()=>workshopSource)
  assert.deepEqual(await changeLines(),[unchanged])
  await editing()
  await page.locator('#drawing [data-id="api"] image').click()
  await page.keyboard.press('Control+d')
  await page.waitForSelector('#drawing [data-id="api_copy"]')
  await waitForReady()
  await page.reload()
  await waitForReady()
  const downloadText=async format=>fs.readFileSync(await (await downloadFile(format)).path(),'utf8')
  const model=JSON.parse(await downloadText('json'))
  assert.equal(model.services.find(s=>s.id==='api_copy').identity,'system-assigned')
  assert.equal(model.requirements['recovery-point'],'15m')
  const raw=await downloadText('azweave')
  assert.match(raw,/authentication: managed-identity/)
  const projected=await downloadText('d2')
  assert.doesNotMatch(projected,/authentication:|service:|requirements:/)
  const compiled=await page.request.post(base+'/api/d2',{data:{text:projected,check:true}})
  assert.equal((await compiled.json()).shapes.length,3)
  await page.locator('#file').setInputFiles({name:'Workshop.azweave',mimeType:'text/plain',buffer:Buffer.from(raw)})
  await page.locator('dialog[open] form button.primary:text-is("Import")').click()
  await page.waitForFunction(()=>document.querySelector('#fileSwitch').dataset.filename==='Workshop 2.azweave')
  await waitForReady()
  assert.deepEqual(JSON.parse(await downloadText('json')),model)
  await tools()
  await page.locator('#rename').click()
  await page.getByLabel('Diagram name').fill('Renamed')
  await page.locator('dialog[open] form button.primary:text-is("Rename")').click()
  await page.waitForFunction(()=>document.querySelector('#fileSwitch').dataset.filename==='Renamed.azweave')
  assert.equal(fs.readFileSync(join(dir,'Renamed.azweave'),'utf8'),raw)
  await waitForReady()
  await split()
  await page.locator('#treeTab').click()
  await page.getByLabel('Search outline').fill('api_copy')
  assert.equal(await page.locator('#tree .leaf:visible').count(),1)
  await page.locator('#tree .leaf:visible').click()
  await page.locator('#codeTab').click()
  await split()
  await page.locator('#d2Layout').selectOption('compare')
  await page.locator('#layoutCards button:enabled').first().waitFor()
  assert.equal(await page.locator('#layoutCards img').count(),7)
  await page.locator('#layoutCards img').first().evaluate(img=>img.decode())
  await page.locator('#layoutCards button').first().click()
  await page.waitForFunction(()=>document.querySelector('#layoutBadge').textContent!=='AzWeave · Manual')
  await waitForReady()
  assert.deepEqual(JSON.parse(await downloadText('json')),model)
  await page.locator('#undo').click()
  await waitForReady()
  assert.equal(await downloadText('azweave'),raw)
  const dense=Array.from({length:30},(_,i)=>`node${i}: "Component ${i} with a longer description"`).join('\n')
  await page.locator('#file').setInputFiles({name:'Dense.d2',mimeType:'text/plain',buffer:Buffer.from('# @layout elk\ndirection: right\n'+dense)})
  await page.locator('dialog[open] form button.primary:text-is("Import")').click()
  await page.waitForFunction(()=>document.querySelector('#fileSwitch').dataset.filename==='Dense.d2')
  await waitForReady()
  const comparison=page.waitForResponse(r=>r.url().endsWith('/api/compareLayout'))
  await split()
  await page.locator('#d2Layout').selectOption('compare')
  await page.getByText('Also compare TALA (slower)').waitFor()
  assert.equal(await page.locator('#layoutCards button:enabled').count(),4)
  // Hold just the optional request until another file has rendered. Reuse a
  // valid matching graph as the late response without depending on TALA.
  const lateGraph=await (await comparison).json()
  let held
  await page.route('**/api/compareLayout',route=>{held=route},{times:1})
  const optional=page.waitForRequest(r=>r.url().endsWith('/api/compareLayout'))
  await page.getByText('Also compare TALA (slower)').click()
  assert.match((await optional).postDataJSON().text,/# @layout tala/)
  await page.keyboard.press('Escape')
  await go('explore')
  await page.locator('#exploreCanvas svg').first().waitFor()
  await page.keyboard.press('Escape')
  assert.equal(await downloadText('d2'),'# @layout elk\ndirection: right\n'+dense)
  const parallel='# @layout elk\na -> b: first\na -> b: second\nb -> c: downstream\n# @azweave '+
    JSON.stringify({version:1,positions:{a:[0,0],b:[400,0],c:[400,300]}})
  await page.locator('#file').setInputFiles({name:'Parallel.d2',mimeType:'text/plain',buffer:Buffer.from(parallel)})
  await page.locator('dialog[open] form button.primary:text-is("Import")').click()
  await page.waitForFunction(()=>document.querySelector('#fileSwitch').dataset.filename==='Parallel.d2')
  await waitForReady()
  const delivered=page.waitForResponse(r=>r.url().endsWith('/api/compareLayout'))
  await held.fulfill({json:lateGraph})
  await (await delivered).finished()
  assert.equal(await page.locator('#layoutCards img').count(),0)
  assert.equal(await downloadText('d2'),parallel)
  const geometry=(root)=>page.evaluate(root=>{
    const svg=root.startsWith('<')?new DOMParser().parseFromString(root,'image/svg+xml'):document.querySelector(root)
    return [...svg.querySelectorAll('path.connection,rect.edge-label-wash,rect.edge-label-wash + text,mask rect[fill="black"]')]
      .map(el=>[el.textContent,el.getAttribute('d'),el.getAttribute('transform')])
  },root)
  const initialRoutes=await geometry('#drawing')
  await go('explore')
  if(!await page.locator('#geometryDetails').evaluate(el=>el.open))await page.locator('#geometryDetails summary').first().click()
  await page.getByRole('button',{name:'Improve connectors'}).click()
  await page.getByRole('button',{name:'Apply to preview'}).waitFor()
  const improved=await geometry('#exploreCanvas')
  assert.ok(improved.some(([text,,shift])=>text==='first'&&shift))
  await page.locator('#explorePlus').click()
  assert.deepEqual(await geometry('#exploreCanvas'),improved)
  await page.getByRole('button',{name:'Apply to preview'}).click()
  assert.deepEqual(await geometry('#drawing'),improved)
  assert.deepEqual(await geometry(await downloadText('svg')),improved)
  const embedded=(await downloadText('html')).match(/id="viewerGraph">([^<]+)<\/script>/)
  assert.deepEqual(await geometry(JSON.parse(embedded[1]).svg),improved)
  assert.equal(await downloadText('d2'),parallel)
  await go('explore')
  await page.getByRole('button',{name:'Restore original preview'}).click()
  await page.locator('#geometryDetails summary').first().click()
  await page.keyboard.press('Escape')
  assert.deepEqual(await geometry('#drawing'),initialRoutes)
  // A slow TALA layout: ELK shows first, and TALA replaces it once it is ready
  // and no dialog is open. The source is never touched.
  const slow='# @layout tala\nslow -> later: Arranged later'
  let releaseTala
  await page.route('**/api/d2',async route=>{
    const body=route.request().postDataJSON()
    if(body.text!==slow)return route.fallback()
    if(!body.wait){
      const interim=await (await route.fetch({postData:JSON.stringify({...body,text:slow.replace('tala','elk')})})).json()
      return route.fulfill({json:{...interim,pending:true,warnings:[{message:'TALA is still arranging this diagram.'}]}})
    }
    await new Promise(resolve=>{releaseTala=resolve})
    await route.fulfill({response:await route.fetch({postData:JSON.stringify({...body,wait:undefined})})})
  })
  await page.locator('#file').setInputFiles({name:'Slow.d2',mimeType:'text/plain',buffer:Buffer.from(slow)})
  await page.locator('dialog[open] form button.primary:text-is("Import")').click()
  await page.waitForFunction(()=>document.querySelector('#fileSwitch').dataset.filename==='Slow.d2')
  await waitForReady()
  assert.equal(await page.locator('#layoutBadge').textContent(),'D2 · ELK')
  assert.match(await page.locator('#notice').textContent(),/TALA is still arranging/)
  while(!releaseTala)await page.waitForTimeout(20)
  await go('explore')
  await page.locator('#exploreCanvas svg').first().waitFor()
  const arranged=page.waitForResponse(r=>r.url().endsWith('/api/d2')&&r.request().postDataJSON().wait===true)
  releaseTala()
  await (await arranged).finished()
  await page.waitForTimeout(400)
  assert.equal(await page.locator('#layoutBadge').textContent(),'D2 · ELK')
  await go('design')
  await page.waitForFunction(()=>document.querySelector('#layoutBadge').textContent==='D2 · TALA')
  assert.equal(await page.locator('#notice').isHidden(),true)
  assert.equal(await page.locator('#drawing g.node[data-id]').count(),2)
  assert.equal(fs.readFileSync(join(dir,'Slow.d2'),'utf8'),slow)
  await page.unroute('**/api/d2')
  // Client → API → database with long captions. Dagre draws the first call as
  // a straight cubic through the group title; ELK leaves no room to avoid it.
  const flow=layout=>`# @layout ${layout}\ndirection: down\nclient: Client application\nazure: Azure subscription {\n  api: Orders API\n`+
    '  db: Orders database\n  api -> db: Parameterised SQL query over a private endpoint\n  api -> api: Retry with backoff\n}\n'+
    'client -> azure.api: HTTPS request with a bearer token and a long caption\n'
  async function openFlow(name,text){
    await page.locator('#file').setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from(text)})
    await page.locator('dialog[open] form button.primary:text-is("Import")').click()
    await page.waitForFunction(n=>document.querySelector('#fileSwitch').dataset.filename===n,name)
    await waitForReady()
  }
  async function openChecks(){
    await go('explore')
    await page.locator('#saveViewSvg:enabled').waitFor()
    if(!await page.locator('#geometryDetails').evaluate(el=>el.open))await page.locator('#geometryDetails summary').first().click()
    await page.locator('#geometryDetails p').first().waitFor()
  }
  const conflicts=()=>page.locator('#geometryDetails p').first().textContent()
  const improve=async()=>{
    await page.getByRole('button',{name:'Improve connectors'}).click()
    await page.getByRole('button',{name:'Apply to preview'}).waitFor()
  }
  // Measured without the collision module: sample each drawn line on screen
  // against every other text box and every node it doesn't connect.
  const intrusions=()=>page.locator('#exploreCanvas svg').first().evaluate(svg=>{
    const found=new Set(),nodes=[...svg.querySelectorAll('g.node[data-id]')]
    for(const edge of svg.d2.edges){
      const path=edge.group.querySelector('path.connection'),matrix=path.getScreenCTM(),length=path.getTotalLength()
      const own=[...edge.group.querySelectorAll('text')]
      const boxes=[...[...svg.querySelectorAll('text')].filter(t=>!own.includes(t)).map(t=>[t.textContent,t.getBoundingClientRect()]),
        ...nodes.filter(n=>![edge.src,edge.dst].includes(n.dataset.id)).map(n=>[n.dataset.id,n.getBoundingClientRect()])]
      for(let at=0;at<=length;at+=2){
        const p=path.getPointAtLength(at).matrixTransform(matrix)
        for(const [name,r] of boxes)if(p.x>r.left&&p.x<r.right&&p.y>r.top&&p.y<r.bottom)found.add(`${edge.id} / ${name}`)
      }
    }
    return [...found]
  })
  const anchors=()=>page.locator('#exploreCanvas svg').first().evaluate(svg=>svg.d2.edges.map(edge=>{
    const path=edge.group.querySelector('path.connection'),a=path.getPointAtLength(0),b=path.getPointAtLength(path.getTotalLength())
    return [edge.id,[a.x,a.y,b.x,b.y].map(n=>Math.round(n*100)/100),path.getAttribute('marker-start'),path.getAttribute('marker-end'),
      [...edge.group.querySelectorAll('text')].map(t=>t.textContent)]
  }))
  const previewPng=async()=>fs.readFileSync(await (await downloadFile('png')).path())
  const firstCall='(client -> azure.api)[0] / Azure subscription'
  await openFlow('Flow.d2',flow('dagre'))
  const plainPng=await previewPng()
  assert.deepEqual(await previewPng(),plainPng)
  await openChecks()
  assert.match(await conflicts(),/^1 potential conflicts/)
  assert.deepEqual(await intrusions(),[firstCall])
  const anchored=await anchors()
  assert.equal(anchored.length,3)
  const improveStart=Date.now()
  await improve()
  console.log(`Flow.d2: Improve connectors ${Date.now()-improveStart} ms`)
  assert.match(await conflicts(),/^1 → 0 potential conflicts/)
  assert.deepEqual(await intrusions(),[])
  assert.deepEqual(await anchors(),anchored)
  const flowRoutes=await geometry('#exploreCanvas')
  await page.locator('#explorePlus').click()
  assert.deepEqual(await intrusions(),[])
  assert.deepEqual(await geometry('#exploreCanvas'),flowRoutes)
  await page.getByRole('button',{name:'Restore routes'}).click()
  await improve()
  assert.deepEqual(await geometry('#exploreCanvas'),flowRoutes)
  const viewPng=page.waitForEvent('download',{timeout:pngTimeout})
  await page.locator('#saveViewPng').click({timeout:pngTimeout})
  assert.equal(fs.readFileSync(await (await viewPng).path()).subarray(1,4).toString(),'PNG')
  await page.getByRole('button',{name:'Apply to preview'}).click()
  assert.deepEqual(await geometry('#drawing'),flowRoutes)
  const improvedPng=await previewPng()
  assert.equal(improvedPng.subarray(1,4).toString(),'PNG')
  assert.notDeepEqual(improvedPng,plainPng)
  assert.equal(await downloadText('d2'),flow('dagre'))
  await openFlow('Tight.d2',flow('elk'))
  await openChecks()
  assert.deepEqual(await intrusions(),[firstCall])
  const tight=await anchors()
  await improve()
  assert.match(await conflicts(),/^2 → 1 potential conflicts/)
  assert.deepEqual(await intrusions(),[firstCall])
  assert.deepEqual(await anchors(),tight)
  await page.getByRole('button',{name:'Line near label: HTTPS request with a bearer token and a long caption / Azure subscription'}).click()
  assert.match(await page.locator('#exploreCanvas .located').textContent(),/HTTPS request with a bearer token/)
  const tightRoutes=await geometry('#exploreCanvas')
  assert.ok(tightRoutes.some(([text,,shift])=>text==='Retry with backoff'&&shift))
  await page.getByRole('button',{name:'Apply to preview'}).click()
  assert.deepEqual(await geometry('#drawing'),tightRoutes)
  // A drag is an edit: routes come from the new graph and conflicts are measured again.
  await editing()
  const moving=await page.locator('#drawing [data-id="azure.db"]').boundingBox()
  await page.mouse.move(moving.x+moving.width/2,moving.y+moving.height/2)
  await page.mouse.down()
  await page.mouse.move(moving.x+moving.width/2+90,moving.y+moving.height/2+12,{steps:6})
  await page.mouse.up()
  await page.waitForFunction(()=>document.querySelector('#layoutBadge').textContent==='D2 · Manual')
  await waitForReady()
  await page.locator('button[data-tool=pan]').click()
  const dragged=await geometry('#drawing')
  assert.ok(dragged.every(([,,shift])=>!shift))
  assert.notDeepEqual(dragged,tightRoutes)
  await openChecks()
  assert.match(await conflicts(),/^\d+ potential conflicts/)
  assert.equal(await page.getByRole('button',{name:'Restore original preview'}).count(),0)
  assert.equal((await anchors()).length,3)
  await page.locator('#geometryDetails summary').first().click()
  await page.keyboard.press('Escape')
  await page.setViewportSize({width:1440,height:900})
  async function loadWorkshop(name,text){
    await page.locator('#file').setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from(text)})
    const start=Date.now()
    await page.locator('dialog[open] form button.primary:text-is("Import")').click()
    await page.waitForFunction(n=>document.querySelector('#fileSwitch').dataset.filename===n,name)
    await waitForReady()
    console.log(`${name}: import through first preview ${Date.now()-start} ms`)
  }
  // The Model and Review panels use the same 0.2 declarations. Tracking a
  // service or connection question copies the service or caller's owner.
  {
    const name='Performance and access.azweave'
    const text=`# azweave: 0.2
# @layout elk
requirements: {latency: 200ms; throughput: 500/s}
zone: {
  boundary: subscription
  owner: Platform
  api: API {service: azure.app-service; owner: "App team"; environment: prod; tier: "Premium v3"}
  db: DB {service: azure.sql-database; owner: Storage}
  api -> db: Read {data: confidential; encryption: "TLS 1.2"; connectivity: public}
}`
    await loadWorkshop(name,text)
    await view('review')
    const rule=id=>page.locator(`#ideaList [data-finding="${id}"]`)
    await showCard('[data-finding=capacity]')
    assert.equal(await rule('capacity').locator('p').first().textContent(),'How was 500/s at 200ms validated?')
    assert.match(await rule('landing-zone').textContent(),/zone: Platform/)
    assert.match(await rule('sensitive-public').textContent(),/confidential data between zone\.api and zone\.db/)
    await view('model')
    const properties=await page.locator('#ideaList dl').evaluateAll(tables=>Object.fromEntries(tables.map(dl=>[
      dl.previousElementSibling.textContent,Object.fromEntries(Array.from(dl.querySelectorAll('dt'),dt=>[dt.textContent,dt.nextElementSibling.textContent]))
    ])))
    assert.deepEqual(properties['Workload requirements'],{latency:'200ms',throughput:'500/s'})
    assert.equal(properties['Boundary · zone'].owner,'Platform')
    const api=properties['Service · zone.api'],edge=properties['Connection · zone.api → zone.db']
    assert.deepEqual([api.owner,api.environment,api.tier,edge.data,edge.encryption],['App team','prod','Premium v3','confidential','TLS 1.2'])
    await view('review')
    for(const id of ['capacity','sensitive-public']){
      await showCard('[data-finding="'+id+'"]')
      await rule(id).getByRole('button',{name:'Track question'}).click()
      await form.getByRole('button',{name:'Add question'}).click()
      await page.locator('[data-question="'+id+'"]').waitFor()
      await view('review')
      await showCard('[data-finding="'+id+'"]')
      await rule(id).getByText('Tracked question · open').waitFor()
    }
    await view('questions')
    for(const [id,target] of [['capacity','zone.api'],['sensitive-public','zone.api → zone.db']]){
      const card=page.locator(`#ideaList [data-question="${id}"]`)
      assert.match(await card.locator('.fine').textContent(),/^App team · /)
      assert.equal(await card.locator('.locateTarget').getAttribute('title'),target)
    }
    await page.keyboard.press('Escape')
    await waitForReady()
    assert.equal(fs.readFileSync(join(dir,name),'utf8').match(/owner: "App team"/g).length,3)
  }
  // Moving a component in the editor carries both kinds of inline target.
  {
    const name='Move records.azweave'
    const text=`# azweave: 0.2
# @layout elk
decisions: {store: "Keep db" {status: agreed; on: db}}
questions: {path: "Use db?" {on: "api -> db"}}
cloud: {api: API {service: azure.app-service}}
db: DB {service: azure.sql-database}
api -> db: Read`
    await loadWorkshop(name,text)
    const companion=join(dir,name+'.docs.json')
    const notes=()=>JSON.parse(fs.readFileSync(companion,'utf8')).items[0]
    fs.writeFileSync(companion,JSON.stringify({version:1,items:[
      {id:'retention',kind:'markdown',title:'Retention',content:'Private note',target:{node:'db'}}
    ]}))
    await editing()
    await page.locator('#groupBtn').click()
    await page.locator('#groupTarget').selectOption('cloud')
    await page.locator('#groupMembers input[value="db"]').check()
    await page.locator('#applyGroup').click()
    await page.waitForFunction(()=>!document.querySelector('#groupDialog').open||document.querySelector('#groupError').textContent)
    assert.equal(await page.locator('#groupError').textContent(),'')
    await page.locator('#drawing [data-id="cloud.db"]').first().waitFor()
    await waitForReady()
    const changed=fs.readFileSync(join(dir,name),'utf8')
    assert.equal(notes().target.node,'cloud.db')
    assert.ok(changed.includes('"Keep db" {status: agreed; on: cloud.db}'))
    assert.ok(changed.includes('"Use db?" {on: "api -> cloud.db"}'))
  await page.locator('button[data-tool=pan]').click()
    await page.locator('#undo').click()
    await waitForReady()
    assert.equal(fs.readFileSync(join(dir,name),'utf8'),text)
    assert.equal(notes().target.node,'db')
  }
  const snapshot=()=>page.locator('#drawing > svg').evaluate(svg=>({
    nodes:[...svg.d2.nodes].map(([id,node])=>[id,node.pos]),
    edges:svg.d2.edges.map(e=>e.id),ports:[...svg.ports]
  }))
  // Explore must never edit: after each interaction the source bytes, server
  // revision and full graph IDs are unchanged and there is nothing to undo.
  const revisionOf=name=>page.evaluate(async n=>(await (await fetch('/api/read',{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({name:n})})).json()).revision,name)
  const graphIds=()=>page.locator('#drawing > svg').evaluate(svg=>[[...svg.d2.nodes.keys()],svg.d2.edges.map(e=>e.id)])
  // A change loaded from disk is one undoable edit made before Explore opened.
  async function untouched(name,text,revision,ids,loaded=false){
    assert.equal(await page.locator('#undo').isDisabled(),!loaded,`${name}: Explore added undo history`)
    assert.equal(await page.locator('#redo').isDisabled(),true)
    assert.equal(fs.readFileSync(join(dir,name),'utf8'),text)
    assert.equal(await revisionOf(name),revision)
    assert.deepEqual(await graphIds(),ids)
  }
  // No Explore interaction may request TALA, directly or as a comparison.
  const talaRequests=[]
  page.on('request',r=>{
    if(r.url().endsWith('/api/compareLayout')||r.url().endsWith('/api/d2')&&/@layout tala/.test(r.postDataJSON()?.text))
      talaRequests.push(r.url())
  })
  await loadWorkshop('Rich labels.d2',richLabels)
  assert.equal(await page.locator('#drawing .azweave-link').count(),1)
  await exportViewer('rich-editor')
  const sparse=`# @layout elk
region0: { "east.zone": Apps {a; b; a -> b: internal} }
region0."east.zone".a -> client: first
region0."east.zone".b -> client: second
region0."east.zone".b <- client: reply
west: { apps: Apps { c } }`
  await loadWorkshop('Sparse.azweave',sparse)
  await exportViewer('sparse')
  const beforeSparse=await snapshot()
  const sparseState=['Sparse.azweave',sparse,await revisionOf('Sparse.azweave'),await graphIds()]
  await untouched(...sparseState)
  const nested='region0."east.zone"'
  const fold=id=>page.locator(`#exploreList [data-group='${id}']`)
  const settled=()=>page.locator('#saveViewSvg:enabled').waitFor({timeout:6000})
  await go('explore')
  await settled()
  await untouched(...sparseState)
  await fold(nested).press('Enter')
  await settled()
  await untouched(...sparseState)
  assert.equal(await fold(nested).evaluate(el=>el===document.activeElement),true)
  assert.equal(await fold('west.apps').getAttribute('aria-expanded'),'true')
  assert.match(await page.locator('#exploreCanvas').textContent(),/2 components · 1 internal/)
  await page.locator('#flowDetails > summary').click()
  for(const [caption,ids] of [
    [`${nested} -> client (2)`,[`(${nested}.a -> client)[0]`,`(${nested}.b -> client)[0]`]],
    [`client -> ${nested} (1)`,[`(${nested}.b <- client)[0]`]],
    [`${nested} · internal (1)`,[`${nested}.(a -> b)[0]`]]
  ]){
    const entry=page.locator('#flowDetails details').filter({hasText:caption})
    await entry.locator('summary').click()
    assert.deepEqual(await entry.locator('p').allTextContents(),ids)
  }
  await untouched(...sparseState)
  const parent=page.locator('#exploreCanvas [role=button][aria-label="region0"]')
  await parent.press('Space')
  await settled()
  await untouched(...sparseState)
  assert.equal(await parent.evaluate(el=>el===document.activeElement),true)
  assert.equal(await parent.getAttribute('aria-expanded'),'false')
  await page.keyboard.press('Enter')
  await settled()
  await untouched(...sparseState)
  assert.equal(await fold(nested).getAttribute('aria-expanded'),'false')
  await page.locator('#foldAll').click()
  await settled()
  await untouched(...sparseState)
  await page.locator('#findComponent').fill(`${nested}.a`)
  await page.keyboard.press('Enter')
  await settled()
  await untouched(...sparseState)
  assert.equal(await page.locator('#exploreCanvas .located:focus').getAttribute('aria-label'),`a (${nested}.a)`)
  await page.locator('#findComponent').fill('')
  assert.equal(await fold(nested).getAttribute('aria-expanded'),'true')
  assert.equal(await fold('west').getAttribute('aria-expanded'),'false')
  await page.locator('#foldAll').click()
  await settled()
  await untouched(...sparseState)
  assert.equal(await parent.evaluate(el=>el===document.activeElement),true)
  await page.keyboard.press('Escape')
  await untouched(...sparseState)
  await go('explore')
  await settled()
  assert.equal(await fold('region0').getAttribute('aria-expanded'),'false')
  await page.keyboard.press('Escape')
  await untouched(...sparseState)
  assert.deepEqual(await snapshot(),beforeSparse)
  assert.equal(await downloadText('azweave'),sparse)
  // Dense nested workshop: three levels, repeated labels, parallel and reverse flows.
  const id=i=>`region${i%3}.tier.apps.node${i}`
  const fixture=['# @layout elk','direction: right',
    ...Array.from({length:36},(_,i)=>`${id(i)}: "Workshop service ${i} with long caption"`),
    ...Array.from({length:35},(_,i)=>`${id(i)} -> ${id(i+1)}: Request`),
    ...Array.from({length:6},(_,i)=>`${id(i+1)} -> ${id(i)}: Response`),
    `${id(0)} -> ${id(1)}: Audit`,
    `# @ports ${JSON.stringify({[`(${id(0)} -> ${id(1)})[0]`]:['right','left']})}`,
    `# @canvas ${JSON.stringify({locks:[id(0)]})}`,
    `# @azweave ${JSON.stringify({version:1,positions:{[id(0)]:[80,140]}})}`
  ].join('\n')
  await loadWorkshop('Nested.d2',fixture)
  await exportViewer('nested')
  await page.locator('button[data-tool=pan]').click()
  const beforeDense=await snapshot()
  assert.equal(beforeDense.ports.length,1)
  const denseRevision=await revisionOf('Nested.d2')
  const denseState=['Nested.d2',fixture,denseRevision,await graphIds()]
  await untouched(...denseState)
  const requests=[]
  page.on('request',r=>{if(r.url().endsWith('/api/d2'))requests.push(r.postDataJSON().text)})
  const originalDrawing=await page.locator('#drawing').innerHTML()
  await go('explore')
  await page.locator('#exploreCanvas svg').first().waitFor()
  await untouched(...denseState)
  assert.equal(await fold('region0').getAttribute('aria-expanded'),'true')
  await page.locator('#perspective').selectOption('executive')
  await page.locator('#saveViewSvg:enabled').waitFor()
  await untouched(...denseState)
  const executiveDownload=page.waitForEvent('download')
  await page.locator('#saveViewSvg').click()
  const executive=fs.readFileSync(await (await executiveDownload).path(),'utf8')
  assert.match(executive,/Executive view/)
  assert.doesNotMatch(executive,/Workshop service|tier\.apps|Audit/)
  await page.locator('#perspective').selectOption('full')
  await page.locator('#saveViewSvg:enabled').waitFor()
  await untouched(...denseState)
  const timings=await page.evaluate(async revision=>{
    const elapsed=[],feedback=[]
    const full=document.querySelector('#drawing > svg')
    const state=()=>JSON.stringify([[...full.d2.nodes.keys()],full.d2.edges.map(e=>e.id),[...full.ports]])
    const initial=state()
    const read=async()=>(await (await fetch('/api/read',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({name:'Nested.d2'})})).json()).revision
    for(let i=0;i<22;i++){
      const start=performance.now()
      document.querySelector(i%2?'#unfoldAll':'#foldAll').click()
      await new Promise(requestAnimationFrame)
      if(i>=2)feedback.push(performance.now()-start)
      while(document.querySelector('#saveViewSvg').disabled){
        if(performance.now()-start>6000)throw Error(document.querySelector('#exploreInfo').innerText)
        await new Promise(requestAnimationFrame)
      }
      await new Promise(requestAnimationFrame)
      if(i>=2)elapsed.push(performance.now()-start)
      if(!full.isConnected||state()!==initial)throw Error('Folding changed the full graph')
      // Timed samples are already recorded; these checks don't affect them.
      if(!document.querySelector('#undo').disabled||!document.querySelector('#redo').disabled)throw Error('Folding added undo history')
      if(await read()!==revision)throw Error('Folding changed the saved revision')
    }
    return [feedback,elapsed].map(samples=>Math.round(samples.sort((a,b)=>a-b)[18]))
  },denseRevision)
  console.log(`Nested preview: 20 warm toggles, p95 feedback ${timings[0]} ms, settled ${timings[1]} ms`)
  await untouched(...denseState)
  // Improve connectors on the shared fixture: a timed preview, never an edit.
  await page.locator('#geometryDetails summary').first().click()
  await page.getByRole('button',{name:'Improve connectors'}).waitFor()
  const denseAnchors=await anchors()
  const denseStart=Date.now()
  await improve()
  const denseImprove=Date.now()-denseStart
  const [,denseBefore,denseAfter]=(await conflicts()).match(/^(\d+) → (\d+) potential/)
  console.log(`Nested preview: Improve connectors ${denseImprove} ms, ${denseBefore} → ${denseAfter} potential conflicts`)
  assert.ok(Number(denseAfter)<=Number(denseBefore)&&denseImprove<1000)
  assert.deepEqual(await anchors(),denseAnchors)
  await untouched(...denseState)
  await page.getByRole('button',{name:'Restore routes'}).click()
  await settled()
  await page.locator('#geometryDetails summary').first().click()
  await untouched(...denseState)
  assert.deepEqual(await snapshot(),beforeDense)
  assert.ok(requests.length>0&&requests.every(text=>text.startsWith('# @layout elk')))
  await page.locator('#perspective').selectOption('security')
  await untouched(...denseState)
  await page.getByText('Show full diagram',{exact:true}).click()
  await page.locator('#saveViewPng:enabled').waitFor()
  await untouched(...denseState)
  await page.keyboard.press('Escape')
  await untouched(...denseState)
  assert.equal(await page.locator('#drawing').innerHTML(),originalDrawing)
  assert.equal(await downloadText('d2'),fixture)
  // VIS-03 views and the VIS-01 round trips. Keep these steps together.
  const shapeBoxes=root=>page.evaluate(root=>[...document.querySelectorAll(root+' g[data-id]')].map(g=>{
    const {x,y,width,height}=g.getBBox()
    return [g.dataset.id,x,y,width,height]
  }),root)
  // Text is measured at the current zoom, so its box can differ by a fraction of a unit.
  function assertBoxes(actual,expected){
    assert.deepEqual(actual.map(box=>box[0]),expected.map(box=>box[0]))
    actual.forEach((box,i)=>box.forEach((value,j)=>assert.ok(!j||Math.abs(value-expected[i][j])<=1,`${box} is not ${expected[i]}`)))
  }
  const listed=()=>page.locator('#exploreList [data-component]').evaluateAll(els=>els.map(el=>el.dataset.component))
  const reasonOf=id=>page.locator(`#exploreList [data-component='${id}']`).getAttribute('title')
  const flowNames=()=>page.locator('#flowDetails details > summary').allTextContents()
  const choose=async view=>{
    await page.locator('#perspective').selectOption(view)
    await settled()
  }
  const saveView=async format=>{
    const timeout=format==='png'?pngTimeout:8000
    const done=page.waitForEvent('download',{timeout})
    done.catch(()=>{})
    await page.locator(format==='svg'?'#saveViewSvg':'#saveViewPng').click({timeout})
    return fs.readFileSync(await (await done).path())
  }
  // Repeated toggles, then Expand all: Explore shows the original drawing again.
  const fullShapes=await shapeBoxes('#drawing'),fullRoutes=await geometry('#drawing')
  assert.equal(fullShapes.length,denseState[3][0].length)
  await go('explore')
  await settled()
  assertBoxes(await shapeBoxes('#exploreCanvas'),fullShapes)
  for(const group of ['region0','region1.tier','region0','region2.tier.apps','region1.tier']){
    await fold(group).click()
    await settled()
    await untouched(...denseState)
  }
  assert.equal(await fold('region2.tier.apps').getAttribute('aria-expanded'),'false')
  assert.notDeepEqual(await shapeBoxes('#exploreCanvas'),fullShapes)
  await page.locator('#unfoldAll').click()
  await settled()
  await untouched(...denseState)
  assertBoxes(await shapeBoxes('#exploreCanvas'),fullShapes)
  assert.deepEqual(await geometry('#exploreCanvas'),fullRoutes)
  // Edit and Story work on the full diagram. Explore then restores the session's folds.
  await fold('region0').click()
  await settled()
  await fold('region1.tier').click()
  await settled()
  const foldedShapes=await shapeBoxes('#exploreCanvas')
  assert.equal(foldedShapes.length<fullShapes.length,true)
  await page.keyboard.press('Escape')
  await editing()
  assert.equal(await page.locator('button[data-tool=select]').getAttribute('aria-pressed'),'true')
  assert.deepEqual(await snapshot(),beforeDense)
  await page.locator('button[data-tool=pan]').click()
  assertBoxes(await shapeBoxes('#drawing'),fullShapes)
  assert.equal(await page.locator('button[data-tool=select]').getAttribute('aria-pressed'),'false')
  await untouched(...denseState)
  await present()
  await page.locator('#story[open]').waitFor()
  const storyNodes=await page.locator('#sceneNodes input').evaluateAll(els=>els.map(el=>el.value))
  for(let i=0;i<36;i++)assert.ok(storyNodes.includes(id(i)),`Story lost ${id(i)}`)
  assertBoxes(await shapeBoxes('#drawing'),fullShapes)
  await go('design')
  await untouched(...denseState)
  await go('explore')
  await settled()
  assert.equal(await fold('region0').getAttribute('aria-expanded'),'false')
  assert.equal(await fold('region1.tier').getAttribute('aria-expanded'),'false')
  assert.equal(await fold('region2').getAttribute('aria-expanded'),'true')
  assertBoxes(await shapeBoxes('#exploreCanvas'),foldedShapes)
  await untouched(...denseState)
  const viewTimings=await page.evaluate(async()=>{
    const select=document.querySelector('#perspective'),feedback=[],elapsed=[]
    for(let i=0;i<23;i++){
      const start=performance.now()
      select.value=['executive','logical','full'][i%3]
      select.dispatchEvent(new Event('change'))
      await new Promise(requestAnimationFrame)
      if(i>=3)feedback.push(performance.now()-start)
      while(document.querySelector('#saveViewSvg').disabled){
        if(performance.now()-start>6000)throw Error(document.querySelector('#exploreInfo').innerText)
        await new Promise(requestAnimationFrame)
      }
      await new Promise(requestAnimationFrame)
      if(i>=3)elapsed.push(performance.now()-start)
    }
    return [feedback,elapsed].map(samples=>Math.round(samples.sort((a,b)=>a-b)[18]))
  })
  console.log(`Nested preview: 20 warm view changes, p95 feedback ${viewTimings[0]} ms, settled ${viewTimings[1]} ms`)
  await choose('full')
  await untouched(...denseState)
  await go('design')
  assert.equal(await page.locator('#drawing').innerHTML(),originalDrawing)
  // One design for every preset: a user, an API, a store, a network boundary,
  // an authenticated call, an unrelated worker and a note.
  const design=worker=>['# @layout elk','# azweave: 0.2','user: Customer','zone: "Virtual network" {','  boundary: vnet',
    '  api: "Orders API" {service: azure.app-service; identity: system-assigned}',
    '  db: "Orders store" {service: azure.sql-database}','}',
    'worker: "Secure network identity worker"','note: "Keep the secure network key in a drawer" {shape: text}',
    'user -> zone.api: Place order {protocol: HTTPS}','zone.api -> zone.db: Write {authentication: managed-identity}',
    'zone.api -> worker: Enqueue','worker -> zone.db: Reconcile'].filter(line=>worker||!line.includes('worker')).join('\n')+
    '\n# @azweave '+JSON.stringify({version:1,positions:{user:[0,0],'zone.api':[300,0],'zone.db':[300,260],note:[0,420],...worker&&{worker:[640,260]}}})
  const words={user:'Customer',zone:'Virtual','zone.api':'API','zone.db':'store',worker:'Secure',note:'drawer'}
  const captions=['Place','Write','Enqueue','Reconcile']
  const presets={
    full:{ids:Object.keys(words),captions,info:'6 shapes · 4 connectors · 0 omitted shapes · 0 omitted flows.',
      flows:['user -> zone.api (1)','zone.api -> zone.db (1)','zone.api -> worker (1)','worker -> zone.db (1)']},
    executive:{ids:['user','zone','worker'],captions:['Place','Enqueue','Reconcile'],
      info:'3 shapes · 3 connectors · 1 omitted shapes · 0 omitted flows · 2 folded into groups.',
      flows:['user -> zone (1)','zone -> worker (1)','worker -> zone (1)','zone · internal (1)']},
    logical:{ids:['user','zone','zone.api','zone.db','worker'],captions,info:'5 shapes · 4 connectors · 1 omitted shapes · 0 omitted flows.',
      flows:['user -> zone.api (1)','zone.api -> zone.db (1)','zone.api -> worker (1)','worker -> zone.db (1)']},
    network:{ids:['user','zone','zone.api'],captions:['Place'],info:'3 shapes · 1 connectors · 3 omitted shapes · 3 omitted flows.',
      flows:['user -> zone.api (1)']},
    security:{ids:['zone','zone.api','zone.db'],captions:['Write'],info:'3 shapes · 1 connectors · 3 omitted shapes · 3 omitted flows.',
      flows:['zone.api -> zone.db (1)']}
  }
  // Text an image shows, apart from styles and embedded icon data.
  const drawnText=markup=>page.evaluate(markup=>{
    const xml=new DOMParser().parseFromString(markup,'image/svg+xml')
    xml.querySelectorAll('style').forEach(el=>el.remove())
    xml.querySelectorAll('image').forEach(el=>el.removeAttribute('href'))
    return [xml.documentElement.textContent,new XMLSerializer().serializeToString(xml)]
  },markup)
  function assertOnlyVisible(text,{ids,captions:shown},view){
    for(const [key,word] of Object.entries(words))assert.equal(text.includes(word),ids.includes(key),`${view}: ${word}`)
    for(const word of captions)assert.equal(text.includes(word),shown.includes(word),`${view}: ${word}`)
  }
  await loadWorkshop('Views.azweave',design(true))
  await exportViewer('views')
  const viewState=['Views.azweave',design(true),await revisionOf('Views.azweave'),await graphIds()]
  assert.deepEqual(viewState[3][0],Object.keys(words))
  const pinned=await snapshot()
  await go('explore')
  await settled()
  const images={}
  for(const [view,preset] of Object.entries(presets)){
    await choose(view)
    await untouched(...viewState)
    assert.deepEqual(await listed(),preset.ids,view)
    assert.equal(await page.locator('#exploreInfo').textContent(),preset.info,view)
    assert.deepEqual(await flowNames(),preset.flows,view)
    assertOnlyVisible(await page.locator('#exploreCanvas').textContent(),preset,view)
    const [text,markup]=await drawnText((await saveView('svg')).toString())
    assertOnlyVisible(text,preset,view)
    assertOnlyVisible(markup,preset,view)
    const label=`AzWeave · ${view[0].toUpperCase()+view.slice(1)} view`
    assert.equal(text.split(label).length,3,`${view}: title and visible label`)
    assert.doesNotMatch(markup,view==='full'?/managed-identity|system-assigned|vnet|HTTPS|azure\./:/managed-identity|system-assigned|vnet|HTTPS|azure\.|zone|data-id="(?!item\d)/)
    images[view]=await saveView('png')
    await untouched(...viewState)
  }
  assert.equal(await reasonOf('zone'),'zone contains zone.api')
  assert.equal(await reasonOf('zone.api'),'zone.api identity: system-assigned; zone.(api -> db)[0] authentication: managed-identity')
  assert.equal(await reasonOf('zone.db'),'zone.(api -> db)[0] authentication: managed-identity')
  await choose('network')
  assert.equal(await reasonOf('zone'),'zone boundary: vnet')
  assert.equal(await reasonOf('user'),'(user -> zone.api)[0] protocol: HTTPS')
  // The PNG is the labelled SVG drawn once: same pixels, the label in its strip, nothing else added.
  const png=await page.evaluate(async([svg,encoded])=>{
    async function pixels(src,width,height){
      const image=new Image()
      image.src=src
      await image.decode()
      const c=document.createElement('canvas')
      c.width=width||image.naturalWidth
      c.height=height||image.naturalHeight
      const ctx=c.getContext('2d',{willReadFrequently:true})
      ctx.fillStyle='white'
      ctx.fillRect(0,0,c.width,c.height)
      ctx.drawImage(image,0,0,c.width,c.height)
      return {width:c.width,height:c.height,data:ctx.getImageData(0,0,c.width,c.height).data}
    }
    const uri=text=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(text)
    const xml=new DOMParser().parseFromString(svg,'image/svg+xml'),label=xml.querySelector('text.view-label')
    const size=+label.getAttribute('font-size'),box=xml.documentElement.getAttribute('viewBox').split(' ').map(Number)
    const saved=await pixels('data:image/png;base64,'+encoded)
    const again=await pixels(uri(svg),saved.width,saved.height)
    label.remove()
    const bare=await pixels(uri(new XMLSerializer().serializeToString(xml)),saved.width,saved.height)
    const from=Math.floor((box[3]-size*2.4)*saved.height/box[3])*saved.width*4
    let different=0,labelInk=0,strayInk=0
    for(let i=0;i<saved.data.length;i++){
      if(Math.abs(saved.data[i]-again.data[i])>32)different++
      if(i>=from&&saved.data[i]<200)labelInk++
      if(i>=from&&bare.data[i]<200)strayInk++
    }
    return {different,total:saved.data.length,labelInk,strayInk,ratio:saved.width/box[2]}
  },[(await saveView('svg')).toString(),(await saveView('png')).toString('base64')])
  // Exports are drawn in tiles, which can round an edge differently by a pixel.
  assert.ok(png.different<png.total/10000,`The PNG is not the exported view: ${png.different} of ${png.total}`)
  assert.ok(png.labelInk>0&&png.strayInk===0,JSON.stringify(png))
  assert.equal(png.ratio,2)
  for(const view of Object.keys(presets)){
    assert.equal(images[view].subarray(1,4).toString(),'PNG')
    for(const other of Object.keys(presets))if(other>view)assert.equal(images[view].equals(images[other]),false,`${view} and ${other} exported the same picture`)
  }
  // Search adds a filtered component with its own connections. Reset removes it.
  await choose('security')
  await page.locator('#findComponent').fill('worker')
  await page.keyboard.press('Enter')
  await settled()
  await page.locator('#findComponent').fill('')
  await untouched(...viewState)
  assert.deepEqual(await listed(),['zone','zone.api','zone.db','worker'])
  assert.equal(await reasonOf('worker'),'worker manually included')
  assert.deepEqual(await flowNames(),['zone.api -> zone.db (1)','zone.api -> worker (1)','worker -> zone.db (1)'])
  await page.locator('#resetView').click()
  await settled()
  assert.deepEqual(await listed(),presets.security.ids)
  // Source exports ignore the selected view.
  await go('design')
  await untouched(...viewState)
  assert.equal(await downloadText('azweave'),design(true))
  const fullModel=JSON.parse(await downloadText('json'))
  assert.deepEqual([fullModel.services.map(s=>s.id),fullModel.boundaries.map(b=>b.id),fullModel.connections.length],[['zone.api','zone.db'],['zone'],4])
  assert.match(await downloadText('d2'),/worker -> zone\.db: Reconcile/)
  const [mainText,mainMarkup]=await drawnText(await downloadText('svg'))
  assertOnlyVisible(mainText,presets.full,'preview export')
  assert.doesNotMatch(mainMarkup,/view-label|Security view/)
  // Another process removes the worker. No view may keep its ID.
  await go('explore')
  await settled()
  assert.equal(await page.locator('#perspective').inputValue(),'security')
  await page.locator('#findComponent').fill('worker')
  await page.keyboard.press('Enter')
  await settled()
  await page.locator('#findComponent').fill('')
  await fold('zone').click()
  await settled()
  assert.deepEqual(await listed(),['zone','worker'])
  await page.keyboard.press('Escape')
  fs.writeFileSync(join(dir,'Views.azweave'),design(false))
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await page.waitForFunction(()=>document.querySelector('#drawing > svg')?.d2.nodes.size===5)
  await waitForReady()
  await page.locator('button[data-tool=pan]').click()
  const editedState=['Views.azweave',design(false),await revisionOf('Views.azweave'),await graphIds(),true]
  assert.notEqual(editedState[2],viewState[2])
  await untouched(...editedState)
  const remaining=Object.keys(words).filter(key=>key!=='worker')
  assert.deepEqual(editedState[3][0],remaining)
  const afterEdit=await snapshot()
  assert.deepEqual(afterEdit.nodes,pinned.nodes.filter(([key])=>key!=='worker'))
  await go('explore')
  await settled()
  assert.equal(await page.locator('#perspective').inputValue(),'security')
  assert.equal(await fold('zone').getAttribute('aria-expanded'),'false')
  assert.deepEqual(await listed(),['zone'])
  await page.locator('#findComponent').fill('worker')
  assert.equal(await page.locator('#exploreList').textContent(),'No matching components.')
  await page.locator('#findComponent').fill('')
  for(const view of ['network','executive','logical','security','full']){
    await choose(view)
    await untouched(...editedState)
    const ids=await listed()
    assert.deepEqual(ids,presets[view].ids.filter(key=>key!=='worker'),view)
    assert.doesNotMatch(await page.locator('#explorer').textContent(),/worker|Secure|Enqueue|Reconcile/,view)
    for(const key of ids)assert.doesNotMatch(await reasonOf(key),/worker/)
  }
  // Full is the edited drawing with its manual positions, at the zoom the presenter left it.
  assertBoxes(await shapeBoxes('#exploreCanvas'),await shapeBoxes('#drawing'))
  assert.deepEqual(await geometry('#exploreCanvas'),await geometry('#drawing'))
  const camera=()=>page.locator('#exploreCanvas').evaluate(el=>[el.querySelector('svg').getAttribute('width'),el.scrollLeft,el.scrollTop])
  const fitted=await camera()
  for(let i=0;i<4;i++)await page.locator('#explorePlus').click()
  await page.locator('#exploreCanvas').evaluate(el=>el.scrollBy(-37,-23))
  const zoomed=await camera()
  assert.notDeepEqual(zoomed,fitted)
  assert.ok(zoomed[1]>0&&zoomed[2]>0,String(zoomed))
  await choose('security')
  assert.notDeepEqual(await camera(),zoomed)
  await choose('full')
  assert.deepEqual(await camera(),zoomed)
  assert.deepEqual(await listed(),remaining)
  assertBoxes(await shapeBoxes('#exploreCanvas'),await shapeBoxes('#drawing'))
  await untouched(...editedState)
  await page.keyboard.press('Escape')
  assert.deepEqual(await snapshot(),afterEdit)
  assert.equal(await downloadText('azweave'),design(false))
  // Plain D2 has no declared fields, and a label is not evidence.
  const plain='# @layout elk\nsecure: "Secure network identity firewall"\napp: "Secure app"\nsecure -> app: "authenticated HTTPS"'
  await loadWorkshop('Plain.d2',plain)
  await page.locator('button[data-tool=pan]').click()
  const plainState=['Plain.d2',plain,await revisionOf('Plain.d2'),await graphIds()]
  await go('explore')
  await settled()
  assert.equal(await page.locator('#perspective').inputValue(),'full')
  for(const view of ['network','security']){
    await page.locator('#perspective').selectOption(view)
    await page.getByText('Show full diagram',{exact:true}).waitFor()
    await untouched(...plainState)
    assert.match(await page.locator('#exploreInfo').textContent(),/^No matching evidence\..*D2 has no declared semantic fields; only catalog evidence is available\./)
    assert.equal(await page.locator('#exploreCanvas svg').count(),0)
    assert.deepEqual(await listed(),[])
    assert.equal(await page.locator('#saveViewSvg').isDisabled()&&await page.locator('#saveViewPng').isDisabled(),true)
  }
  await page.getByText('Show full diagram',{exact:true}).click()
  await settled()
  assert.equal(await page.locator('#perspective').inputValue(),'full')
  assert.deepEqual(await listed(),['secure','app'])
  assertBoxes(await shapeBoxes('#exploreCanvas'),await shapeBoxes('#drawing'))
  await page.keyboard.press('Escape')
  await untouched(...plainState)
  assert.equal(await downloadText('d2'),plain)
  // The design summary is named after the diagram and dated by the browser.
  assert.match(await downloadText('md'),/^# Plain\n\nPrepared \d{4}-\d\d-\d\d\n\n## Connections\n[\s\S]+Generated by AzWeave from Plain\.d2\./)
  // VIS-04: the routing choice only adds or removes its own line.
  assert.equal(await page.locator('#d2Routing').inputValue(),'engine')
  await split()
  await page.locator('#d2Routing').selectOption('clear')
  await page.waitForFunction(()=>document.querySelector('#drawing > svg')?.d2.routing?.engine==='clear')
  await waitForReady()
  assert.equal(await downloadText('d2'),'# @routing clear\n'+plain)
  await split()
  await page.locator('#d2Routing').selectOption('engine')
  await page.waitForFunction(()=>!document.querySelector('#drawing > svg')?.d2.routing)
  await waitForReady()
  assert.equal(await downloadText('d2'),plain)
  // The shared fixture as an .azweave file is routed by default, measured with real text sizes.
  await loadWorkshop('Routed.azweave',fixture)
  assert.equal(await page.locator('#d2Routing').inputValue(),'clear')
  const routedSvg=()=>page.locator('#drawing > svg')
  assert.deepEqual(await routedSvg().evaluate(svg=>[svg.d2.routing.engine,svg.d2.routing.unrouted,svg.d2.routing.edges.every(e=>e.route.length>1)]),['clear',[],true])
  assert.equal(fs.readFileSync(join(dir,'Routed.azweave'),'utf8'),fixture)
  const timed=text=>page.evaluate(async text=>{
    const samples=[]
    for(let i=0;i<5;i++){
      const start=performance.now()
      await (await fetch('/api/d2',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,sourceFormat:'azweave'})})).json()
      samples.push(performance.now()-start)
    }
    return Math.round(samples.sort((a,b)=>a-b)[2])
  },text)
  const engineMs=await timed('# @routing engine\n'+fixture),clearMs=await timed(fixture)
  console.log(`Routed.azweave: preview request ${engineMs} ms with engine lines, ${clearMs} ms with clear lines, routing adds ${clearMs-engineMs} ms (median of 5)`)
  const routedLines=await geometry('#drawing')
  assert.deepEqual(await geometry(await downloadText('svg')),routedLines)
  // Drawing the largest PNG must leave the page usable. Compare with the whole
  // export instead of a fixed limit, so a slow computer gives the same answer.
  await page.evaluate(()=>{
    const probe=window.pngProbe={start:0,longest:0},click=HTMLAnchorElement.prototype.click
    let last
    probe.timer=setInterval(()=>{const now=performance.now();if(probe.start)probe.longest=Math.max(probe.longest,now-last);last=now},5)
    const decode=HTMLImageElement.prototype.decode
    HTMLImageElement.prototype.decode=function(){probe.start||=last=performance.now();return decode.call(this)}
    HTMLAnchorElement.prototype.click=function(){
      probe.total=performance.now()-probe.start
      probe.longest=Math.max(probe.longest,performance.now()-last)
      clearInterval(probe.timer)
      HTMLImageElement.prototype.decode=decode
      HTMLAnchorElement.prototype.click=click
      return click.call(this)
    }
  })
  await previewPng()
  const {longest,total}=await page.evaluate(()=>window.pngProbe)
  console.log(`Routed.azweave: PNG export ${Math.round(total)} ms, longest pause ${Math.round(longest)} ms`)
  assert.ok(longest<total/4,'PNG export froze the page')
  // The PNG is that exported SVG, whose lines are the Preview's, drawn once:
  // no visible difference beyond rounded edges, which are under 1% of what
  // taking out the routed lines changes.
  const routedPng=await page.evaluate(async([svg,encoded])=>{
    async function pixels(src,width,height){
      const image=new Image()
      image.src=src
      await image.decode()
      const c=document.createElement('canvas')
      c.width=width||image.naturalWidth
      c.height=height||image.naturalHeight
      const ctx=c.getContext('2d',{willReadFrequently:true})
      ctx.fillStyle='white'
      ctx.fillRect(0,0,c.width,c.height)
      ctx.drawImage(image,0,0,c.width,c.height)
      return {width:c.width,height:c.height,data:ctx.getImageData(0,0,c.width,c.height).data}
    }
    const uri=text=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(text)
    const saved=await pixels('data:image/png;base64,'+encoded)
    const differing=async text=>{
      const {data}=await pixels(uri(text),saved.width,saved.height)
      let count=0
      for(let i=0;i<data.length;i++)if(Math.abs(data[i]-saved.data[i])>32)count++
      return count
    }
    const xml=new DOMParser().parseFromString(svg,'image/svg+xml'),lines=[...xml.querySelectorAll('path.connection')]
    const same=await differing(svg)
    for(const line of lines)line.remove()
    return {width:saved.width,height:saved.height,lines:lines.length,same,without:await differing(new XMLSerializer().serializeToString(xml))}
  },[await downloadText('svg'),(await previewPng()).toString('base64')])
  assert.equal(routedPng.lines,routedLines.filter(([,d])=>d).length)
  assert.ok(routedPng.same<routedPng.without/100,`The PNG is not the exported SVG: ${routedPng.same} against ${routedPng.without}`)
  assert.ok(routedPng.without>routedPng.lines*100,'The PNG does not show the routed lines')
  await openChecks()
  assert.match(await conflicts(),/^0 potential conflicts · \d+ crossings? · curves are sampled\.$/)
  assert.deepEqual(await intrusions(),[])
  assert.equal(await page.getByRole('button',{name:'Improve connectors'}).count(),0)
  assert.deepEqual(await geometry('#exploreCanvas'),routedLines)
  // A folded view is routed the same way.
  await fold('region2').click()
  await settled()
  assert.match(await conflicts(),/^0 potential conflicts/)
  assert.deepEqual(await intrusions(),[])
  await page.locator('#unfoldAll').click()
  await settled()
  await page.locator('#geometryDetails summary').first().click()
  await page.keyboard.press('Escape')
  // While a box moves only its own connectors are routed again; release routes them all.
  const mover=id(7),lineOf=()=>routedSvg().evaluate(svg=>svg.d2.edges.map(e=>[e.id,e.src,e.dst,e.group.querySelector('path.connection').getAttribute('d')]))
  const still=await lineOf()
  await editing()
  // D2 draws lines that leave a box from one point as a single shape and
  // hides each line under it. With every end in its own place that no longer
  // happens here, so the test builds what D2 emits for two of the mover's lines.
  assert.equal(await routedSvg().evaluate(svg=>svg.querySelectorAll('.shared-shaft').length),0)
  await routedSvg().evaluate((svg,mover)=>{
    const groups=svg.d2.edges.filter(e=>e.src===mover||e.dst===mover).slice(0,2).map(e=>e.group)
    const make=name=>document.createElementNS('http://www.w3.org/2000/svg',name)
    const wrap=make('g'),shaft=make('g')
    wrap.setAttribute('mask','url(#none)')
    shaft.setAttribute('class','shared-shaft connection')
    groups[0].before(wrap)
    wrap.append(shaft,...groups)
    for(const group of groups){
      const line=group.querySelector('path.connection'),copy=line.cloneNode()
      copy.removeAttribute('class')
      shaft.append(copy)
      line.setAttribute('stroke-opacity','0')
    }
  },mover)
  const grip=await page.locator(`#drawing [data-id="${mover}"]`).boundingBox()
  await page.evaluate(()=>window.addEventListener('pointerdown',e=>window.dragPointer=e.pointerId,{capture:true,once:true}))
  await page.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2)
  await page.mouse.down()
  await page.mouse.move(grip.x+grip.width/2+30,grip.y+grip.height/2+18,{steps:4})
  const dragMs=await page.evaluate(async([x,y])=>{
    const samples=[]
    for(let i=0;i<22;i++){
      const start=performance.now()
      window.dispatchEvent(new PointerEvent('pointermove',{pointerId:window.dragPointer,clientX:x+30+i*2,clientY:y+18+i,bubbles:true}))
      await new Promise(requestAnimationFrame)
      if(i>=2)samples.push(performance.now()-start)
    }
    return Math.round(samples.sort((a,b)=>a-b)[18])
  },[grip.x+grip.width/2,grip.y+grip.height/2])
  console.log(`Routed.azweave: 20 warm drag moves, p95 feedback ${dragMs} ms`)
  const during=await lineOf()
  // The lines that were hidden under the shaft are the ones that move, so they are shown and the shaft is not.
  assert.deepEqual(await routedSvg().evaluate(svg=>[svg.querySelector('.shared-shaft').getAttribute('display'),
    svg.querySelectorAll('.shared-shaft ~ g > path.connection').length,svg.querySelectorAll('path.connection[stroke-opacity="0"]').length]),['none',2,0])
  for(const [i,[edge,src,dst,d]] of during.entries()){
    if(src===mover||dst===mover)assert.notEqual(d,still[i][3],`${edge} did not follow the box`)
    else assert.equal(d,still[i][3],`${edge} moved with another box`)
  }
  // Each of them ends on the box where it now is, not where it was.
  const reach=await routedSvg().evaluate((svg,mover)=>{
    const box=svg.querySelector(`[data-id="${mover}"]`).getBoundingClientRect()
    return svg.d2.edges.filter(e=>e.src===mover||e.dst===mover).map(e=>{
      const line=e.group.querySelector('path.connection')
      const p=line.getPointAtLength(e.src===mover?0:line.getTotalLength()).matrixTransform(line.getScreenCTM())
      return [e.id,Math.round(Math.max(box.left-p.x,p.x-box.right,box.top-p.y,p.y-box.bottom))]
    })
  },mover)
  assert.ok(reach.length>1)
  for(const [edge,gap] of reach)assert.ok(Math.abs(gap)<=6,`${edge} ends ${gap} px from the box being dragged`)
  assert.equal(fs.readFileSync(join(dir,'Routed.azweave'),'utf8'),fixture)
  const startX=await routedSvg().evaluate((svg,mover)=>svg.d2.nodes.get(mover).pos.x,mover)
  await page.mouse.up()
  await page.waitForFunction(([mover,x])=>document.querySelector('#drawing > svg')?.d2.nodes.get(mover)?.pos.x>x,[mover,startX])
  await waitForReady()
  await tools()
  assert.equal(await page.locator('#layoutBadge').innerText(),'AzWeave · Manual')
  assert.deepEqual(await routedSvg().evaluate(svg=>[svg.d2.routing.engine,svg.d2.routing.unrouted]),['clear',[]])
  // The drag is the only edit: the positions line, nothing else.
  const released=fs.readFileSync(join(dir,'Routed.azweave'),'utf8')
  const kept=text=>text.split('\n').filter(line=>line&&!line.startsWith('# @azweave '))
  assert.deepEqual(kept(released),kept(fixture))
  assert.notEqual(released,fixture)
  await page.locator('button[data-tool=pan]').click()
  await openChecks()
  assert.match(await conflicts(),/^0 potential conflicts/)
  assert.deepEqual(await intrusions(),[])
  await page.locator('#geometryDetails summary').first().click()
  await page.keyboard.press('Escape')
  // Turning the router off is one line, and the engine's drawing and Improve connectors return.
  await split()
  await page.locator('#d2Routing').selectOption('engine')
  await page.waitForFunction(()=>!document.querySelector('#drawing > svg')?.d2.routing)
  await waitForReady()
  assert.equal(fs.readFileSync(join(dir,'Routed.azweave'),'utf8'),'# @routing engine\n'+released)
  await openChecks()
  await page.getByRole('button',{name:'Improve connectors'}).waitFor()
  await page.locator('#geometryDetails summary').first().click()
  await page.keyboard.press('Escape')
  await openFlow('Fallback.d2','# @layout dagre\n# @routing clear\n# @ports {"(p -> b)[0]":["left","auto"]}\np: { shape: parallelogram }\np -> b\nsteps: { later: { b -> c } }')
  await openChecks()
  await page.getByRole('button',{name:'No free attachment point: (p -> b)[0]'}).click()
  assert.equal(await page.locator('#exploreCanvas .located path.connection').count(),1)
  assert.match(await page.locator('#geometryDetails').textContent(),/Original routes on board “later”: \(p -> b\)\[0\]/)
  await page.locator('#geometryDetails summary').first().click()
  await page.keyboard.press('Escape')
  await page.locator('#file').setInputFiles({name:'Orders API.azweave',mimeType:'text/plain',buffer:Buffer.from(records)})
  await page.locator('dialog[open] form button.primary:text-is("Import")').click()
  await page.waitForFunction(()=>document.querySelector('#fileSwitch').dataset.filename==='Orders API.azweave')
  await waitForReady()
  const summary=await downloadFile('md')
  assert.equal(summary.suggestedFilename(),'Orders API-summary.md')
  const handoff=fs.readFileSync(await summary.path(),'utf8')
  assert.deepEqual(handoff.match(/^## .+$/gm),['## Requirements','## Decisions','## Open questions','## Questions to discuss','## Services','## Connections'])
  assert.match(handoff,/^# Orders API\n\nPrepared \d{4}-\d\d-\d\d\n\nSynthetic workshop: /)
  assert.equal(fs.readFileSync(join(dir,'Orders API.azweave'),'utf8'),records)
  assert.deepEqual(talaRequests,[],'Explore must not request TALA')
  // Reference architecture starters: each opens as a compiling .azweave file.
  const folder=new URL('../knowledge/reference-architectures/',import.meta.url)
  const starters=fs.readdirSync(folder).sort().map(file=>[file.slice(0,-8),fs.readFileSync(new URL(file,folder),'utf8')])
  assert.deepEqual(await page.locator('#starter optgroup option').evaluateAll(options=>options.map(o=>o.value)),starters.map(([id])=>'reference:'+id))
  const startFrom=async(id,title)=>{
    await newDiagram()
    await page.locator('#starter').selectOption('reference:'+id)
    await page.getByLabel('Diagram name').fill(title)
    await page.getByRole('button',{name:'Create',exact:true}).click()
  }
  for(const [id,text] of starters){
    await startFrom(id,id)
    await page.waitForFunction(n=>document.querySelector('#fileSwitch').dataset.filename===n+'.azweave',id)
    await page.waitForSelector('#drawing [data-d2-version],#syntaxError:not([hidden])')
    assert.equal(await page.locator('#syntaxError').isVisible(),false,await page.locator('#syntaxError').textContent())
    await waitForReady()
    assert.equal(fs.readFileSync(join(dir,id+'.azweave'),'utf8'),text)
    assert.ok(await page.locator('#drawing g.node[data-id]').count()>=text.match(/^\s*service: /gm).length,id)
    const count=compileAzWeave(text).model.questions?.filter(q=>q.status==='open').length||0
    assert.equal(await page.locator('#questionCount').textContent(),String(count||''))
  }
  // A starter never replaces a file that already has the chosen name.
  const [existing,existingText]=starters[0]
  await startFrom(starters[1][0],existing)
  await page.locator('dialog[open] form p').filter({hasText:/\S/}).waitFor()
  assert.equal(await page.locator('#fileSwitch').getAttribute('data-filename'),starters.at(-1)[0]+'.azweave')
  assert.equal(fs.readFileSync(join(dir,existing+'.azweave'),'utf8'),existingText)
  await page.locator('dialog[open] form .outline').click()
  assert.deepEqual(errors,[])
  await page.close()
  const stopped=once(server,'exit')
  server.kill()
  await stopped
  await checkOffline(browser,dir,{presets,design:design(true),fullRoutes,iconLabels})
  console.log('PASS: Mermaid migration; D2 templates, references, canvas, stories and exports; AzWeave editing, model, exports, reimport and rename.')
}
