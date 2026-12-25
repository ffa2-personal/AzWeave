import assert from 'node:assert/strict'
import {readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

const board='["layers","details"]',deep='["layers","details","layers","deep"]'
const body='api: "Orders API" {link: layers.details}\ndb: "Orders DB"\napi -> db: Read {link: steps.Publish}\n'+
  'layers: {\n  details: {\n    worker: "Queue worker" {link: layers.deep}\n    home: "Overview" {link: _}\n    worker -> home\n    layers: {deep: {row: "Deep detail"}}\n  }\n}\nsteps: {Publish: {feed: "Report feed"}}\n'
const sources={
  azweave:'# azweave: 0.7\n# @layout elk\n'+body,
  d2:'# @layout elk\n'+body
}

// Boards open as read-only pages in Views, from the page list or a link.
export async function checkPages(browser,base,dir){
  for(const [ext,source] of Object.entries(sources)){
    const name='Pages.'+ext,plain='Plain.'+ext,only='Boards only.'+ext,story='Tall.'+ext
    const files=[name,plain,only,story].map(n=>join(dir,n)),errors=[]
    const head=source.slice(0,source.indexOf('api:'))
    writeFileSync(files[0],source)
    writeFileSync(files[1],head+'a -> b\n')
    writeFileSync(files[2],head+'layers: {first: {one: "Only board"}}\n')
    writeFileSync(files[3],head+'direction: down\n'+Array.from({length:14},(_,i)=>`n${i} -> n${i+1}`).join('\n')+
      '\n# @story [{"title":"First","caption":"","mode":"all","ids":[],"notes":""},{"title":"Second","caption":"","mode":"all","ids":[],"notes":""}]\n')
    const context=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true}),page=await context.newPage()
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(12000)
    const loc=s=>page.locator(s),picker=loc('#boardPage')
    const open=async file=>{
      await loc('.previewBrand').click()
      await page.getByRole('button',{name:'Open '+file,exact:true}).click()
      await loc('#fileSwitch[data-filename="'+file+'"]').waitFor({state:'attached'})
      await loc('#presentNow:enabled').waitFor({state:'attached'})
    }
    const views=()=>loc('#modebar .front .outline').filter({hasText:'Views'}).click()
    const shown=text=>loc('#exploreCanvas svg text').filter({hasText:text}).first().waitFor()
    const drawing=()=>loc('#exploreCanvas > svg').boundingBox()
    try{
      await page.goto(base)
      await open(name)
      assert.doesNotMatch(await loc('#notice').textContent(),/does not work in Studio/)

      // The page list works from the keyboard and leaves the source alone.
      await views()
      assert.deepEqual(await picker.locator('option').allTextContents(),['Base drawing','Layer · details','Layer · details / deep','Step · Publish'])
      await picker.focus()
      await page.keyboard.press('ArrowDown')
      await shown('Queue worker')
      assert.equal(await picker.inputValue(),board)
      assert.equal(await loc('#perspective').isVisible(),false)
      assert.equal(await loc('#pageNote').isVisible(),true)
      assert.equal(await loc('#pageBack').isVisible(),false)

      // Zoom keeps the point under the pointer, and a drag pans.
      const fitted=await drawing()
      const x=fitted.x+fitted.width*.3,y=fitted.y+fitted.height*.4
      await page.mouse.move(x,y)
      await page.keyboard.down('Control')
      const grow=async n=>{
        for(let i=0;i<n;i++){
          const {width}=await drawing()
          await page.mouse.wheel(0,-100)
          await page.waitForFunction(w=>document.querySelector('#exploreCanvas > svg').getBoundingClientRect().width>w,width)
        }
        return drawing()
      }
      // The drawing stays centred until it is taller than the window.
      const larger=await grow(5),near=await grow(2)
      await page.keyboard.up('Control')
      assert.ok(larger.height>737)
      assert.ok(Math.abs((y-near.y)/near.height-(y-larger.y)/larger.height)<.01,'zoom stays at the pointer')
      await page.mouse.down()
      await page.mouse.move(x-60,y-30,{steps:5})
      await page.mouse.up()
      assert.notDeepEqual(await drawing(),near)
      await loc('#exploreCanvas').focus()
      await page.keyboard.press('0')
      assert.ok(Math.abs((await drawing()).width-fitted.width)<1)

      // Follow links down, then return one page at a time.
      const link=title=>loc('#exploreCanvas .boardLink[aria-label^="Open"]').filter({hasText:title}).first()
      await link('Queue worker').click()
      await shown('Deep detail')
      assert.equal(await picker.inputValue(),deep)
      assert.match(await loc('#pageBack').textContent(),/Back to details/)
      assert.equal(await loc('#pageBack').evaluate(el=>el===document.activeElement),true)
      await page.keyboard.press('Enter')
      await shown('Queue worker')
      assert.equal(await loc('#pageBack').isVisible(),false)
      await link('Overview').focus()
      await page.keyboard.press('Enter')
      await shown('Orders API')
      assert.equal(await picker.inputValue(),'[]')
      assert.equal(await loc('#perspective').isVisible(),true)
      await loc('#pageBack').click()
      await shown('Queue worker')

      // The exported page is this board, without links into Studio.
      await loc('#export').click()
      const download=page.waitForEvent('download')
      await loc('#studioDialog .studioLink').filter({hasText:'View (.svg)'}).click()
      const file=await download,svg=readFileSync(await file.path(),'utf8')
      assert.equal(file.suggestedFilename(),'Pages - details.svg')
      assert.match(svg,/Queue worker/)
      assert.doesNotMatch(svg,/boardLink|root\.layers|Orders DB/)

      // Design opens a board from the link icon or the inspector.
      await loc('.viewsBack').click()
      await loc('#drawing .boardLink[aria-label="Open board details"]').click()
      await shown('Queue worker')
      await loc('.viewsBack').click()
      const box=await loc('#drawing g.node[data-id="api"] .shape').first().boundingBox()
      await page.mouse.click(box.x+box.width/2,box.y+box.height/2)
      assert.equal(await loc('#explorer').isVisible(),false,'a click on the shape selects it')
      await loc('#inspector .studioLink').filter({hasText:'Open board'}).click()
      await shown('Queue worker')
      await loc('.viewsBack').click()
      assert.equal(readFileSync(files[0],'utf8'),source,'opening boards never edits the design')

      await open(plain)
      await views()
      assert.equal(await picker.isVisible(),false)
      await open(only)
      await views()
      await shown('Only board')

      // Present: zoom, pan and reset with the mouse and keyboard.
      await open(story)
      await loc('.storyChoice').click()
      await loc('#storyPlay').click()
      const image=loc('#sceneImage'),frame=loc('#sceneFrame')
      await page.waitForFunction(()=>document.querySelector('#sceneImage').naturalWidth>0)
      const size=()=>image.evaluate(el=>{const r=el.getBoundingClientRect();return [r.x,r.y,r.width].map(Math.round)})
      const fit=await size(),area=await frame.boundingBox()
      await page.mouse.move(area.x+area.width/2,area.y+area.height/4)
      await page.keyboard.down('Control')
      for(let i=0;i<5;i++)await page.mouse.wheel(0,-100)
      await page.keyboard.up('Control')
      await page.waitForFunction(()=>document.querySelector('#sceneFrame').classList.contains('zoomed'))
      await page.waitForTimeout(100)
      const zoomed=await size()
      assert.ok(zoomed[2]>fit[2]*2)
      await page.mouse.down()
      await page.mouse.move(area.x+area.width/2+80,area.y+area.height/4+40,{steps:4})
      await page.mouse.up()
      const dragged=await size()
      assert.ok(Math.abs(dragged[0]-zoomed[0]-80)<3,'the scene follows the pointer')
      await page.keyboard.press('Shift+ArrowDown')
      assert.ok((await size())[1]<dragged[1])
      await page.keyboard.press('0')
      assert.deepEqual(await size(),fit)
      await page.keyboard.press('+')
      assert.ok((await size())[2]>fit[2])
      const progress=()=>loc('#sceneProgress').textContent(),before=await progress()
      await page.keyboard.press('ArrowRight')
      assert.notEqual(await progress(),before,'plain arrows still change scene')
      assert.deepEqual((await size())[2],fit[2],'a new scene starts fitted')
      // Zoom controls fade while the presenter is idle.
      await page.waitForFunction(()=>getComputedStyle(document.querySelector('.stageZoom')).opacity==='0')
      await page.mouse.move(area.x+area.width/2,area.y+area.height/2)
      await page.waitForFunction(()=>getComputedStyle(document.querySelector('.stageZoom')).opacity==='1')
      await loc('.stageZoom [aria-label="Zoom in"]').click()
      assert.ok((await size())[2]>fit[2])
      await loc('#storyStop').click()
      assert.equal(await frame.evaluate(el=>el.classList.contains('zoomed')),false)

      // The exported presentation has no scripts. Actual size scrolls instead.
      await loc('#export').click()
      const deck=page.waitForEvent('download')
      await loc('#studioDialog [data-format=story]').click()
      const viewer=await context.newPage()
      await viewer.setContent(readFileSync(await (await deck).path(),'utf8'))
      const slide=viewer.locator('section img').first()
      const small=(await slide.boundingBox()).height
      await viewer.locator('header input').check()
      assert.ok((await slide.boundingBox()).height>small*1.5)
      await viewer.close()
      assert.deepEqual(errors,[])
      console.log('PASS: Boards open as pages from the list, links and inspector; Present zooms, pans and resets in '+ext)
    }catch(e){
      console.error(errors)
      await page.screenshot({path:join(dir,'pages-failure.png')}).catch(()=>{})
      throw e
    }finally{
      await context.close()
      for(const f of files)rmSync(f,{force:true})
    }
  }
}
