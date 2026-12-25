import assert from 'node:assert/strict'
import {readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {navigateStudio} from './browser-navigation.mjs'

// Opening the inspector keeps the selection in view, and record icons show status.
export async function checkInspector(browser,base,dir){
  const page=await browser.newPage({viewport:{width:1490,height:900}})
  const errors=[],wide='Wide.d2',records='Records.azweave'
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(12000)
  writeFileSync(join(dir,wide),'# @layout elk\ndirection: right\n'+[...'abcdefgh'].map(id=>`${id}: "Service ${id}"`).join('\n')+'\na -> b -> c -> d -> e -> f -> g -> h\n')
  const statuses=['agreed','proposed','rejected','superseded']
  writeFileSync(join(dir,records),'# azweave: 0.7\n# @layout elk\napi: Orders {service: azure.app-service}\ndecisions: {\n'+
    statuses.map(s=>`  d-${s}: "Choice ${s}" {status: ${s}; on: api}`).join('\n')+
    '\n}\nquestions: {\n  q-open: "Still open?" {status: open; on: api}\n  q-dropped: "No longer asked?" {status: dropped; on: api}\n}\n')
  const node=id=>page.locator(`#drawing g.node[data-id="${id}"]`)
  const open=async(name,id)=>{
    await page.locator('.previewBrand').click()
    await page.getByRole('button',{name:'Open '+name,exact:true}).click()
    await node(id).waitFor()
    if(await page.locator('#inspector').isVisible())await page.locator('.inspectorTop [data-action=inspector]').click()
  }
  const settle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
  const box=selector=>page.locator(selector).first().evaluate(el=>{const {left,right,top,bottom}=el.getBoundingClientRect();return {left,right,top,bottom}})
  const shape=id=>box(`#drawing g.node[data-id="${id}"]`)
  const percent=()=>page.locator('#percent').textContent()
  const select=async id=>{
    const r=await shape(id)
    await page.mouse.click((r.left+r.right)/2,(r.top+r.bottom)/2)
    await page.locator('#inspector').waitFor()
    await settle()
    return r
  }
  const visible=async id=>{
    const r=await shape(id),area=await box('#canvas'),bar=await box('#floatBar')
    assert.ok(r.left>=area.left&&r.right<=area.right&&r.top>=area.top&&r.bottom<=area.bottom,`${id} is in view`)
    assert.ok(r.left>=bar.right||r.right<=bar.left||r.bottom<=bar.top||r.top>=bar.bottom,`${id} is clear of the toolbar`)
    return r
  }
  try{
    await page.goto(base)
    for(const [id,still] of [['a',true],['d',true],['h',false]]){
      await open(wide,id)
      await page.locator('#modebar [data-action=fit]').click()
      await settle()
      const zoom=await percent(),before=await select(id),after=await visible(id)
      assert.equal(await percent(),zoom,'the zoom is unchanged')
      if(still)assert.ok(Math.abs(after.left-before.left)<2,`${id} was already visible and stays put`)
      else assert.ok(after.left<before.left,'a box under the inspector moves into view')
      // Closing and opening again does not drift.
      await page.locator('.inspectorTop [data-action=inspector]').click()
      await settle()
      await page.locator('#modebar [data-action=inspector]').click()
      await settle()
      assert.ok(Math.abs((await visible(id)).left-after.left)<2,'reopening keeps the box in place')
    }
    assert.doesNotMatch(readFileSync(join(dir,wide),'utf8'),/@azweave/,'selecting moves no box')

    await open(records,'api')
    await select('api')
    const icons=await page.locator('#inspectorBody .piece').filter({hasText:'Related work'}).locator('.studioLink').evaluateAll(rows=>
      Object.fromEntries(rows.map(row=>[row.querySelector('small').textContent,row.querySelector('svg').innerHTML])))
    const labels=[...statuses.map(s=>s+' decision'),'dropped','Open question']
    for(const label of labels)assert.ok(icons[label],label)
    assert.equal(new Set(labels.map(label=>icons[label])).size,labels.length,'every status has its own icon')
    assert.deepEqual(errors,[])
    console.log('PASS: Opening the inspector keeps the selected box in view at the same zoom; record icons show status.')
  }finally{
    await page.close()
    for(const f of [wide,records])rmSync(join(dir,f),{force:true})
  }
}

// Views → Check layout reports board text that Present would show too small.
export async function checkBoardText(browser,base,dir){
  const page=await browser.newPage({viewport:{width:1490,height:900}})
  const errors=[],name='Board text.d2'
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(12000)
  const lines=Array.from({length:90},(_,i)=>`      SELECT ${i} FROM orders`).join('\n')
  writeFileSync(join(dir,name),`# @layout elk\na -> b: request\nlayers: {\n  code: {\n    script: |sql\n${lines}\n    |\n  }\n  fine: {\n    note: Short\n  }\n}\n`)
  try{
    await page.goto(base)
    await page.locator('.previewBrand').click()
    await page.getByRole('button',{name:'Open '+name,exact:true}).click()
    await page.locator('#drawing g.node[data-id="a"]').waitFor()
    await navigateStudio(page,'explore')
    await page.locator('#geometryDetails summary').first().click()
    const text=page.locator('#geometryDetails p').filter({hasText:'Text on board'})
    await text.first().waitFor()
    assert.equal(await text.count(),1)
    assert.match(await text.textContent(),/“code” is only about \d px high .*1280 × 720 window: script\./)
    assert.deepEqual(errors,[])
    console.log('PASS: Check layout reports board text that is too small to present.')
  }finally{
    await page.close()
    rmSync(join(dir,name),{force:true})
  }
}
