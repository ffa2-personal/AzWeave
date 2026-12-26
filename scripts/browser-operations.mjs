import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {compileAzWeave} from '../src/core/azweave.mjs'

export async function checkOperations(browser,base,dir){
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  page.setDefaultTimeout(8000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const loc=s=>page.locator(s),click=s=>loc(s).click()
  const name='Parallel operations.azweave'
  const source=()=>readFileSync(join(dir,name),'utf8')
  const read='api -> db: Fetch'
  const write='api -> db: Commit {operation: write-order}'
  const text=['# azweave: 0.3','# @layout elk',read,write,
    'decisions: {commit: "Wait for commit" {status: agreed; on: "operation:write-order"}}'].join('\n')
  const operation=loc('#inspectorBody:not([inert]) [data-field=operation]')
  async function inspectCommit(index){
    await click('#go-review')
    await click('[data-review-tab=decisions]')
    await click('.reviewRow[data-key=commit]')
    const target=loc('[data-decision=commit] .locateTarget')
    assert.match(await target.innerText(),/write-order/)
    await target.click()
    assert.equal(await operation.inputValue(),'write-order')
    assert.equal(await loc('#drawing .located').evaluate(g=>document.querySelector('#drawing svg').d2.edges.findIndex(e=>e.group===g)),index)
  }
  try{
    await page.goto(base)
    const old='# azweave: 0.2\n# @layout elk\napi -> db: Write'
    const upgradeName='Upgrade test.azweave'
    await loc('#file').setInputFiles({name:upgradeName,mimeType:'text/plain',buffer:Buffer.from(old)})
    await click('dialog[open] form button.primary:text-is("Import")')
    await page.waitForFunction(n=>document.querySelector('#fileSwitch').dataset.filename===n&&
      document.querySelector('#drawing > svg')?.d2?.model?.version==='0.2',upgradeName)
    await click('[data-action=tools]')
    await click('#upgradeLanguage')
    await loc('#studioDialog').getByRole('button',{name:'Cancel',exact:true}).click()
    assert.equal(readFileSync(join(dir,upgradeName),'utf8'),old)
    await click('#upgradeLanguage')
    await loc('#studioDialog').getByRole('button',{name:'Upgrade to 0.7',exact:true}).click()
    await page.waitForFunction(()=>document.querySelector('#drawing > svg')?.d2?.model?.version==='0.7')
    await loc('#status:not(.busy)').waitFor({state:'attached'})
    assert.equal(readFileSync(join(dir,upgradeName),'utf8'),old.replace('0.2','0.7'))
    await click('#undo')
    await page.waitForFunction(()=>document.querySelector('#drawing > svg')?.d2?.model?.version==='0.2')
    await loc('#status:not(.busy)').waitFor({state:'attached'})
    assert.equal(readFileSync(join(dir,upgradeName),'utf8'),old)
    await loc('#file').setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from(text)})
    await click('dialog[open] form button.primary:text-is("Import")')
    await page.waitForFunction(n=>document.querySelector('#fileSwitch').dataset.filename===n&&
      document.querySelector('#drawing > svg')?.d2?.edges[1]?.operation==='write-order',name)
    await inspectCommit(1)
    await click('button[data-mode=split]')
    await loc('#editor .cm-content').fill(text.replace(read+'\n'+write,write+'\n'+read))
    await page.waitForFunction(()=>document.querySelector('#drawing > svg')?.d2?.edges[0]?.operation==='write-order')
    await inspectCommit(0)
    await click('#quick')
    await loc('#studioDialog input').fill('Fetch')
    await loc('#studioDialog .studioLink').filter({hasText:'Fetch'}).first().click()
    assert.equal(await operation.inputValue(),'')
    assert.doesNotMatch(await loc('#inspectorBody').innerText(),/Wait for commit/)
    await operation.fill('read-order')
    await operation.press('Enter')
    await page.waitForFunction(()=>document.querySelector('#drawing > svg')?.d2?.edges[1]?.operation==='read-order')
    await loc('#inspectorBody').getByRole('button',{name:'Add question'}).click()
    const dialog=loc('#studioDialog')
    assert.equal(await dialog.getByLabel('Linked to').inputValue(),'operation:read-order')
    await dialog.getByLabel('Question',{exact:true}).fill('Cache this read?')
    await dialog.getByRole('button',{name:'Add question'}).click()
    await click('.reviewRow[data-key="cache-this-read"]')
    await click('[data-question=cache-this-read] .locateTarget')
    assert.equal(await operation.inputValue(),'read-order')
    await loc('#status:not(.busy)').waitFor({state:'attached'})
    const model=compileAzWeave(source()).model
    assert.equal(model.questions[0].on.operation,'read-order')
    assert.equal(model.decisions[0].on.operation,'write-order')
    // A cancelled question stays cancelled: Enter in a later dialog only acts there.
    await loc('#inspectorBody').getByRole('button',{name:'Add question'}).click()
    await dialog.getByLabel('Question',{exact:true}).fill('Cancelled question?')
    await page.keyboard.press('Escape')
    await dialog.waitFor({state:'hidden'})
    await click('#quick')
    await loc('#studioDialog input').fill('Fetch')
    await loc('#studioDialog input').press('Enter')
    await dialog.waitFor({state:'hidden'})
    assert.equal(await loc('body').getAttribute('data-page'),'design')
    assert.equal(await operation.inputValue(),'read-order')
    await page.waitForTimeout(600)
    await loc('#status:not(.busy)').waitFor({state:'attached'})
    assert.deepEqual(compileAzWeave(source()).model.questions.map(q=>q.text),['Cache this read?'])
    if(await loc('#designTools').isHidden())await click('[data-action=tools]')
    await click('#startWorkshop')
    await loc('#workshop').getByRole('button',{name:'Discussion'}).click()
    await loc('#workshop .sessionPanel h3').filter({hasText:'Cache this read?'}).waitFor()
    const focused=await loc('#workshop .sessionFocus').evaluateAll(els=>els.map(e=>e.dataset.path))
    assert.deepEqual(focused,[await loc('#drawing > svg').evaluate(svg=>svg.d2.edges[1].id)])
    await loc('#workshop').getByRole('button',{name:'Back to Design'}).click()
    assert.deepEqual(errors,[])
    console.log('PASS: Named operations survive parallel call reordering, targeted edits and Studio review.')
  }catch(error){
    console.log(errors,(await loc('body').innerText()).slice(-850))
    throw error
  }finally{await page.close()}
}
