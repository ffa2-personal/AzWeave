import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'

export const richLabels=`# @layout elk
# @ref {"title":"Guide","url":"https://example.org/guide","node":"b"}
a: |md
  # [Read](https://o'neil:PasswordSecret@example.org/) [Info](./LocalSecret.txt) <!-- InternalSecret -->
|
b: B {link: "https://user:PasswordSecret@example.org/"}
a -> b: |md
  [Send](https://o'neil:PasswordSecret@example.org/) [request](file:///LocalSecret) <!-- InternalSecret -->
|
b -> c: Hi {icon: "azure:function-apps"; link: "https://user:PasswordSecret@example.org/"}
layers: {private: {
  # @ref {"title":"BoardSecret","url":"https://example.org/child","node":"b"}
  b
}}`

// Called after the isolated editor has stopped. Save the same resource that
// an assistant receives, then close its server before opening any files.
async function mcpExports(dir,design){
  const client=new Client({name:'offline-browser',version:'1'})
  await client.connect(new StdioClientTransport({command:process.execPath,
    args:[join(import.meta.dirname,'..','mcp.mjs'),'--read-only'],env:{...process.env,AZWEAVE_DIR:dir}}))
  try{
    const hostile=`# @layout elk
# @story [{"title":"Overview","notes":"PresenterSecret"}]
# @ref {"title":"</script><img src=x onerror=alert(1)>","url":"https://example.org/ref"}
# @ref {"title":"Invalid","url":"javascript:alert(1)"}
zone: {a: "</script><script>window.injected=true</script>" {icon: "./LocalSecret.svg"; link: "./LocalSecret.txt"}}
hidden: intermediate
c: Last
zone.a -> hidden -> c
layers: {board: {BoardSecret}}`
    for(const [file,args] of [['semantic',{text:design,format:'azweave'}],['hostile',{text:hostile}],['rich-mcp',{text:richLabels}]]){
      const out=await client.callTool({name:'export_offline_viewer',arguments:args})
      assert.ok(!out.isError,out.content[0].text)
      const html=out.content[1].resource.text
      assert.ok(!/PresenterSecret|LocalSecret|BoardSecret|Improve connectors|Apply to preview/.test(html))
      fs.writeFileSync(join(dir,file+'.html'),html)
    }
  }finally{await client.close()}
}

export async function checkOffline(browser,dir,{presets,design,fullRoutes,iconLabels}){
  await mcpExports(dir,design)
  const context=await browser.newContext({offline:true,viewport:{width:1440,height:900},deviceScaleFactor:1.25})
  const errors=[]
  context.on('request',r=>{if(!r.url().startsWith('file:')||!r.isNavigationRequest())errors.push(r.url().slice(0,120))})
  const page=await context.newPage()
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))})
  const el=selector=>page.locator(selector)
  const ready=async()=>{
    await page.waitForFunction(()=>document.querySelector('#explorer').open&&!document.querySelector('#exploreInfo').innerText.includes('Arranging'),null,{timeout:10000})
    assert.ok(await el('#saveViewSvg').isEnabled(),await el('#exploreInfo').innerText())
  }
  const open=async file=>{
    const html=fs.readFileSync(join(dir,file+'.html'),'utf8')
    assert.deepEqual(html.match(/(?:Local|Internal|Password|Board)Secret|example\.org\/child|Inspect in Design|Improve connectors|Apply to preview/g),null)
    await page.goto(pathToFileURL(join(dir,file+'.html')).href)
    await ready()
    assert.equal(await el('#perspective').inputValue(),'full')
    assert.equal(await el('#closeExplore, #exploreBtn, #editor').count(),0)
    assert.ok(await el('.studio #exploreSide .inspectorTop').isVisible())
    assert.deepEqual(errors,[])
  }
  const choose=async view=>{await el('#perspective').selectOption(view);await ready()}
  const press=async(selector,key)=>{await el(selector).press(key);await ready()}
  const click=async selector=>{await el(selector).click();await ready()}
  const search=async id=>{await el('#findComponent').fill(id);await press('#findComponent','Enter')}
  const download=async selector=>{
    const done=page.waitForEvent('download')
    await el(selector).click()
    return fs.readFileSync(await (await done).path())
  }
  // Studio exports the entire base drawing even from a different perspective.
  await open('studio-orders')
  assert.equal(await el('#exploreCanvas .serviceCard').count(),8)
  assert.equal(await el('#exploreCanvas path.connection').count(),8)
  await click('#exploreList [data-component="platform.api"]')
  const detail=el('#exploreSide .piece')
  assert.equal(await detail.locator('b').innerText(),'Orders API')
  await detail.locator('.studioLink').filter({hasText:'TDS'}).click()
  assert.equal(await detail.locator('p').innerText(),'Orders API → Orders DB')
  assert.equal(await el('#exploreCanvas .outlineSelected path.connection').count(),1)
  await choose('logical')
  await el('#exploreCanvas').getByRole('button',{name:'Orders API → Orders DB · TDS'}).press('Enter')
  assert.equal(await detail.locator('b').innerText(),'TDS')
  assert.equal(await detail.locator('button').count(),0)
  await page.setViewportSize({width:390,height:844})
  await el('#exploreSide').waitFor({state:'hidden'})
  await click('[aria-label="Toggle outline"]')
  await search('platform.db')
  assert.equal(await detail.locator('b').innerText(),'Orders DB')
  assert.ok((await el('#exploreSide').boundingBox()).height>200)
  await click('[aria-label="Hide outline"]')
  await page.setViewportSize({width:1440,height:900})
  await el('#exploreSide').waitFor()
  await open('studio-commerce')
  assert.equal(await el('#exploreCanvas .node').count(),34)
  assert.equal(await el('#exploreCanvas path.connection').count(),55)
  await click('#exploreList [data-component="orders.api"]')
  assert.match(await detail.innerText(),/API service \(billing\.api\)/)
  await choose('executive')
  assert.match(await el('#exploreInfo').innerText(),/^8 shapes · 18 connectors · 0 omitted shapes · 0 omitted flows/)
  await search('orders.api')
  assert.match(await detail.innerText(),/orders\.api/)
  for(const file of ['rich-editor','rich-mcp']){
    await open(file)
    assert.equal(await el('#viewerLinks a').count(),1)
    assert.equal(await el('#viewerLinks a').getAttribute('href'),'https://example.org/guide')
    assert.equal(await el('#exploreCanvas image[href^="data:"]').count(),1)
    assert.equal(await el('[data-component="a"]').innerText(),'Read Info')
    assert.match(await el('#flowDetails').textContent(),/Send request/)
    await choose('logical')
    assert.match(await el('#exploreCanvas').textContent(),/Read Info/)
  }
  await open('icons')
  assert.deepEqual(await el('#exploreCanvas image[href^="data:"]').evaluateAll(images=>images.map(el=>el.getAttribute('aria-label'))),iconLabels)
  assert.equal(await el('#viewerLinks a[href^="https://learn.microsoft.com"]').count(),1)
  await el('#geometryDetails > summary').click()
  await el('#geometryDetails p').first().waitFor()
  assert.match(await el('#geometryDetails').innerText(),/potential conflicts/)
  await page.keyboard.press('Escape')
  assert.ok(await el('#explorer').isVisible())

  await open('sparse')
  const nested='region0."east.zone"',fold=`#exploreList [data-group='${nested}']`
  await press(fold,'Enter')
  assert.ok(await el(fold).evaluate(e=>e===document.activeElement))
  assert.match(await el('#exploreCanvas').textContent(),/2 components · 1 internal/)
  await el('#flowDetails > summary').click()
  const connections=el('#flowDetails details').filter({hasText:`${nested} -> client (2)`})
  assert.deepEqual(await connections.locator('p').allTextContents(),[`(${nested}.a -> client)[0]`,`(${nested}.b -> client)[0]`])
  assert.ok((await el('#flowDetails').textContent()).includes(`client -> ${nested} (1)`))
  await connections.locator('summary').click()
  await connections.getByRole('button',{name:'second'}).click()
  assert.ok(await el('#exploreCanvas .located path.connection').count())
  const parent='#exploreCanvas [role=button][aria-label="region0"]'
  await press(parent,'Space')
  await press(parent,'Enter')
  assert.equal(await el(fold).getAttribute('aria-expanded'),'false')
  await click('#foldAll')
  await search(`${nested}.a`)
  assert.equal(await el('#exploreCanvas .located:focus').getAttribute('aria-label'),`a (${nested}.a)`)
  await click('#resetView')
  assert.equal(await el('#findComponent').inputValue(),'')

  for(const file of ['views','semantic']){
    await open(file)
    for(const [view,{ids,flows,info}] of Object.entries(presets)){
      await choose(view)
      assert.deepEqual(await el('#exploreList [data-component]').evaluateAll(items=>items.map(i=>i.dataset.component)),ids)
      assert.equal(await el('#exploreInfo').textContent(),info)
      assert.deepEqual(await el('#flowDetails details > summary').allTextContents(),flows)
    }
    assert.match(await el('[data-component="zone.api"]').getAttribute('title'),/identity: system-assigned.*authentication: managed-identity/)
    const current=el('#exploreCanvas > svg'),width=await current.getAttribute('width')
    await click('#explorePlus')
    assert.ok(+await current.getAttribute('width')>+width)
    await click('#exploreFit')
    assert.equal(await current.getAttribute('width'),width)
    const xml=(await download('#saveViewSvg')).toString()
    assert.ok(xml.includes('Security view')&&xml.includes('data:image/')&&!xml.includes('Enqueue'))
    assert.equal((await download('#saveViewPng')).subarray(1,4).toString(),'PNG')
    await search('worker')
    assert.match(await el('#exploreCanvas .located').textContent(),/worker/)
    await click('#resetView')
    assert.equal(await el('#exploreInfo').textContent(),presets.security.info)
  }
  await open('hostile')
  assert.equal(await el('#viewerLinks a').count(),1)
  assert.equal(await el('#viewerLinks a').textContent(),'</script><img src=x onerror=alert(1)> ↗')
  assert.equal(await el('img').count(),0)
  await el('#perspective').selectOption('security')
  await search('zone.a')
  await search('c')
  assert.equal(await el('#exploreCanvas path.connection').count(),0)
  assert.equal(await page.evaluate(()=>window.injected),undefined)
  // Intercept the single intentional navigation locally, even with networking
  // disabled. Opening the list and hovering must leave the destination alone.
  const ref='https://example.org/ref',visits=[]
  await context.route(ref,route=>{
    visits.push(route.request().url())
    return route.fulfill({body:'Offline reference stub',contentType:'text/html'})
  })
  await el('#viewerLinks summary').click()
  await el('#viewerLinks a').hover()
  assert.deepEqual(visits,[])
  assert.deepEqual(errors,[])
  const [target]=await Promise.all([context.waitForEvent('page'),el('#viewerLinks a').click()])
  await target.waitForLoadState()
  assert.deepEqual(visits,[ref])
  assert.deepEqual(errors.splice(0),[ref])
  assert.deepEqual(await target.evaluate(()=>[window.opener,document.referrer]),[null,''])
  await target.close()

  // Recheck embedded data on opening, even when a copy was modified after
  // export. Only the original public link and sanitized drawing should remain.
  const copy=fs.readFileSync(join(dir,'hostile.html'),'utf8')
  const edited=copy.replace(/(id="viewerGraph">)([^<]+)(<\/script>)/,(_,start,json,end)=>{
    const graph=JSON.parse(json)
    graph.refs.push({title:'Local file',url:'file:///private'},{title:'Account',url:'https://user@example.org/'})
    graph.svg=graph.svg.replace('<svg ','<svg onload="void 0" ').replace(/<\/svg>\s*$/,'<foreignObject/><image href="https://example.org/icon"/></svg>')
    return start+JSON.stringify(graph).replaceAll('<','\\u003c')+end
  })
  assert.notEqual(edited,copy)
  fs.writeFileSync(join(dir,'edited.html'),edited)
  await open('edited')
  assert.deepEqual(await el('#viewerLinks a').evaluateAll(links=>links.map(a=>a.href)),[ref])
  assert.equal(await el('#exploreCanvas :is([onload],foreignObject,image)').count(),0)
  assert.equal(await el('#exploreCanvas path.connection').count(),2)

  await open('nested')
  await click('#foldAll')
  await click('#unfoldAll')
  assert.deepEqual(await el('#exploreCanvas').evaluate(canvas=>[...canvas.querySelectorAll('path.connection,rect.edge-label-wash,rect.edge-label-wash + text,mask rect[fill="black"]')]
    .map(el=>[el.textContent,el.getAttribute('d'),el.getAttribute('transform')])),fullRoutes)
  for(const action of ['folds','views']){
    const [feedback,settled]=await page.evaluate(async action=>{
      const feedback=[],settled=[]
      for(let i=0;i<23;i++){
        const t=performance.now()
        if(action==='folds')document.querySelector(i%2?'#unfoldAll':'#foldAll').click()
        else{
          const view=document.querySelector('#perspective')
          view.value=['executive','logical','full'][i%3]
          view.dispatchEvent(new Event('change'))
        }
        await new Promise(requestAnimationFrame)
        if(i>=3)feedback.push(performance.now()-t)
        while(document.querySelector('#saveViewSvg').disabled){
          if(performance.now()-t>6000)throw Error(document.querySelector('#exploreInfo').innerText)
          await new Promise(requestAnimationFrame)
        }
        await new Promise(requestAnimationFrame)
        if(i>=3)settled.push(performance.now()-t)
      }
      return [feedback,settled].map(samples=>Math.round(samples.sort((a,b)=>a-b)[18]))
    },action)
    console.log(`Nested offline: 20 warm ${action}, p95 feedback ${feedback} ms, settled ${settled} ms`)
  }
  assert.deepEqual(errors,[])
  await context.close()
}
