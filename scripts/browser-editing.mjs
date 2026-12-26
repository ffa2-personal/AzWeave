import assert from 'node:assert/strict'
import {readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

// Keyboard editing: delete a service, name a new connection, save on a Mac and
// from an answer, and keep the question count honest while the code is invalid.
export async function checkEditing(browser,base,dir){
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(12000)
  const name='Editing.azweave',flow='Editing flow.d2',plain='Editing plain.d2'
  const disk=n=>readFileSync(join(dir,n),'utf8')
  writeFileSync(join(dir,name),readFileSync(new URL('../examples/Orders platform.azweave',import.meta.url),'utf8'))
  writeFileSync(join(dir,flow),'# @layout elk\n# @flowchart {"version":1,"roles":{"begin":"Start"}}\nbegin: "Start" {shape: oval}\nwork: "Work"\nbegin -> work\n')
  writeFileSync(join(dir,plain),'# @layout elk\na: Web\nb: Orders API\nc: Data\na -> b: Call\nb -> c: Read\n')
  const node=id=>page.locator(`#drawing g.node[data-id="${id}"]`)
  const notice=text=>page.waitForFunction(t=>document.querySelector('output')?.textContent.includes(t),text)
  const saved=()=>page.waitForFunction(()=>document.querySelector('#status span')?.textContent==='Saved locally')
  const settled=async(n,test,message)=>{
    for(let i=0;i<60;i++){if(test(disk(n)))return;await page.waitForTimeout(100)}
    assert.fail(message+'\n'+disk(n))
  }
  const open=async(n,id)=>{
    await page.locator('.previewBrand').click()
    await page.getByRole('button',{name:'Open '+n,exact:true}).click()
    await node(id).waitFor()
  }
  const center=id=>node(id).evaluate(g=>{const r=g.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})
  try{
    await page.goto(base)
    await open(plain,'b')
    const original=disk(plain)

    // Tab follows the order on screen, and on a narrow window the Review count stays on its tab.
    const layout=()=>page.evaluate(()=>{
      const box=e=>e.getBoundingClientRect()
      const order=sel=>{
        const dom=[...document.querySelectorAll(sel)].filter(e=>e.getClientRects().length)
        const seen=[...dom].sort((x,y)=>box(x).top-box(y).top||box(x).left-box(y).left)
        return dom.every((e,i)=>e===seen[i])
      }
      const badge=document.querySelector('#questionCount')
      if(!badge.textContent)badge.dataset.probe=badge.textContent='3'
      const b=box(badge),t=box(document.querySelector('#go-review'))
      const inside=b.left>=t.left-1&&b.right<=t.right+1&&b.top>=t.top-1&&b.bottom<=t.bottom+1
      if(badge.dataset.probe){badge.textContent='';delete badge.dataset.probe}
      return {views:order('#modebar .segments button'),tools:order('#floatBar button'),inside,status:document.querySelector('#status').title}
    })

    // Delete removes the service with its connections, moves nothing else and is one Undo.
    await node('b').click()
    const before=await center('a')
    await page.keyboard.press('Delete')
    await node('b').waitFor({state:'detached'})
    await notice('Removed Orders API and 2 connections')
    const after=await center('a')
    assert.ok(Math.hypot(after[0]-before[0],after[1]-before[1])<2,'other services stay in place')
    await settled(plain,t=>!/Orders API|->/.test(t),'the deletion is saved')
    await page.locator('#undo').click()
    await node('b').waitFor()
    await settled(plain,t=>t===original,'one Undo restores the file')

    // Typing and locked services are safe.
    await node('b').click()
    await page.locator('#modebar [data-action=tools]').click()
    await page.locator('#nodeActions').selectOption('lock')
    await settled(plain,t=>t.includes('@canvas'),'the lock is saved')
    await page.keyboard.press('Backspace')
    await notice('Unlock Orders API')
    assert.equal(await node('b').count(),1)
    await page.locator('#nodeActions').selectOption('lock')
    await settled(plain,t=>!/"locks":\["b"/.test(t),'the unlock is saved')
    await page.locator('#nodeLabel').click()
    await page.keyboard.press('End')
    await page.keyboard.press('Backspace')
    assert.equal(await node('b').count(),1)
    await page.keyboard.press('Escape')

    // Several services, from the menu.
    await node('a').click()
    await node('b').click({modifiers:['Shift']})
    await page.locator('#nodeActions').selectOption('remove')
    await notice('Removed 2 components and 2 connections')
    await page.waitForFunction(()=>document.querySelectorAll('#drawing g.node').length===1)
    await node('c').waitFor()
    await page.locator('#undo').click()
    await node('a').waitFor()

    // A new connection is selected, so F2 names it. Delete then leaves both services alone.
    await page.locator('#canvas').focus()
    await page.keyboard.press('c')
    await node('c').click()
    await node('a').click()
    await notice('Connected Data → Web')
    await page.locator('#drawing .inspected').waitFor()
    await page.keyboard.press('F2')
    const label=page.locator('#studioDialog textarea')
    await label.waitFor()
    await label.fill('Refresh')
    await label.press('Enter')
    await settled(plain,t=>/c -> a: "?Refresh/.test(t),'the new connection is named')

    // Delete removes only the selected connection, and one Undo restores it.
    await page.locator('#drawing .inspected').waitFor()
    const linked=disk(plain),still=await center('b')
    await page.locator('#canvas').focus()
    await page.keyboard.press('Delete')
    await notice('Removed the connection Data → Web')
    await settled(plain,t=>!/Refresh/.test(t)&&/a -> b/.test(t),'only that connection is deleted')
    assert.equal(await page.locator('#drawing g.node').count(),3)
    const place=await center('b')
    assert.ok(Math.hypot(place[0]-still[0],place[1]-still[1])<2,'services stay in place')
    await page.locator('#undo').click()
    await settled(plain,t=>t===linked,'one Undo restores the connection')

    // A flowchart step keeps the flowchart rules.
    await open(flow,'work')
    await node('work').click()
    await page.locator('#canvas').focus()
    await page.keyboard.press('Delete')
    // The key asks first, with Cancel in focus, as the panel's Delete button does.
    const sure=page.locator('.flowForm').getByRole('button',{name:'Delete step'})
    await sure.waitFor()
    assert.equal(await page.evaluate(()=>document.activeElement.textContent.trim()),'Cancel')
    assert.equal(await node('work').count(),1)
    assert.match(disk(flow),/work/)
    await page.keyboard.press('Enter')
    await sure.waitFor({state:'detached'})
    assert.match(disk(flow),/work/,'Cancel keeps the step')
    await node('work').click()
    await page.locator('#canvas').focus()
    await page.keyboard.press('Delete')
    await sure.click()
    await node('work').waitFor({state:'detached'})
    await settled(flow,t=>!/work/.test(t)&&/begin/.test(t),'the step is deleted')

    // A service with an open question explains why it stays.
    await open(name,'platform.api')
    const text=disk(name)
    assert.deepEqual(await layout(),{views:true,tools:true,inside:true,status:'Saved locally'})
    await page.setViewportSize({width:900,height:900})
    assert.deepEqual(await layout(),{views:true,tools:true,inside:true,status:'Saved locally'})
    await page.setViewportSize({width:1440,height:900})
    // Quick find searches what an item has, not the word for a missing field.
    await page.keyboard.press('Control+k')
    const search=page.locator('#studioDialog input[type=search]')
    await search.fill('api')
    await page.locator('#studioDialog .results > *').first().waitFor()
    await search.fill('undef')
    await page.waitForFunction(()=>document.querySelector('#studioDialog .results').textContent==='No matches')
    // The first Escape clears the search box, the second closes Quick find.
    await page.keyboard.press('Escape')
    if(await page.locator('#studioDialog[open]').count())await page.keyboard.press('Escape')
    await page.locator('#studioDialog[open]').waitFor({state:'detached'})
    await node('platform.api').click()
    // Copy with text selected in the inspector copies that text, not the service.
    const taken=await page.evaluate(()=>new Promise(done=>{
      const range=document.createRange()
      range.selectNodeContents(document.querySelector('#inspectorBody'))
      getSelection().removeAllRanges()
      getSelection().addRange(range)
      document.addEventListener('keydown',e=>done(e.defaultPrevented),{once:true})
      document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'c',ctrlKey:true,bubbles:true,cancelable:true}))
    }))
    assert.equal(taken,false,'the browser copies the selected text')
    await page.evaluate(()=>getSelection().removeAllRanges())
    await page.keyboard.press('Control+c')
    await notice('Copied 1 to the canvas clipboard')
    await page.keyboard.press('Delete')
    await notice('is linked to question')
    assert.equal(await node('platform.api').count(),1)
    // So does a group, and an arrow with an open question.
    await page.keyboard.press('Escape')
    await page.locator('#drawing g.cluster').first().click({position:{x:12,y:12}})
    await page.locator('#inspectorBody').getByText('Boundary').first().waitFor()
    await page.keyboard.press('Delete')
    await notice('is a group')
    await page.evaluate(()=>{
      const edge=document.querySelector('#drawing > svg').d2.edges.find(e=>e.id==='platform.(api -> db)[0]')
      edge.group.querySelector('.edge-hit').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))
    })
    await page.locator('#drawing .inspected').waitFor()
    await page.locator('#canvas').focus()
    await page.keyboard.press('Delete')
    await notice('is linked to question')
    assert.equal(disk(name),text)

    // Command+S on a Mac is the same as Ctrl+S.
    await page.locator('button[data-mode=split]').click()
    await page.getByText('3 open questions').first().waitFor()
    await page.locator('.cm-content').click()
    await page.locator('.cm-content').press('ControlOrMeta+End')
    await page.keyboard.type('\nnotes: Later')
    const prevented=await page.evaluate(()=>{
      const e=new KeyboardEvent('keydown',{key:'s',metaKey:true,bubbles:true,cancelable:true})
      document.querySelector('.cm-content').dispatchEvent(e)
      return e.defaultPrevented
    })
    assert.equal(prevented,true,'Cmd+S is handled')
    await settled(name,t=>t.includes('notes: Later'),'Cmd+S saves')

    // Invalid code never claims that there are no open questions.
    await page.keyboard.type(' {')
    await page.locator('#syntaxError').waitFor()
    assert.doesNotMatch(await page.locator('body').innerText(),/\b0 open questions/)
    await page.getByText('Fix the code to update questions').waitFor()
    assert.equal(await page.locator('#questionCount').innerText(),'3')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await page.getByText('3 open questions').first().waitFor()
    await saved()

    // Ctrl+Enter saves the answer in Review; plain Enter is a new line.
    await page.locator('#go-review').click()
    await page.locator('.reviewRow').first().waitFor()
    const answer=page.locator('#ideaList textarea:visible').first()
    await answer.fill('Yes')
    await answer.press('Enter')
    assert.equal(await answer.inputValue(),'Yes\n')
    await answer.pressSequentially('Private endpoint')
    await answer.press('Control+Enter')
    await page.locator('.reviewRow').filter({hasText:/answered/i}).first().waitFor()
    await settled(name,t=>/Private endpoint/.test(t),'the answer is saved')
    assert.equal(await page.locator('#questionCount').innerText(),'2')

    // Ctrl+Z undoes and redoes the answer without leaving Review.
    const count=n=>page.waitForFunction(v=>document.querySelector('#questionCount')?.textContent===v,n)
    const answered=disk(name)
    await page.keyboard.press('Control+z')
    await settled(name,t=>!/Private endpoint/.test(t),'Ctrl+Z undoes the answer')
    await count('3')
    assert.equal(await page.locator('#ideas').evaluate(d=>d.open),true)
    await page.keyboard.press('Control+Shift+z')
    await settled(name,t=>t===answered,'the answer is redone')
    await count('2')

    // Drop offers Undo.
    await page.locator('.reviewRow').filter({hasText:'500/s'}).click()
    await page.locator('#ideaList button:text-is("Drop"):visible').click()
    await settled(name,t=>/status: dropped/.test(t),'the question is dropped')
    await page.locator('output button').filter({hasText:'Undo'}).click()
    await settled(name,t=>t===answered,'Undo restores the dropped question')
    await count('2')

    // Ctrl+Z in Review never reaches back to edits made on the canvas.
    await page.keyboard.press('Control+z')
    await settled(name,t=>!/Private endpoint/.test(t),'the answer is undone again')
    const start=disk(name)
    await page.keyboard.press('Control+z')
    await notice('Nothing to undo in Review')
    assert.equal(disk(name),start)

    // Enter submits a new question; a decision starts from its question.
    await page.getByRole('button',{name:'Add question',exact:true}).first().click()
    await page.locator('#studioDialog input').first().fill('Who approves the network change?')
    await page.keyboard.press('Enter')
    await settled(name,t=>/Who approves the network change/.test(t),'Enter adds the question')
    await page.locator('.reviewRow').filter({hasText:'500/s'}).click()
    await page.locator('#ideaList textarea:visible').first().fill('Load test in March')
    await page.locator('#ideaList button').filter({hasText:'Record decision'}).filter({visible:true}).click()
    const dialog=page.locator('#studioDialog')
    assert.equal(await dialog.getByLabel('Decision title').inputValue(),'How was 500/s at 200ms validated? Load test in March')
    assert.equal(await dialog.getByLabel('Rationale').inputValue(),'')
    await page.keyboard.press('Escape')

    // Suggestions that change the design come before documentation links.
    await page.locator('#ideas').getByText('More tools').click()
    await page.locator('[data-review-tab=suggest]').click()
    await page.locator('.reviewRow').first().waitFor()
    const rows=(await page.locator('.reviewRow').allInnerTexts()).map(t=>/^Document /.test(t))
    assert.ok(rows.includes(true)&&rows.includes(false))
    assert.equal(rows.lastIndexOf(false),rows.indexOf(true)-1,'design suggestions come first')
    assert.deepEqual(errors,[])
    console.log('PASS: Delete services and connections, name a connection, Cmd+S, answer, undo and add questions from the keyboard.')
  }finally{
    await page.close()
    for(const f of [name,flow,plain])rmSync(join(dir,f),{force:true})
  }
}
