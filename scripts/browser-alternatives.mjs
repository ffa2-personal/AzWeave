import {navigateStudio} from './browser-navigation.mjs'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,readdirSync,rmSync} from 'node:fs'
import {join} from 'node:path'

// Review → Compare. The caller provides a fresh server with its own library.
export async function checkAlternatives(browser,base,dir){
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  page.setDefaultTimeout(15000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(r.url().startsWith('http')&&!r.url().startsWith(base+'/'))errors.push(r.url())})
  const loc=s=>page.locator(s)
  const a='Orders API (App Service).azweave',b='Orders API (Container Apps).azweave',plain='Alternative plain.d2'
  const read=name=>readFileSync(new URL('../examples/'+name,import.meta.url),'utf8')
  const files={[a]:read(a),[b]:read(b).replace('recovery-point: "15m"','recovery-point: "5m"'),[plain]:'api: API\ndb: Database\napi -> db: Query\n'}
  const picker=loc('#ideaList select[aria-label="Alternative B"]')
  const rules=side=>loc(`#ideaList [data-side=${side}]`).evaluateAll(els=>els.map(el=>el.dataset.finding))
  const warnings=()=>loc('#ideaList [data-warning]').evaluateAll(els=>els.map(el=>el.dataset.warning))
  const compare=async name=>{
    await picker.selectOption(name)
    await loc('#ideaList [data-differences]').waitFor()
  }
  const companion=acceptance=>JSON.stringify({schemaVersion:1,requirements:[{id:'orders-recovery',statement:'Orders survive a zone outage.',
    kind:'quality',priority:'mandatory',status:'agreed',acceptance}]})
  const json=(name,text)=>({name,mimeType:'application/json',buffer:Buffer.from(text)})
  for(const name of [b,plain])writeFileSync(join(dir,name),files[name])
  try{
    await page.goto(base)
    await loc('#file').setInputFiles({name:a,mimeType:'text/plain',buffer:Buffer.from(files[a])})
    await loc('dialog[open] form button.primary:text-is("Import")').click()
    await page.waitForFunction(n=>document.querySelector('#fileSwitch').dataset.filename===n&&document.querySelector('#drawing > svg')?.d2?.model,a)
    await navigateStudio(page,'review')
    await loc('[data-review-tab=compare]').click()
    await picker.waitFor()
    assert.ok(!(await picker.locator('option').allTextContents()).includes(a))
    await compare(b)
    assert.deepEqual(await warnings(),['different-goals'])
    assert.match(await loc('#ideaList [data-warning]').innerText(),/recovery-point \(A: 15m, B: 5m\)/)
    assert.match(await loc('#ideaList [data-differences]').innerText(),/api: service azure\.app-service → azure\.container-apps/)
    assert.ok((await rules('a')).includes('web-baseline'))
    assert.ok(!(await rules('b')).includes('web-baseline'))
    assert.ok((await rules('both')).includes('restore'))
    // Both drawings are self-contained images that actually decode.
    await page.waitForFunction(()=>{
      const images=[...document.querySelectorAll('#ideaList .alternativeFrame img')]
      return images.length===2&&images.every(i=>i.complete&&i.naturalWidth>0)
    })
    // They use the same service cards as the canvas.
    assert.deepEqual(await loc('#ideaList .alternativeFrame img').evaluateAll(els=>els.map(i=>
      new DOMParser().parseFromString(decodeURIComponent(i.src.slice(i.src.indexOf(',')+1)),'image/svg+xml').querySelectorAll('.serviceCard').length)),[2,2])
    const why=loc('#ideaList [data-side=a] details').first()
    await why.locator('summary').click()
    assert.ok(await why.locator('a[href^="https://learn.microsoft.com/"]').count())
    if(process.env.AZWEAVE_SHOTS)await page.screenshot({path:join(process.env.AZWEAVE_SHOTS,'compare.png')})
    // A companion for B alone is flagged, then compared once A has one too.
    await loc('#ideaList input[type=file]').setInputFiles(json('b.spec.json',companion('A restore test loses no orders.')))
    await loc('#ideaList [data-warning=missing-companion]').waitFor()
    await navigateStudio(page,'requirements')
    await loc('#specFile').setInputFiles(json('a.spec.json',companion('A restore test loses 15 minutes of orders.')))
    await loc('#ideaBody [data-requirement=orders-recovery]').waitFor()
    await navigateStudio(page,'review')
    await loc('[data-review-tab=compare]').click()
    await loc('#ideaList [data-requirement-differs=orders-recovery]').waitFor()
    assert.equal(await picker.inputValue(),b)
    assert.deepEqual((await warnings()).sort(),['different-goals','different-requirements'])
    // A D2 side has no requirements to compare.
    await compare(plain)
    assert.deepEqual(await warnings(),['graph-only'])
    assert.equal(await loc('#ideaList').getByRole('button',{name:'Select companion for B'}).count(),0)
    await page.setViewportSize({width:390,height:844})
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    const field=await picker.boundingBox(),note=await loc('#ideaList [data-alternative-setup] .fine').boundingBox()
    assert.ok(note.y>=field.y+field.height,'The note must not overlap the file picker.')
    if(process.env.AZWEAVE_SHOTS)await page.screenshot({path:join(process.env.AZWEAVE_SHOTS,'compare-narrow.png')})
    // Comparing never writes.
    for(const [name,text] of Object.entries(files))assert.equal(readFileSync(join(dir,name),'utf8'),text)
    assert.ok(!readdirSync(dir).some(name=>name.endsWith('.spec.json')))
    assert.deepEqual(errors,[])
    console.log('PASS: Studio alternatives, drawings, warnings, companions, D2 limits, narrow reflow and no writes.')
  }finally{
    await page.close()
    for(const name of Object.keys(files))rmSync(join(dir,name),{force:true})
  }
}
