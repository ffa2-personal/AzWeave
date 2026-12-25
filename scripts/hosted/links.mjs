import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {encodeLink} from '../../src/core/studio-link.mjs'
import {inspect} from '../../src/core/inspect.mjs'
import {serve} from './serve.mjs'
import {driver,siteFiles,siteHeaders,stored,watch} from './studio.mjs'

const marker='Privaté link marker'
// Designs from open_in_studio: nothing is kept until the user chooses Add.
export async function checkLinks(browser){
  const site=await serve(siteFiles('dist-web'),siteHeaders('dist-web')),context=await browser.newContext({viewport:{width:1440,height:900}})
  const temp=fs.mkdtempSync(join(tmpdir(),'azweave-links-'))
  try{
    const errors=[],requests=[]
    context.on('request',r=>requests.push(r.url()+(r.postData()??'')))
    const page=await context.newPage()
    watch(page,errors)
    page.setDefaultTimeout(15000)
    const {$,click,file,code}=driver(page),ask=$('#linkDialog')
    const names=()=>page.evaluate(()=>new Promise(resolve=>{
      const open=indexedDB.open('azweave')
      open.onsuccess=()=>{
        const all=open.result.transaction('diagrams').objectStore('diagrams').getAll()
        all.onsuccess=()=>{open.result.close();resolve(all.result.map(({name})=>name).sort())}
      }
    }))
    const visit=async url=>{await page.goto('about:blank');await page.goto(url)}
    const add=()=>ask.getByRole('button',{name:'Add',exact:true}).click()
    const same=async(name,text)=>{
      assert.equal(await stored(page,name),text)
      const {shapes,edges}=await inspect(text,{format:name.endsWith('.d2')?'d2':'azweave'})
      const drawn=await page.evaluate(()=>{const {nodes,edges}=document.querySelector('#drawing > svg').d2;return [[...nodes.keys()].sort(),edges.map(e=>e.id).sort()]})
      assert.deepEqual(drawn,[shapes.map(s=>s.id).sort(),edges.map(e=>e.id).sort()])
    }

    // A first visit from the page that the MCP server opens.
    const native=`# azweave: 0.4\napi: "${marker}"\ndb: "Orders database"\napi -> db: "Insert order"\n`
    const url=await encodeLink({name:'Orders é.azweave',text:native},site.url),start=join(temp,'open.html')
    fs.writeFileSync(start,`<script>location.replace(${JSON.stringify(url)})</script>`)
    await page.goto(pathToFileURL(start).href)
    await ask.filter({hasText:'Orders é.azweave'}).waitFor()
    assert.equal(await ask.locator('h2').textContent(),'Add to this browser?')
    assert.equal(await page.evaluate(()=>location.href),site.url+'/')
    assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Cancel')
    assert.deepEqual(await names(),['Orders platform.azweave'])
    await add()
    await file('Orders é.azweave')
    await same('Orders é.azweave',native)
    await page.reload()
    await file('Orders é.azweave')
    assert.equal(await ask.count(),0,'A reload does not ask again.')
    if(await $('#draftNotice').count())await click('#draftNotice .primary')

    // The same link again adds a copy and keeps the edited original.
    await code('\n# my edit\n')
    await visit(url)
    await ask.filter({hasText:'Orders é 2.azweave'}).waitFor()
    await add()
    await file('Orders é 2.azweave')
    await same('Orders é 2.azweave',native)
    assert.match(await stored(page,'Orders é.azweave'),/# my edit/)

    // A link followed in the open tab saves the current edit first.
    const flow='client -> api: Request\napi -> db: Read\r\n'
    await click('button[data-mode=code]')
    await click('#editor .cm-content')
    await page.keyboard.press('Control+End')
    await page.keyboard.insertText('\n# unsaved edit\n')
    await page.evaluate(next=>{location.href=next},await encodeLink({name:'Flow.d2',text:flow},site.url))
    await add()
    await file('Flow.d2')
    await same('Flow.d2',flow)
    assert.match(await stored(page,'Orders é 2.azweave'),/# unsaved edit/)

    // Cancel, Escape and links that cannot be read keep nothing.
    const library=await names(),refused=await encodeLink({name:'Refused.d2',text:'a -> b\n'},site.url)
    for(const leave of [()=>ask.getByRole('button',{name:'Cancel'}).click(),()=>page.keyboard.press('Escape')]){
      await visit(refused)
      await ask.filter({hasText:'Refused.d2'}).waitFor()
      await leave()
      await ask.waitFor({state:'detached'})
    }
    for(const [bad,message] of [[refused.slice(0,-8),/damaged or incomplete/],[refused.replace('#open=1.','#open=9.'),/newer version/],[site.url+'/#open=1.%3Cscript%3E',/damaged/]]){
      await visit(bad)
      await $('body > output').filter({hasText:message}).waitFor()
      assert.equal(await ask.count(),0)
      assert.equal(await page.evaluate(()=>location.hash),'')
    }
    assert.deepEqual(await names(),library)

    // The same link waiting in two tabs: both are kept.
    const twice=await encodeLink({name:'Twice.d2',text:'x -> y\n'},site.url),other=await context.newPage()
    watch(other,errors)
    await visit(twice)
    await ask.waitFor()
    await other.goto(twice)
    await other.locator('#linkDialog').waitFor()
    await add()
    await file('Twice.d2')
    await other.locator('#linkDialog').getByRole('button',{name:'Add',exact:true}).click()
    await other.locator('#fileSwitch[data-filename="Twice 2.d2"]').waitFor()
    await other.close()
    assert.equal(await stored(page,'Twice 2.d2'),'x -> y\n')

    // Markup in a name or a design is only text.
    await visit(await encodeLink({name:"Safe 'onload' & name.d2",text:'a: "<img src=x onerror=window.ran=1>"\n'},site.url))
    await ask.filter({hasText:"Safe 'onload' & name.d2"}).waitFor()
    await add()
    await file("Safe 'onload' & name.d2")
    assert.equal(await page.evaluate(()=>window.ran),undefined)
    const encoded=url.split('#')[1]
    for(const sent of requests)assert.ok(!sent.includes(encoded)&&!decodeURIComponent(sent).includes(marker),'A request carried the design.')
    assert.deepEqual(errors,[])
  }finally{
    await context.close()
    site.close()
    fs.rmSync(temp,{recursive:true,force:true})
  }
}
