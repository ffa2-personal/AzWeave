import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {compileAzWeave} from '../src/core/azweave.mjs'

export async function checkJourneys(browser,base,dir){
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  page.setDefaultTimeout(8000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const name='Journey checks.azweave'
  const source=()=>readFileSync(join(dir,name),'utf8')
  const saved=()=>page.locator('#status:not(.busy)').waitFor({state:'attached'})
  const loc=s=>page.locator(s)
  const dialog=loc('#studioDialog')
  const field=name=>dialog.getByLabel(name,{exact:true})
  const action=name=>page.getByRole('button',{name,exact:true}).click()
  const card=loc('#ideaList [data-journey=checkout]')
  const text=['# azweave: 0.4','# @layout elk',
    'api: Orders {service: azure.app-service; owner: Sales}',
    'customer -> api: Place {operation: submit-order}',
    'api -> db: Read {operation: read-order}',
    'api -> db: Write {operation: write-order}'].join('\n')
  async function journeys(){
    await loc(base.endsWith('#studio')?'#go-review':'#workspaces [data-page=review]').click()
    if(base.endsWith('#studio')&&await loc('[data-review-tab=journeys]').isHidden())await loc('.reviewExtra summary').click()
    await loc('[data-review-tab=journeys]').click()
    await loc('#ideas[data-view=journeys]').waitFor()
  }
  try{
    await page.goto(base)
    await loc('#file').setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from(text)})
    await loc('dialog[open] form button.primary:text-is("Import")').click()
    await page.waitForFunction(n=>document.querySelector('#fileSwitch').dataset.filename===n&&
      document.querySelector('#drawing > svg')?.d2?.model?.version==='0.4',name)
    await journeys()
    await action('New journey')
    await field('Journey ID').fill('checkout')
    await field('Title').fill('Place order')
    await field('Step 1').selectOption('submit-order')
    await action('Add step')
    await field('Step 2').selectOption('submit-order')
    await action('Save journey')
    await dialog.getByRole('alert').filter({hasText:'step 2'}).waitFor()
    assert.equal(source(),text)
    await field('Step 2').selectOption('write-order')
    await action('Save journey')
    await card.waitFor()
    await saved()
    const original=source()
    assert.deepEqual(compileAzWeave(original).model.journeys[0].steps,['submit-order','write-order'])
    const step=card.locator('[data-step="2"]')
    assert.match(await step.innerText(),/Sales/)
    await step.click()
    await page.waitForFunction(()=>document.querySelector('#drawing > svg')?.d2.edges[2].group.classList.contains('located'))
    await loc('#inspectorBody [data-journey=checkout] [data-step="1"]').click()
    await page.waitForFunction(()=>document.querySelector('#drawing > svg')?.d2.edges[0].group.classList.contains('located'))
    await journeys()
    await action('Edit journey')
    await field('Title').fill('Revised title')
    await action('Save journey')
    await card.getByText('Revised title',{exact:true}).waitFor()
    await saved()
    await action('Remove journey')
    await action('Confirm removal')
    await card.waitFor({state:'detached'})
    await saved()
    assert.equal(compileAzWeave(source()).model.journeys,undefined)
    await loc(base.endsWith('#studio')?'#go-design':'#workspaces [data-page=design]').click()
    await loc('#undo').click()
    await page.waitForFunction(()=>document.querySelector('#drawing > svg')?.d2.model.journeys?.[0].title==='Revised title')
    await saved()
    await loc('#undo').click()
    await page.waitForFunction(()=>document.querySelector('#drawing > svg')?.d2.model.journeys?.[0].title==='Place order')
    await saved()
    assert.equal(source(),original)
    assert.deepEqual(errors,[])
    console.log('PASS: Studio journey validation, ordered navigation, creation, updates, removal and undo.')
  }finally{await page.close()}
}
