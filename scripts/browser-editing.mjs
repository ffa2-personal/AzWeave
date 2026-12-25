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
    await page.keyboard.press('Delete')
    await page.waitForTimeout(400)
    assert.equal(await page.locator('#drawing g.node').count(),3)
    await page.keyboard.press('F2')
    const label=page.locator('#studioDialog textarea')
    await label.waitFor()
    await label.fill('Refresh')
    await label.press('Enter')
    await settled(plain,t=>/c -> a: "?Refresh/.test(t),'the new connection is named')

    // A flowchart step keeps the flowchart rules.
    await open(flow,'work')
    await node('work').click()
    await page.locator('#canvas').focus()
    await page.keyboard.press('Delete')
    await node('work').waitFor({state:'detached'})
    await settled(flow,t=>!/work/.test(t)&&/begin/.test(t),'the step is deleted')

    // A service with an open question explains why it stays.
    await open(name,'platform.api')
    const text=disk(name)
    await node('platform.api').click()
    await page.keyboard.press('Delete')
    await notice('is linked to question')
    assert.equal(await node('platform.api').count(),1)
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
    assert.deepEqual(errors,[])
    console.log('PASS: Delete, naming a new connection, Cmd+S, Ctrl+Enter and the question count work from the keyboard.')
  }finally{
    await page.close()
    for(const f of [name,flow,plain])rmSync(join(dir,f),{force:true})
  }
}
