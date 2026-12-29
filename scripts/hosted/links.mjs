import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {encodeLink} from '../../src/core/studio-link.mjs'
import {readCopy} from '../../src/core/studio-origin.mjs'
import {sha256} from '../../src/core/digest.mjs'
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
    const {$,click,file,code,download}=driver(page),ask=$('#linkDialog')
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
    assert.equal(await ask.locator('li').count(),0)
    await add()
    await file('Orders é.azweave')
    await same('Orders é.azweave',native)
    await page.reload()
    await file('Orders é.azweave')
    assert.equal(await ask.count(),0,'A reload does not ask again.')
    if(await $('#draftNotice').count())await click('#draftNotice .primary')

    // The status bar says that this is a copy and how its edits get back.
    const copyState=$('.copyState')
    await copyState.filter({hasText:'Copy of Orders é · No edits yet'}).click()
    assert.match(await $('#studioDialog').textContent(),/not changed this copy[\s\S]*does not change until your assistant saves/)
    const [sent]=await Promise.all([page.waitForEvent('download'),$('#studioDialog').getByRole('button',{name:'Download file'}).click()])
    assert.deepEqual(readCopy(fs.readFileSync(await sent.path(),'utf8')),{text:native,origin:{name:'Orders é.azweave',revision:sha256(native)}})

    // The same link again adds a copy and keeps the edited original.
    await code('\n# my edit\n')
    await copyState.filter({hasText:'Edits not returned'}).click()
    // One step copies the request and the stamped source. A later edit asks again.
    await page.evaluate(()=>{navigator.clipboard.writeText=async text=>{window.pasted=text}})
    await $('#studioDialog').getByRole('button',{name:'Copy edits for assistant'}).click()
    await $('#studioDialog .copyMessage').filter({hasText:'Copied'}).waitFor()
    const pasted=await page.evaluate(()=>window.pasted),block=/^(`{3,})\n([\s\S]*)\n\1\n$/m.exec(pasted)
    assert.match(pasted,/compare_studio_copy[\s\S]*ask before you save/)
    assert.deepEqual(readCopy(block[2]+'\n'),{text:await stored(page,'Orders é.azweave'),origin:{name:'Orders é.azweave',revision:sha256(native)}})
    await page.keyboard.press('Escape')
    await copyState.filter({hasText:'Edits exported'}).waitFor()
    await page.reload()
    await copyState.filter({hasText:'Edits exported'}).waitFor()
    await code('\n# one more\n')
    await copyState.filter({hasText:'Edits not returned'}).waitFor()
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

    // Attached notes are counted before Add and land on their components.
    const note={id:'checks',kind:'code',language:'sql',title:'SQL <b>checklist</b>',content:'SELECT 1',target:{node:'db'}}
    const noted='api -> db: Read\n'
    await visit(await encodeLink({name:'Noted.d2',text:noted,documentation:[note,{...note,id:'second',title:'Second',target:{node:'api'}}]},site.url))
    await ask.filter({hasText:'It includes 2 attached notes and snippets:'}).waitFor()
    assert.deepEqual(await ask.locator('li').allTextContents(),['SQL <b>checklist</b>','Second'])
    await add()
    await file('Noted.d2')
    assert.deepEqual(JSON.parse(await stored(page,'Noted.d2','documentation')).items.map(i=>i.target.node),['db','api'])
    await $('#drawing g.node[data-id="db"]').click()
    await $('#inspectorBody .counter').filter({hasText:/^1$/}).first().waitFor()

    // A download names the version it came from. The stored design does not.
    await code('\n# studio edit\n')
    const returned=readCopy(String(await download('d2')))
    assert.deepEqual(returned,{text:await stored(page,'Noted.d2'),origin:{name:'Noted.d2',revision:sha256(noted)}})
    assert.match(returned.text,/# studio edit/)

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
