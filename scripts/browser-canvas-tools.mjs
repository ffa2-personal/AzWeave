import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFileSync,rmSync} from 'node:fs'
import {pin} from '../src/core/d2-source.mjs'

export async function checkCanvasTools(browser,base,dir){
  const page=await browser.newPage({viewport:{width:1360,height:860}})
  const files=[],errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(10000)
  const loc=s=>page.locator(s),popup=loc('#studioDialog')
  const button=name=>popup.getByRole('button',{name,exact:true})
  const field=name=>popup.getByLabel(name,{exact:true})
  const press=el=>el.press('Enter')
  const ready=()=>page.waitForFunction(()=>document.querySelector('#presentNow:enabled')&&document.querySelector('#status span')?.textContent==='Saved locally')
  const open=async name=>{
    if(await loc('#designTools').isHidden())await press(loc('[data-action=tools]'))
    const trigger=loc('#designTools').getByRole('button',{name,exact:true})
    await press(trigger)
    await popup.waitFor()
    return trigger
  }
  const preview=async()=>{
    await press(button('Preview'))
    await loc('#studioDialog .layoutImage svg,#studioDialog .error:not(:empty)').first().waitFor()
    const error=await loc('#studioDialog .error').textContent()
    assert.equal(error,'')
  }
  const apply=async()=>{
    await preview()
    await press(button('Apply'))
    await ready()
  }
  const importDrawing=async(name,text)=>{
    await loc(base.endsWith('#studio')?'.previewBrand':'#workspaces [data-page=home]').click()
    await loc('#file').setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from(text)})
    files.push(join(dir,name))
    await loc('#diagramDialog .primary').click()
    await loc('#fileSwitch[data-filename="'+name+'"]').waitFor({state:'attached'})
    await ready()
    return ()=>readFileSync(join(dir,name),'utf8')
  }
  try{
    await page.goto(base)
    for(const ext of ['azweave','d2']){
      const source=(ext==='azweave'?'# azweave: 0.7\n':'')+'# @layout elk\nstepset: { a: Intake {style.fill: "#ffbb11"}; b: Account; c: Review; d: Payment; e: Approval }\nstepset.a -> stepset.b: Next\n'
      const read=await importDrawing('Layout editor.'+ext,source)
      await open('Shared styles')
      await field('Style name').fill('process')
      await field('Match').selectOption('nodes')
      await field('Text').fill('#ffffff')
      await loc('.layoutHint').filter({hasText:'Low contrast'}).waitFor()
      await field('Text').fill('#102030')
      await apply()
      await open('Shared styles')
      await field('Style').selectOption('process')
      await field('Fill').fill('#ddeeff')
      await apply()
      const styled=read()
      assert.match(styled,/classes.process.style.fill: "#ddeeff"/)
      if(ext==='d2')await page.setViewportSize({width:320,height:640})
      const trigger=await open('Shared styles')
      await field('Style name').fill('calls')
      await field('Match').selectOption('connectors')
      await preview()
      assert.ok(await popup.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
      await press(button('Cancel'))
      assert.equal(read(),styled)
      assert.ok(await trigger.evaluate(el=>el===document.activeElement))
      await open('Shared styles')
      await field('Style name').fill('calls')
      await field('Match').selectOption('connectors')
      await apply()
      assert.match(read(),/\(a -> b\)\[0\]\.class: calls/)
      await press(loc('#undo'))
      await ready()
      assert.equal(read(),styled)
      await open('Grid layout')
      await field('Count').fill('2')
      assert.ok(await popup.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
      await field('Gap (px)').fill('28')
      await field('Item order').press('ArrowDown')
      await press(button('Move up'))
      await apply()
      await page.setViewportSize({width:1360,height:860})
      await page.reload()
      await ready()
      const drawing=loc('#drawing > svg')
      const result=await drawing.evaluate(svg=>{
        const {nodes,edges}=svg.d2
        const steps=[...nodes.values()].filter(n=>!n.group)
        return [steps.map(n=>n.id),new Set(steps.map(n=>n.pos.x)).size,edges.map(n=>n.id)]
      })
      assert.deepEqual(result,[['stepset.b','stepset.a','stepset.c','stepset.d','stepset.e'],2,['stepset.(a -> b)[0]']])
      await press(loc('#export'))
      const pending=page.waitForEvent('download')
      await press(popup.locator('[data-format=svg]'))
      const xml=readFileSync(await (await pending).path(),'utf8')
      for(const value of ['#ffbb11','#ddeeff','Intake','Account','Review','Payment','Approval'])assert.ok(xml.includes(value),value)
      assert.equal(await drawing.evaluate(svg=>[...svg.querySelectorAll('.node text')].every(t=>{
        const rect=t.getBoundingClientRect(),box=t.closest('.node').querySelector('.shape').getBoundingClientRect()
        return rect.left>=box.left-1&&rect.right<=box.right+1&&rect.top>=box.top-1&&rect.bottom<=box.bottom+1
      })),true)
      const pinned=pin(source,{'stepset.a':[10,20]})
      const readPins=await importDrawing('Layout pins.'+ext,pinned)
      await open('Grid layout')
      await press(button('Preview'))
      await popup.locator('.error').filter({hasText:'Manual positions'}).waitFor()
      await press(button('Cancel'))
      assert.equal(readPins(),pinned)
    }
    assert.deepEqual(errors,[])
    console.log('PASS: Shared styles, overrides, connector undo, grid order, pins, focus and export in both formats.')
  }finally{
    await page.close()
    for(const path of files)rmSync(path,{force:true})
  }
}
