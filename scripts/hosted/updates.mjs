import assert from 'node:assert/strict'
import http from 'node:http'
import {once} from 'node:events'
import {serve} from './serve.mjs'
import {driver,siteFiles,siteHeaders,stored,watch} from './studio.mjs'

// The same build with other script names, as the next deployment would have.
function nextVersion(files){
  const names=[...files.keys()].filter(name=>name.startsWith('/assets/'))
  const renamed=text=>names.reduce((text,name)=>text.replaceAll(name,name.replace(/[\da-f]{16}/,hash=>[...hash].reverse().join(''))),text)
  return new Map([...files].map(([name,{type,body}])=>[renamed(name),
    /html|javascript/.test(type)&&!name.includes('offline')?{type,body:renamed(body.toString())}:{type,body}]))
}

// Deploying or rolling back replaces every file. Open tabs and drafts survive.
export async function checkUpdate(browser){
  const a=siteFiles('dist-web'),b=nextVersion(a),live=new Map(a)
  const deploy=files=>{live.clear();for(const [name,file] of files)live.set(name,file)}
  const site=await serve(live,siteHeaders('dist-web')),context=await browser.newContext({viewport:{width:1440,height:900}})
  try{
    const page=await context.newPage(),errors=[]
    watch(page,errors)
    page.setDefaultTimeout(15000)
    const {click,file,code,$}=driver(page),name='Update.d2'
    const script=()=>page.evaluate(()=>document.querySelector('script[src]').getAttribute('src'))
    const app=files=>[...files.keys()].find(path=>path.startsWith('/assets/app-'))
    assert.notEqual(app(a),app(b))
    const cached=async path=>(await fetch(site.url+path)).headers.get('cache-control')
    assert.equal(await cached(app(a)),'public, max-age=31536000, immutable')
    for(const path of ['/','/index.html'])assert.equal(await cached(path),'no-cache')

    await page.goto(site.url)
    await file('Orders platform.azweave')
    await click('#draftNotice .primary')
    await $('#file').setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from('# @layout elk\nclient -> api\n')})
    await click('dialog[open] form button.primary:text-is("Import")')
    await file(name)
    await code('\n# edit in A\n')
    deploy(b)
    assert.equal((await fetch(site.url+app(a))).status,404)
    // The open tab keeps drawing, and starts its TALA worker only now.
    await code('\n# edit during the update\n')
    await click('button[data-mode=split]')
    const layout=text=>page.waitForFunction(text=>document.querySelector('#layoutBadge').textContent===text,text,{timeout:30000})
    await layout('D2 · ELK')
    await click('#editor .cm-content')
    await page.keyboard.press('Control+Home')
    // The first line is the layout: replace it.
    await page.keyboard.press('Shift+End')
    await page.keyboard.insertText('# @layout tala')
    await layout('D2 · TALA')
    await $('#status:not(.busy)').waitFor({state:'attached'})
    // The viewer template belongs to the old version, so nothing is mixed.
    page.once('dialog',dialog=>dialog.accept())
    await click('#export')
    await click('#studioDialog [data-format=html]')
    await page.getByText('AzWeave was updated. Reload the page, then export again.').waitFor()
    const missing=errors.splice(0)
    assert.ok(missing.every(text=>/404/.test(text)),missing.join('\n'))
    const text=await stored(page,name)
    assert.match(text,/^# @layout tala[\s\S]*# edit in A[\s\S]*# edit during the update/)

    await page.reload()
    await file(name)
    assert.equal(await script(),app(b))
    assert.equal(await stored(page,name),text)
    await code('\n# edit in B\n')
    const later=await stored(page,name)
    deploy(a)
    await page.reload()
    await file(name)
    assert.equal(await script(),app(a))
    assert.equal(await stored(page,name),later)
    assert.match(later,/# edit in B/)
    assert.deepEqual(errors,[])
  }finally{
    await context.close()
    site.close()
  }
}

// An imported file is untrusted: nothing in it runs or reaches another host.
export async function checkUnsafe(browser){
  let hits=0
  const outside=http.createServer((_,res)=>{hits++;res.end()}).listen(0,'127.0.0.1')
  await once(outside,'listening')
  const remote=`http://127.0.0.1:${outside.address().port}/pixel.png`
  const site=await serve(siteFiles('dist-web'),siteHeaders('dist-web')),context=await browser.newContext({viewport:{width:1440,height:900}})
  try{
    const page=await context.newPage()
    page.setDefaultTimeout(15000)
    let dialogs=0
    page.on('dialog',dialog=>{dialogs++;dialog.dismiss()})
    const {$,click,file}=driver(page)
    await page.goto(site.url)
    await file('Orders platform.azweave')
    await click('#draftNotice .primary')
    const load=async(name,text)=>{
      await $('#file').setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from(text)})
      await click('dialog[open] form button.primary:text-is("Import")')
      await $(`#fileSwitch[data-filename="${name}"]`).waitFor()
    }
    // D2 refuses a script link; Studio shows why and draws nothing.
    await load('Link.d2','# @layout elk\ngo: Click me {link: "javascript:window.ran=1;alert(1)"}\n')
    await $('#syntaxError').filter({hasText:'unsafe URL scheme'}).waitFor({state:'attached'})
    await load('Unsafe.d2',`# @layout elk
script: "<script>window.ran=2;alert(2)</script><img src=x onerror='window.ran=3'>"
remote: Remote {icon: "${remote}"}
picture: Picture {shape: image; icon: "${remote}"}
note: |md
  <img src="${remote}" onerror="window.ran=4" /> <a href="javascript:window.ran=5">text link</a> [md link](javascript:window.ran=6)
|
script -> remote -> picture -> note
`)
    await file('Unsafe.d2')
    await $('#drawing [data-id="note"]').waitFor()
    for(const text of ['text link','md link']){
      const link=$('#drawing').getByText(text)
      if(await link.count())await link.first().click({force:true})
    }
    await page.waitForTimeout(500)
    assert.equal(await page.evaluate(()=>window.ran),undefined)
    assert.equal(dialogs,0)
    assert.equal(await page.locator('#drawing script,#drawing [onerror],#drawing [href^="javascript:" i]').count(),0)
    assert.equal(hits,0,'A diagram must not contact another host.')
    assert.equal(new URL(page.url()).origin,site.url)
  }finally{
    await context.close()
    site.close()
    outside.closeAllConnections()
    outside.close()
  }
}
