import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {drawingSource} from '../src/core/diagram-templates.mjs'
import {flowLanes} from '../src/core/flowchart.mjs'

export async function checkSwimlanes(browser,base,dir,format='azweave'){
  const file=join(dir,'Swimlane ownership.'+format)
  writeFileSync(file,drawingSource('mortgageFlow',format)+'# @ref {"node":"review","url":"https://example.org","title":"Review"}\n# @azweave {"version":1,"positions":{"submit":[42,64]}}\n')
  const page=await browser.newPage({viewport:{width:1366,height:768}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(10000)
  const panel=page.locator('#flowPanel:not([inert])')
  const field=name=>panel.getByLabel(name,{exact:true})
  const button=name=>panel.getByRole('button',{name,exact:true})
  const click=name=>button(name).click()
  const read=()=>readFileSync(file,'utf8')
  const settled=async()=>{
    await field('Selected item').waitFor()
    await page.waitForSelector('#status:not(.busy)')
  }
  const download=async format=>{
    await page.click('#export')
    const [d]=await Promise.all([page.waitForEvent('download'),page.click('#studioDialog [data-format="'+format+'"]')])
    return readFileSync(await d.path())
  }
  async function checkExports(right){
    const svg=(await download('svg')).toString('utf8')
    const png=(await download('png')).toString('base64')
    // Check header placement against the actual PNG pixels and SVG positions.
    const result=await page.evaluate(async({svg,png,right})=>{
      const img=new Image()
      img.src='data:image/png;base64,'+png
      await img.decode()
      const canvas=document.createElement('canvas')
      canvas.width=img.width
      canvas.height=img.height
      const ctx=canvas.getContext('2d')
      ctx.drawImage(img,0,0)
      const doc=new DOMParser().parseFromString(svg,'image/svg+xml')
      const [left,top,width,height]=doc.querySelector('.d2-svg').getAttribute('viewBox').split(' ').map(Number)
      return [...doc.querySelectorAll('[data-lane]')].map(lane=>{
        const [x,y]=lane.getAttribute('transform').match(/\d+/g).map(Number)
        const pixel=ctx.getImageData((x-left+12)*img.width/width,(y-top+12)*img.height/height,1,1)
        return {header:lane.querySelector('text').textContent,position:right?y:x,rgb:[...pixel.data].slice(0,3)}
      })
    },{svg,png,right})
    assert.deepEqual(result.map(l=>l.header),['Intake','Applicant','Underwriting','Unassigned'])
    for(const [i,frame] of result.entries()){
      assert.deepEqual(frame.rgb,[220,232,247])
      if(i)assert.ok(frame.position>result[i-1].position)
    }
    assert.equal((svg.match(/marker-end=/g)||[]).length,6)
    assert.match(svg,/>Yes</)
    assert.match(svg,/>No</)
  }
  try{
    await page.goto(base)
    await page.click(base.endsWith('#studio')?'.previewBrand':'#workspaces [data-page="home"]')
    await page.getByRole('button',{name:'Open Swimlane ownership.'+format,exact:true}).click()
    await settled()
    for(const name of ['Applicant','Intake','Underwriting']){
      await click('Add lane')
      await field('Lane name').fill(name)
      await field('Lane name').press('Enter')
      await settled()
    }
    for(const [id,lane] of [['submit','Applicant'],['complete','Intake'],['request','Intake'],['review','Underwriting']]){
      await field('Selected item').selectOption(id)
      await click('Move to lane')
      await field('Destination lane').selectOption({label:lane})
      await click('Move step')
      await settled()
    }
    for(const key of ['groupBtn','d2Layout','d2Routing','d2Insert','snapMode','arrange'])assert.ok(await page.locator('#'+key).isDisabled(),key)
    assert.ok(await page.locator('#resetLayoutBtn').isHidden())
    const assigned=read()
    assert.ok(assigned.endsWith('# @ref {"node":"review","url":"https://example.org","title":"Review"}\n# @azweave {"version":1,"positions":{"submit":[42,64]}}\n'))
    await page.reload()
    await settled()
    await page.click('#fit')
    const node=await page.locator('#drawing .node[data-id="review"]').boundingBox()
    const lane=await page.locator('#drawing [data-lane="lane_2"]').boundingBox()
    await page.mouse.move(node.x+node.width/2,node.y+node.height/2)
    await page.mouse.down()
    await page.mouse.move(lane.x+lane.width/2,lane.y+lane.height/2,{steps:8})
    await page.mouse.up()
    assert.equal(await field('Destination lane').inputValue(),'lane_2')
    await click('Move step')
    await settled()
    assert.ok(flowLanes(read())[1].steps.includes('review'))
    await page.click('#undo')
    await settled()
    assert.equal(read(),assigned)
    await click('Manage lanes')
    await click('Move Intake earlier')
    await click('Back')
    await settled()
    await checkExports(false)
    await field('Layout').selectOption('right')
    await settled()
    await checkExports(true)
    const before=read()
    await click('Manage lanes')
    await click('Remove Intake')
    assert.ok(await button('Remove lane').isDisabled())
    await click('Cancel')
    assert.equal(read(),before)
    await click('Manage lanes')
    await click('Remove Intake')
    await field('Move steps to').selectOption({label:'Unassigned'})
    await click('Remove lane')
    await click('Back')
    await settled()
    assert.equal(flowLanes(read()).length,2)
    assert.equal(await page.locator('#drawing g.node').count(),6)
    assert.equal(await page.locator('#drawing path.connection').count(),6)
    assert.deepEqual(errors,[])
    console.log('PASS: Swimlane ownership, handoffs, drag, saved references, undo, lane ordering and SVG/PNG exports in both directions.')
  }catch(e){
    console.error(errors,await page.locator('#inspector').innerText(),await page.locator('#syntaxError').innerText())
    throw e
  }finally{
    await page.close()
    rmSync(file,{force:true})
  }
}
