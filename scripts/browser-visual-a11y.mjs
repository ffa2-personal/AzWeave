import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFileSync,writeFileSync,rmSync} from 'node:fs'
import {drawingSource} from '../src/core/diagram-templates.mjs'
import {blankAzWeave} from '../src/core/azweave.mjs'

// AZWEAVE_AXE may point to a trusted local axe.min.js. The keyboard and reflow
// assertions run in every walkthrough, without fetching scripts or assets.
export async function checkVisualA11y(browser,base,dir){
  const page=await browser.newPage()
  const files=['Visual access.azweave','Sequence access.azweave']
  const errors=[]
  page.setDefaultTimeout(10000)
  page.on('pageerror',error=>errors.push(error.message))
  const loc=s=>page.locator(s),dialog=loc('#studioDialog'),sequence=loc('#sequencePanel')
  const press=button=>button.press('Enter')
  const button=(container,name)=>container.getByRole('button',{name,exact:true})
  const open=async name=>{
    await press(loc('.previewBrand'))
    await press(button(page,'Open '+name))
    await loc('#fileSwitch[data-filename="'+name+'"]').waitFor({state:'attached'})
    await loc('#presentNow:enabled').waitFor({state:'attached'})
  }
  async function scan(root,title){
    const issues=await root.evaluate(async el=>{
      const failures=[]
      if(!el.contains(document.activeElement))failures.push('Focus outside panel')
      for(const target of [el,...el.querySelectorAll('.dialogContents,.seqFields,label,.layoutImage')]){
        if(target.scrollWidth>target.clientWidth+1)failures.push((target.id||target.className||target.tagName)+' overflows by '+(target.scrollWidth-target.clientWidth))
      }
      for(const control of el.querySelectorAll('input,select,button,textarea')){
        if(!control.checkVisibility())continue
        const box=control.getBoundingClientRect()
        if(box.right>innerWidth+1||box.left<0)failures.push(control.outerHTML.slice(0,80)+' crosses viewport')
      }
      if(window.axe){
        const tags=['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa','best-practice']
        const {violations}=await window.axe.run({runOnly:{type:'tag',values:tags},resultTypes:['violations']})
        for(const v of violations)failures.push(v.id+' '+v.nodes[0].target.join(' ')+' '+v.nodes[0].failureSummary)
      }
      return failures
    })
    for(const issue of issues)errors.push(page.viewportSize().width+' '+title+' '+issue)
  }
  try{
    writeFileSync(join(dir,files[0]),blankAzWeave+'team: {a: Intake; b: Approval}\nteam.a -> team.b: Next\n')
    writeFileSync(join(dir,files[1]),drawingSource('loginSequence'))
    await page.goto(base)
    if(process.env.AZWEAVE_AXE)await page.evaluate(readFileSync(process.env.AZWEAVE_AXE,'utf8'))
    for(const width of [1360,320]){
      await page.setViewportSize({width,height:width===320?640:860})
      await open(files[0])
      if(await loc('#designTools').isHidden())await press(loc('[data-action=tools]'))
      for(const tool of ['#tableDesigner','#classDesigner','Shared styles','Grid layout','#editBoards']){
        const trigger=tool.startsWith('#')?loc(tool):button(loc('#designTools'),tool)
        await press(trigger)
        await dialog.waitFor()
        if(tool==='#editBoards'){
          await scan(dialog,'New scenario')
          await dialog.getByLabel('Board name',{exact:true}).fill('Proposed')
          await dialog.getByLabel('Component label',{exact:true}).fill('Review')
          await press(button(dialog,'Preview changes'))
          await dialog.locator('.viewActions .primary:enabled').waitFor()
        }else if(tool.startsWith('#'))await press(button(dialog,tool==='#classDesigner'?'Add member':'Add column'))
        else{
          if(tool==='Shared styles'){
            await dialog.getByLabel('Style name',{exact:true}).fill('access')
            await dialog.getByLabel('Match',{exact:true}).selectOption('nodes')
          }
          await press(button(dialog,'Preview'))
          await dialog.locator('.layoutImage svg').first().waitFor()
        }
        await scan(dialog,tool)
        await page.keyboard.press('Escape')
        await dialog.waitFor({state:'hidden'})
        if(!await trigger.evaluate(el=>el===document.activeElement))errors.push(tool+' lost focus')
      }
      // The close event arrives a frame after the dialog closes. It must not
      // take focus back from a control the user has already moved to.
      await press(loc('#tableDesigner'))
      await dialog.waitFor()
      const kept=await page.evaluate(async()=>{
        const popup=document.querySelector('#studioDialog'),next=document.querySelector('#classDesigner')
        const closed=new Promise(resolve=>popup.addEventListener('close',resolve,{once:true}))
        popup.close()
        next.focus()
        await closed
        return document.activeElement===next
      })
      if(!kept)errors.push('A closing designer took focus back')
      await press(loc('#modebar .front .outline'))
      const manage=loc('#manageViews')
      await loc('#saveViewSvg:enabled').waitFor({state:'attached'})
      await press(manage)
      await dialog.waitFor()
      await scan(dialog,'Save view')
      await page.keyboard.press('Escape')
      await dialog.waitFor({state:'hidden'})
      if(!await manage.evaluate(el=>el===document.activeElement))errors.push('Save view lost focus')
      await open(files[1])
      if(width===320){
        await loc('#modebar [data-action=inspector][aria-pressed=false]').waitFor()
        await press(loc('#modebar [data-action=inspector]'))
      }
      await press(sequence.locator('.seqItem').filter({hasText:'Try again'}))
      await scan(sequence,'Sequence controls')
      for(const label of ['Add activation','Add note','Add wait','Nest alternative']){
        const trigger=button(sequence,label)
        await press(trigger)
        await scan(sequence,label)
        await page.keyboard.press('Escape')
        if(!await trigger.evaluate(el=>el===document.activeElement))errors.push(label+' lost focus')
      }
    }
    assert.deepEqual(errors,[])
    console.log('PASS: Visual designer and sequence keyboard focus, cancellation and reflow'+(process.env.AZWEAVE_AXE?' with axe.':'.'))
  }finally{
    if(errors.length)console.log(errors)
    await page.close()
    for(const name of files)rmSync(join(dir,name),{force:true})
  }
}
