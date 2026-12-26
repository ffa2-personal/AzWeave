import assert from 'node:assert/strict'
import {readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

// Resize on the canvas and from the keyboard, and search a long source file.
export async function checkResize(browser,base,dir,shot=()=>{}){
  const page=await browser.newPage({viewport:{width:1500,height:950}}),errors=[],files=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(12000)
  const $=s=>page.locator(s)
  const ready=()=>page.waitForFunction(()=>document.querySelector('#presentNow:enabled')&&document.querySelector('#status span')?.textContent==='Saved locally')
  const node=id=>$(`#drawing g[data-id="${id}"]`)
  const sizeOf=id=>node(id).evaluate(g=>{const {width,height,pos}=g.d2Shape;return [Math.round(width),Math.round(height),Math.round(pos.x),Math.round(pos.y)]})
  const until=(id,part)=>page.waitForFunction(([id,part])=>{
    const s=document.querySelector(`#drawing g[data-id="${id}"]`)?.d2Shape
    return s&&document.querySelector('#presentNow:enabled')&&part.every((v,i)=>v===null||Math.round([s.width,s.height,s.pos.x,s.pos.y][i])===v)
  },[id,part])
  const select=async id=>{
    await node(id).evaluate(g=>g.querySelector(':scope > .shape')?.scrollIntoView?.())
    await node(id).locator('text').first().click({force:true})
    await $('#inspectorBody [data-size=width]').waitFor()
  }
  const drag=async(corner,dx,dy,release=true)=>{
    const r=await $(`.resize-handle[data-corner=${corner}]`).boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x+dx/2,y+dy/2)
    await page.mouse.move(x+dx,y+dy)
    if(release)await page.mouse.up()
  }
  try{
    for(const ext of ['azweave','d2']){
      const name='Resize.'+ext,path=join(dir,name),semantic=ext==='azweave'
      const service=(id,label,kind,icon)=>`${id}: "${label}" {${semantic?'service: azure.'+kind:`icon: "azure:${icon}"`}}`
      const text=(semantic?'# azweave: 0.7\n':'')+`# @layout elk\nteam: Team {\n  ${service('api','Orders API','app-service','app-services')}\n  ${service('db','Orders DB','sql-database','sql-database')}\n}\nteam.api -> team.db: Insert\nteam.api -> web: Call\nweb: Portal\n`
      writeFileSync(path,text)
      files.push(path)
      await page.goto(base)
      await $('.previewBrand').click()
      await page.getByRole('button',{name:'Open '+name,exact:true}).click()
      await node('team.api').waitFor()
      await ready()
      const read=()=>readFileSync(path,'utf8')

      // A drag shows the size, keeps the other boxes and is one undo step.
      await select('team.api')
      assert.equal(await $('.resize-handle').count(),4)
      const start=await sizeOf('team.api'),db=await sizeOf('team.db'),web=await sizeOf('web')
      await drag('se',80,50,false)
      await $('.resize-size').filter({hasText:/^\d+ × \d+$/}).waitFor()
      await shot(page,ext+'-drag')
      await page.keyboard.press('Escape')
      await page.mouse.up()
      assert.equal(await $('.resize-outline').count(),0)
      await ready()
      assert.equal(read(),text,'Escape cancels')
      await select('team.api')
      await drag('se',80,50)
      await page.waitForFunction(w=>document.querySelector('#drawing g[data-id="team.api"]')?.d2Shape.width>w,start[0])
      await ready()
      const larger=await sizeOf('team.api')
      assert.deepEqual(larger.slice(2),start.slice(2),'the opposite corner stays')
      assert.ok(larger[1]>start[1])
      assert.deepEqual([await sizeOf('team.db'),await sizeOf('web')],[db,web])
      assert.match(read(),semantic?/service: azure\.app-service; width: \d+; height: \d+\}/:/width: \d+; height: \d+\}/)
      await shot(page,ext+'-larger')
      await $('#undo').click()
      await until('team.api',start)
      await ready()
      assert.equal(read(),text,'one undo restores the source')

      // A left corner moves with the pointer and never goes below the label.
      await select('team.api')
      await drag('nw',900,900)
      await ready()
      await page.waitForFunction(w=>document.querySelector('#drawing g[data-id="team.api"]')?.d2Shape.width<w,start[0])
      const small=await sizeOf('team.api')
      assert.deepEqual([small[0]+small[2],small[1]+small[3]],[start[0]+start[2],start[1]+start[3]],'the far corner stays')
      await shot(page,ext+'-smallest')

      // Fields work from the keyboard, keep focus and explain a small size.
      const width=$('#inspectorBody [data-size=width]'),height=$('#inspectorBody [data-size=height]')
      await width.focus()
      await width.fill('20')
      await width.press('Enter')
      await $('#inspectorBody [role=alert]').filter({hasText:'The smallest size for "Orders API" is'}).waitFor()
      await width.fill('260')
      await page.keyboard.press('Tab')
      await height.fill('150')
      await height.press('Enter')
      await until('team.api',[260,150,null,null])
      await ready()
      await page.waitForFunction(()=>document.activeElement?.dataset.size==='height')
      await $('#inspectorBody [data-size=reset]').press('Enter')
      await page.waitForFunction(()=>document.querySelector('#inspectorBody [data-size=reset]:disabled'))
      await ready()
      assert.doesNotMatch(read(),/width|height/)
      await page.waitForFunction(()=>document.activeElement?.dataset.size==='width')

      // A group has the far corner only, and cannot cut off its members.
      await node('team').locator(':scope > text').first().click()
      await page.waitForFunction(()=>document.querySelectorAll('.resize-handle').length===1)
      const team=await sizeOf('team')
      await drag('se',120,70)
      await page.waitForFunction(w=>document.querySelector('#drawing g[data-id="team"]')?.d2Shape.width>w+20,team[0])
      await ready()
      assert.match(read(),/# @canvas \{"sizes":\{"team":\[\d+,\d+\]\}/)
      assert.equal(await $('.resize-handle').count(),1,'the group stays selected')
      await shot(page,ext+'-group')
      await $('#inspectorBody [data-size=reset]').click()
      await page.waitForFunction(()=>document.querySelector('#inspectorBody [data-size=reset]:disabled'))
      await ready()
      assert.doesNotMatch(read(),/@canvas/)

      // Several boxes, a locked box and the Pan tool have no handles.
      await select('team.api')
      await node('web').locator('text').first().click({modifiers:['Shift'],force:true})
      assert.equal(await $('.resize-handle').count(),0)
      await select('web')
      if(await $('#designTools').isHidden())await $('[data-action=tools]').click()
      await $('#nodeActions').selectOption('lock')
      await $('#drawing g.position-locked[data-id="web"]').waitFor()
      await ready()
      assert.equal(await $('.resize-handle').count(),0)
      assert.ok(await width.isDisabled())
      await $('#floatBar [data-tool=pan]').click()
      assert.equal(await $('.resize-handle').count(),0)
      await $('#floatBar [data-tool=select]').click()
    }

    // Search reaches lines that are not drawn, and returns to the code.
    const long='# @layout elk\n'+Array.from({length:400},(_,i)=>`# note ${i}${i%150===149?' needle':''}`).join('\n')+'\na: Alpha\n'
    const path=join(dir,'Long.d2')
    writeFileSync(path,long)
    files.push(path)
    await page.goto(base)
    await $('.previewBrand').click()
    await page.getByRole('button',{name:'Open Long.d2',exact:true}).click()
    await ready()
    await page.locator('[data-mode=code]').first().click()
    const chosen=()=>page.evaluate(()=>document.querySelector('.cm-searchMatch-selected')?.closest('.cm-line').textContent)
    await $('#editor .cm-content').click()
    await page.keyboard.press('Control+Home')
    await page.keyboard.press('ControlOrMeta+f')
    const field=$('#editor .cm-search [name=search]')
    await field.waitFor()
    assert.ok(await field.evaluate(el=>el===document.activeElement))
    await field.pressSequentially('needle')
    const go=async(key,line)=>{
      await page.keyboard.press(key)
      await page.waitForFunction(line=>document.querySelector('.cm-searchMatch-selected')?.closest('.cm-line').textContent===line,line)
    }
    await go('Enter','# note 149 needle')
    await go('Enter','# note 299 needle')
    await shot(page,'search')
    await go('Shift+Enter','# note 149 needle')
    assert.ok(await chosen())
    await page.keyboard.press('Escape')
    await field.waitFor({state:'detached'})
    assert.ok(await $('#editor .cm-content').evaluate(el=>el===document.activeElement),'closing returns to the code')
    assert.equal(readFileSync(path,'utf8'),long)
    assert.deepEqual(errors,[])
  }catch(error){
    await shot(page,'failure')
    throw error
  }finally{
    await page.close()
    for(const file of files)rmSync(file,{force:true})
  }
}
