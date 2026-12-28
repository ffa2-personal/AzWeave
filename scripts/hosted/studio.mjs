import {navigateStudio} from '../browser-navigation.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {serve} from './serve.mjs'

const types={html:'text/html; charset=utf-8',js:'text/javascript',css:'text/css',svg:'image/svg+xml',woff2:'font/woff2',txt:'text/plain',png:'image/png',xml:'application/xml'}
// Reads the web build that will be deployed, the way Static Web Apps serves it.
export function siteFiles(dir){
  const files=new Map()
  for(const entry of fs.readdirSync(dir,{recursive:true}).map(String)){
    const path=join(dir,entry),name='/'+entry.replaceAll('\\','/')
    if(!fs.statSync(path).isFile()||name==='/staticwebapp.config.json')continue
    files.set(name,{type:types[name.split('.').pop()],body:fs.readFileSync(path)})
  }
  files.set('/',files.get('/index.html'))
  return files
}
// The headers of the first matching route are added to the global ones.
export function siteHeaders(dir){
  const {globalHeaders,routes=[]}=JSON.parse(fs.readFileSync(join(dir,'staticwebapp.config.json'),'utf8'))
  return path=>({...globalHeaders,...routes.find(({route})=>route.endsWith('*')?path.startsWith(route.slice(0,-1)):path===route)?.headers})
}

// Read the browser's library directly, not through the app under test.
export const stored=(page,name,field='text')=>page.evaluate(([name,field])=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('azweave')
  open.onerror=()=>reject(open.error)
  open.onsuccess=()=>{
    const request=open.result.transaction('diagrams').objectStore('diagrams').get(name.toLowerCase())
    request.onsuccess=()=>{open.result.close();resolve(request.result?.[field])}
    request.onerror=()=>reject(request.error)
  }
}),[name,field])

export function driver(page){
  const $=selector=>page.locator(selector),click=selector=>$(selector).click()
  const wait=async()=>{
    await $('#presentNow:enabled').waitFor({state:'attached'})
    await $('#status:not(.busy)').waitFor({state:'attached'})
  }
  return {$,click,wait,
    async file(name){await $(`#fileSwitch[data-filename="${name}"]`).waitFor();await wait()},
    async download(format){
      await click('#export')
      const done=page.waitForEvent('download')
      done.catch(()=>{})
      await click(`#studioDialog [data-format=${format}]`)
      return fs.readFileSync(await (await done).path())
    },
    async code(text){
      await click('button[data-mode=code]')
      await click('#editor .cm-content')
      await page.keyboard.press('Control+End')
      await page.keyboard.insertText(text)
      await wait()
    }}
}
// Firefox reports one refused eval when the page loads. Its source is not
// identified; Edge and Chrome report none.
export const watch=(page,errors)=>{
  const add=text=>{if(!/'eval'[\s\S]*'wasm-unsafe-eval'/.test(text))errors.push(text)}
  page.on('pageerror',e=>add(e.message))
  page.on('console',m=>{if(m.type()==='error')add(m.text())})
}
export const target=()=>process.argv.find(arg=>arg.startsWith('--url='))?.slice(6)

export async function checkStudio(browser){
  let site,url=target()
  if(!url){
    site=await serve(siteFiles('dist-web'),siteHeaders('dist-web'))
    url=site.url
  }
  const context=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true})
  try{
    const page=await context.newPage(),errors=[],requests=[]
    watch(page,errors)
    context.on('request',r=>requests.push({method:r.method(),url:r.url(),body:r.postData()}))
    page.setDefaultTimeout(15000)
    const {$,click,wait,file,download,code}=driver(page)
    const status=()=>$('#status span').textContent()
    await page.goto(url)

    // A first visit opens the synthetic example and says where drafts live.
    await file('Orders platform.azweave')
    assert.equal(await status(),'Saved in this browser')
    assert.equal(await stored(page,'Orders platform.azweave'),fs.readFileSync('examples/Orders platform (zone-redundant).azweave','utf8'))
    const notice=$('#draftNotice')
    await notice.filter({hasText:'AzWeave turns a customer conversation into a reviewable Azure recommendation. It is an independent project, not a Microsoft product. Your diagrams stay in this browser. Anyone using this browser profile can open them. Clearing site data removes them, and the browser may remove them if space runs low or you don’t visit for a while. Download a copy to keep one.'}).waitFor()
    // A search engine renders the page as a first visitor, so the title must still describe the site.
    assert.equal(await page.title(),'AzWeave · Turn a customer conversation into a reviewable Azure recommendation')
    await notice.getByRole('button',{name:'Got it'}).click()
    assert.equal(await notice.count(),0)

    // Move a shape, connect two and edit a label on the canvas.
    const read=()=>stored(page,'Orders platform.azweave')
    await $('#drawing [data-id="platform.db"]').click()
    const before=await read(),box=await $('#drawing [data-id="platform.db"]').boundingBox()
    await page.mouse.move(box.x+20,box.y+20)
    await page.mouse.down()
    await page.mouse.move(box.x+65,box.y+20,{steps:6})
    await page.mouse.up()
    await page.waitForFunction(()=>document.querySelector('#status').classList.contains('busy')).catch(()=>{})
    await wait()
    const dragged=await read()
    assert.notEqual(dragged,before,'The drag saves a position.')
    const services=await page.evaluate(()=>document.querySelector('#drawing svg').d2.edges.map(e=>[e.src,e.dst]))
    const ids=await page.evaluate(()=>document.querySelector('#drawing svg').d2.model.services.map(s=>s.id))
    const [src,dst]=ids.flatMap(a=>ids.map(b=>[a,b])).find(([a,b])=>a!==b&&!services.some(([s,d])=>s===a&&d===b||s===b&&d===a))
    await click('button[data-tool=connect]')
    await $(`#drawing [data-id="${src}"]`).click()
    await $(`#drawing [data-id="${dst}"]`).click()
    await page.waitForFunction(([s,d])=>document.querySelector('#drawing svg')?.d2.edges.some(e=>e.src===s&&e.dst===d),[src,dst])
    await wait()
    const label=await page.evaluate(()=>document.querySelector('#drawing svg').d2.edges.find(e=>e.label)?.label)
    await $('#drawing').getByText(label,{exact:true}).first().dblclick()
    await $('#studioDialog input,#studioDialog textarea').first().fill('Priváte marker label')
    await $('#studioDialog .primary').click()
    await $('#drawing').getByText('Priváte marker label').first().waitFor()
    await wait()
    const edited=await read()

    // Everything reported as saved is there after a reload, with no notice.
    await page.reload()
    await file('Orders platform.azweave')
    assert.equal(await read(),edited)
    const drawn=await page.evaluate(()=>document.querySelector('#drawing svg').d2.edges.map(e=>[e.src,e.dst,e.label]))
    assert.ok(drawn.some(([s,d])=>s===src&&d===dst))
    assert.ok(drawn.some(([,,text])=>text==='Priváte marker label'))
    assert.equal(await notice.count(),0)

    // Import plain D2 under a private name, rename it and export every kind of file.
    const load=async(name,text)=>{
      await $('#file').setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from(text)})
      await $('dialog[open] form button.primary:text-is("Import")').click()
    }
    await load('Secret-marker.d2','# @layout elk\nclient -> api: marker-text\n')
    await file('Secret-marker.d2')
    await click('[data-action=tools]')
    await click('#rename')
    await $('dialog[open] form input').first().fill('Secret-marker two')
    await $('dialog[open] form button.primary').click()
    await file('Secret-marker two.d2')
    assert.equal(await stored(page,'Secret-marker.d2'),undefined)
    assert.match((await download('svg')).toString(),/<svg[\s\S]*marker-text/)
    assert.equal((await download('png')).subarray(1,4).toString(),'PNG')
    assert.match((await download('d2')).toString(),/client -> api: marker-text/)
    page.once('dialog',dialog=>dialog.accept())
    assert.match((await download('html')).toString(),/Content-Security-Policy/)
    // Attach a private note. It is saved beside the diagram and never sent.
    await $('#drawing [data-id="api"]').click()
    await page.getByRole('button',{name:/^Documentation/}).first().click()
    await $('#studioDialog').getByRole('button',{name:'Add note'}).click()
    await $('#studioDialog').getByLabel('Document ID').fill('marker-note')
    await $('#studioDialog').getByLabel('Title').fill('Marker note')
    await $('#studioDialog').getByLabel('Markdown').fill('marker-note-body')
    await $('#studioDialog').getByRole('button',{name:'Save documentation'}).click()
    await $('#studioDialog').getByText('Marker note').first().waitFor()
    assert.match(await stored(page,'Secret-marker two.d2','documentation'),/marker-note-body/)
    await page.keyboard.press('Escape')
    await load('Flow.mmd','flowchart LR\n A[Client] -->|HTTPS| B[API marker]')
    await file('Flow.d2')
    assert.match(await stored(page,'Flow.d2'),/API marker/)
    await code('\n# marker comment\n')
    assert.match(await stored(page,'Flow.d2'),/marker comment/)

    // Compare draws both designs, under the site's own content policy.
    await navigateStudio(page,'review')
    await click('[data-review-tab=compare]')
    await $('#ideaList select[aria-label="Alternative B"]').selectOption('Orders platform.azweave')
    await page.waitForFunction(()=>{
      const images=[...document.querySelectorAll('#ideaList .alternativeFrame img')]
      return images.length===2&&images.every(image=>image.complete&&image.naturalWidth>0)
    })
    await navigateStudio(page,'design')

    // A quiet tab follows edits made in another one.
    const second=await context.newPage()
    second.setDefaultTimeout(15000)
    await second.goto(url)
    const other=driver(second)
    await other.file('Flow.d2')
    await other.click('button[data-mode=code]')
    await code('# from the first tab\n')
    await second.locator('.cm-content').filter({hasText:'from the first tab'}).waitFor()
    // A tab with unsaved edits asks before anything is overwritten. The other
    // write lands in the same task as the edit, before this tab can save it.
    await click('#editor .cm-content')
    await page.keyboard.press('Control+End')
    const theirs='client -> api: theirs\n'
    await page.evaluate(text=>new Promise((resolve,reject)=>{
      document.execCommand('insertText',false,'# mine')
      const open=indexedDB.open('azweave')
      open.onsuccess=()=>{
        const tx=open.result.transaction('diagrams','readwrite'),records=tx.objectStore('diagrams'),request=records.get('flow.d2')
        request.onsuccess=()=>records.put({...request.result,text},'flow.d2')
        tx.oncomplete=()=>{open.result.close();resolve()}
        tx.onerror=()=>reject(tx.error)
      }
    }),theirs)
    await $('#conflictDialog').waitFor({state:'visible'})
    assert.match(await $('#conflictDialog').innerText(),/Changed in another tab/)
    assert.equal(await status(),'Not saved · changed in another tab')
    assert.equal(await stored(page,'Flow.d2'),theirs)
    assert.match(await $('.cm-content').innerText(),/# mine/)
    await click('#conflictLoad')
    await $('.cm-content').filter({hasText:'theirs'}).waitFor()
    await second.close()

    // Local-only features are gone; Settings can delete every draft.
    await click('#previewMenu')
    await $('#studioDialog .studioLink').filter({hasText:'Settings'}).click()
    const settings=await $('#studioDialog').innerText()
    assert.doesNotMatch(settings,/Connect assistant|Open local folder/)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Control+k')
    await $('#studioDialog input').fill('Connect assistant')
    assert.equal(await $('#studioDialog .studioLink').filter({hasText:'Connect assistant'}).count(),0)
    // The first Escape clears the search text.
    await $('#studioDialog input').fill('')
    await page.keyboard.press('Escape')
    await click('#previewMenu')
    await $('#studioDialog .studioLink').filter({hasText:'Settings'}).click()
    page.once('dialog',dialog=>dialog.accept())
    await $('#studioDialog .studioLink').filter({hasText:'Delete all drafts'}).click()
    await file('Orders platform.azweave')
    assert.equal(await stored(page,'Flow.d2'),undefined)
    assert.equal(await stored(page,'Orders platform.azweave'),fs.readFileSync('examples/Orders platform (zone-redundant).azweave','utf8'))

    // Private text stays local: only plain reads of the app's own files.
    const own=new URL(url).origin
    for(const request of requests){
      // In-memory addresses and the browser's own download panel are not network traffic.
      if(/^(blob|data|edge|chrome):/.test(request.url))continue
      assert.equal(new URL(request.url).origin,own,request.url)
      assert.equal(request.method,'GET',request.url)
      assert.equal(request.body,null)
      assert.doesNotMatch(decodeURIComponent(request.url),/marker|Flow|Orders/i)
    }
    assert.ok(requests.length>5)
    assert.deepEqual(errors,[])
  }finally{
    await context.close()
    site?.close()
  }
}

// A browser that refuses storage still opens, and says that nothing is saved.
export async function checkBlocked(browser){
  const site=await serve(siteFiles('dist-web'),siteHeaders('dist-web')),context=await browser.newContext()
  try{
    const page=await context.newPage(),errors=[]
    watch(page,errors)
    await page.addInitScript(()=>{
      const refuse=()=>{throw new DOMException('Denied','SecurityError')}
      IDBFactory.prototype.open=refuse
      Object.defineProperty(window,'localStorage',{get:refuse,configurable:true})
    })
    await page.goto(site.url)
    page.setDefaultTimeout(15000)
    const {$,click,file,code,download}=driver(page)
    await $('#draftNotice').filter({hasText:'This browser is blocking storage. Changes will not be saved.'}).waitFor()
    await file('Orders platform.azweave')
    const status=()=>$('#status').innerText()
    assert.equal(await status(),'Not saved · storage blocked')
    await click('#draftNotice .primary')
    // Studio still works, and the edit can be downloaded.
    await code('\n# unsaved edit\n')
    assert.equal(await status(),'Not saved · storage blocked')
    assert.match((await download('azweave')).toString(),/# unsaved edit/)
    // Leaving would lose it, so the browser asks first.
    const leave=async()=>{
      let asked=false
      const answer=dialog=>{asked=dialog.type()==='beforeunload';dialog.accept()}
      page.once('dialog',answer)
      await page.reload()
      page.off('dialog',answer)
      await file('Orders platform.azweave')
      await click('#draftNotice .primary')
      return asked
    }
    assert.equal(await leave(),true)
    // With nothing changed there is nothing to lose.
    assert.equal(await leave(),false)
    // A new diagram or a note alone is also worth asking about.
    await $('#file').setInputFiles({name:'New.d2',mimeType:'text/plain',buffer:Buffer.from('# @layout elk\na -> b\n')})
    await click('dialog[open] form button.primary:text-is("Import")')
    await file('New.d2')
    assert.equal(await leave(),true)
    await $('#drawing [data-id="platform.db"]').click()
    await page.getByRole('button',{name:/^Documentation/}).first().click()
    const panel=$('#studioDialog')
    await panel.getByRole('button',{name:'Add note'}).click()
    await panel.getByLabel('Document ID').fill('only-note')
    await panel.getByLabel('Title').fill('Only note')
    await panel.getByLabel('Markdown').fill('Kept in memory')
    await panel.getByRole('button',{name:'Save documentation'}).click()
    await panel.getByText('Only note').first().waitFor()
    assert.equal(await leave(),true)
    assert.deepEqual(errors,[])
  }finally{
    await context.close()
    site.close()
  }
}
