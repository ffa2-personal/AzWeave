import assert from 'node:assert/strict'
import {readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {blankAzWeave} from '../src/core/azweave.mjs'
import {readViews} from '../src/core/named-views.mjs'
import {readStory} from '../src/core/story-source.mjs'

export async function checkViews(browser,base,dir){
  for(const ext of ['azweave','d2']){
    const name='Visual walkthrough.'+ext,file=join(dir,name)
    const page=await browser.newPage({viewport:{width:1360,height:850}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(10000)
    const loc=s=>page.locator(s),modal=loc('#studioDialog')
    const press=s=>loc(s).press('Enter')
    const field=name=>modal.getByLabel(name,{exact:true})
    const action=name=>modal.getByRole('button',{name,exact:true}).press('Enter')
    const go=p=>press(base.endsWith('#studio')?{home:'.previewBrand',explore:'#modebar .front .outline',design:'#go-design',present:'.storyChoice'}[p]:'#workspaces [data-page='+p+']')
    const read=()=>readFileSync(file,'utf8')
    const ready=async()=>{
      // A previous library entry can still have an enabled Present button during a switch.
      await loc('#fileSwitch[data-filename="'+name+'"]').waitFor({state:'attached'})
      await loc('#presentNow:enabled').waitFor({state:'attached'})
      await loc('#status:not(.busy)').waitFor({state:'attached'})
    }
    const settled=()=>loc('#saveViewSvg:enabled').waitFor({state:'attached'})
    async function view(title,hide){
      await loc('#perspective').selectOption('full')
      await settled()
      await press('#manageViews')
      await field('View name').fill(title)
      await modal.locator('input[value="'+hide+'"]').press('Space')
      await action('Save view')
      await modal.waitFor({state:'hidden'})
      await ready()
      await settled()
      assert.equal(await loc('#perspective option:checked').textContent(),title)
    }
    async function boardEditor(){
      if(!await loc('#designTools').isVisible())await press('[data-action=tools]')
      await press('#editBoards')
      await field('Board').waitFor()
    }
    async function createBoard(kind,title,label,from){
      await boardEditor()
      await field('Board type').selectOption(kind)
      await field('Board name').fill(title)
      await field('Component label').fill(label)
      if(kind==='scenarios')await field('Service icon').selectOption('azure.functions')
      await field('Connect from').selectOption(from)
      await action('Preview changes')
      await page.waitForFunction(()=>document.querySelector('#studioDialog .primary:enabled')||document.querySelector('#studioDialog .error').textContent)
      assert.equal(await modal.locator('.error').textContent(),'')
      assert.ok(await modal.locator('.boardPreview img').evaluate(async img=>{await img.decode();return img.naturalWidth>0}))
      assert.ok(!read().includes(label))
      await action('Save board')
      await ready()
      assert.ok(read().includes(label))
      assert.equal(await loc('#drawing .node').count(),3)
      assert.equal(await loc('#editBoards').evaluate(el=>el===document.activeElement),true)
    }
    try{
      const initial=(ext==='azweave'?blankAzWeave:'')+'# @layout elk\napi: Orders\ndb: Storage\nops: Confidential\napi -> db: Read\napi -> ops: Audit\n'
      writeFileSync(file,initial)
      await page.goto(base)
      await loc('#fileSwitch[data-filename]').waitFor({state:'attached'})
      await go('home')
      await page.getByRole('button',{name:'Open '+name,exact:true}).press('Enter')
      await ready()
      await go('explore')
      await view('Leadership','ops')
      await view('Operations','db')
      assert.equal(readViews(read()).length,2)
      // A separate edit of the same source must reach every projection.
      await page.goto('about:blank')
      writeFileSync(file,read().replace('api: Orders','api: Fulfilment'))
      await page.goto(base)
      await ready()
      await go('explore')
      const unchanged=read()
      for(const [key,hidden] of [['view-1','Confidential'],['view-2','Storage']]){
        await loc('#perspective').selectOption(key)
        await settled()
        const drawing=await loc('#exploreCanvas').textContent()
        assert.match(drawing,/Fulfilment/)
        assert.ok(!drawing.includes(hidden))
        const dl=page.waitForEvent('download')
        await press('#saveViewSvg')
        const svg=readFileSync(await (await dl).path(),'utf8')
        assert.ok(svg.includes('Fulfilment')&&!svg.includes(hidden))
      }
      assert.equal(read(),unchanged)
      await go('design')
      await createBoard('scenarios','Candidate','Worker','api')
      await createBoard('scenarios','Alternative','Alternate','db')
      await createBoard('steps','Ingest','Collector','api')
      await createBoard('steps','Publish','Dashboard','proposal_3')
      await page.reload()
      await ready()
      await go('present')
      if(!base.endsWith('#studio')||await loc('#sceneEditor').isHidden())await press('#storyTop [aria-label="Edit story"]')
      const mode=loc('#sceneMode')
      const frame=async word=>{
        await page.waitForFunction(word=>{const img=document.querySelector('#sceneImage');return !img.hidden&&decodeURIComponent(img.src).includes(word)},word)
        return decodeURIComponent(await loc('#sceneImage').getAttribute('src'))
      }
      await mode.selectOption('view-1')
      assert.ok(!(await frame('Fulfilment')).includes('Confidential'))
      await press('#sceneAdd')
      await mode.selectOption('view-2')
      assert.ok(!(await frame('Confidential')).includes('Storage'))
      await press('#sceneAdd')
      await mode.selectOption('["scenarios","Alternative"]')
      assert.ok(!(await frame('Alternate')).includes('Worker'))
      const last='["steps","Publish"]'
      await mode.selectOption(last)
      assert.ok((await frame('Dashboard')).includes('Collector'))
      await press('#storySave')
      await ready()
      assert.equal(readStory(read())[0].view,'view-1')
      assert.equal(readStory(read())[1].view,'view-2')
      assert.equal(readStory(read())[2].board,last)
      const linked=read()
      await press('#undo')
      await ready()
      assert.deepEqual(readStory(read()),[])
      await press('#redo')
      await ready()
      assert.equal(read(),linked)
      await press('#export')
      const deck=page.waitForEvent('download')
      await press('#studioDialog [data-format=story]')
      const html=readFileSync(await (await deck).path(),'utf8')
      const images=[...html.matchAll(/<img src="([^"]+)"/g)].map(m=>decodeURIComponent(m[1]))
      assert.ok(images[0].includes('Fulfilment')&&!images[0].includes('Confidential'))
      assert.ok(images[1].includes('Confidential')&&!images[1].includes('Storage'))
      assert.ok(images[2].includes('Dashboard')&&images[2].includes('Collector'))
      await page.reload()
      await ready()
      await go('present')
      await press('#storyPlay')
      await frame('Fulfilment')
      await page.keyboard.press('ArrowRight')
      assert.ok(!(await frame('Confidential')).includes('Storage'))
      await page.keyboard.press('ArrowRight')
      assert.ok((await frame('Dashboard')).includes('Collector'))
      await press('#storyStop')
      await go('design')
      await boardEditor()
      await field('Board').selectOption(last)
      const saved=read()
      let warning
      page.once('dialog',d=>{warning=d.message();return d.dismiss()})
      await action('Delete board')
      assert.match(warning,/linked scenes/)
      await page.keyboard.press('Escape')
      assert.equal(read(),saved)
      assert.deepEqual(errors,[])
      console.log('PASS: Saved views, export, scenarios, cumulative steps, playback and deletion guard in '+ext)
    }catch(e){
      console.error(errors,await modal.innerText().catch(()=>''),await loc('#syntaxError').textContent())
      throw e
    }finally{
      await page.close()
      rmSync(file,{force:true})
    }
  }
}
