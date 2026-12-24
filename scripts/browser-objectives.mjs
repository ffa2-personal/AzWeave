import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {compileAzWeave} from '../src/core/azweave.mjs'

export async function checkObjectives(browser,base,dir){
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  page.setDefaultTimeout(9000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const name='Checkout targets.azweave'
  const source=()=>readFileSync(join(dir,name),'utf8')
  const loc=s=>page.locator(s)
  const saved=()=>loc('#status:not(.busy)').waitFor({state:'attached'})
  const dialog=loc('#studioDialog')
  const field=name=>dialog.getByLabel(name,{exact:true})
  const action=(name,parent=page)=>parent.getByRole('button',{name,exact:true}).click()
  const card=loc('#ideaList [data-objective=checkout-speed]')
  const text=['# azweave: 0.5','# @layout elk','requirements: {latency: 1s}',
    'cloud: {api: Orders {service: azure.app-service}}',
    'customer -> cloud.api: Check {operation: status}',
    'customer -> cloud.api: Place {operation: submit}',
    'journeys: {lookup: "Status" {steps: status}; checkout: "Place order" {steps: submit}}',
    'objectives: {api-speed: {on: "service:cloud.api"; latency: 50ms; percentile: p95; window: 1d}}'].join('\n')
  try{
    await page.goto(base)
    await loc('#file').setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from(text)})
    await loc('dialog[open] form button.primary:text-is("Import")').click()
    await page.waitForFunction(n=>document.querySelector('#fileSwitch').dataset.filename===n&&
      document.querySelector('#drawing > svg')?.d2?.model?.version==='0.5',name)
    await loc(base.endsWith('#studio')?'#go-review':'#workspaces [data-page=review]').click()
    if(base.endsWith('#studio')&&await loc('[data-review-tab=objectives]').isHidden())await loc('.reviewExtra summary').click()
    await loc('[data-review-tab=objectives]').click()
    await loc('#ideaList [data-objective=api-speed]').waitFor()
    assert.match(await loc('#ideaContext').textContent(),/does not measure/)
    await action('New objective')
    await field('Objective ID').fill('checkout-speed')
    await field('Scope').selectOption('journey:checkout')
    await field('Latency target').fill('250m')
    await field('Percentile').fill('p99.9')
    await field('Observation window').fill('30d')
    await action('Save objective')
    await dialog.getByRole('alert').filter({hasText:/latency/}).waitFor()
    assert.equal(source(),text)
    await field('Latency target').fill('250ms')
    await action('Save objective')
    await card.waitFor()
    await saved()
    const model=compileAzWeave(source()).model
    assert.equal(model.requirements.latency,'1s')
    assert.deepEqual(model.objectives.map(t=>t.on),[{service:'cloud.api'},{journey:'checkout'}])
    assert.match(await card.innerText(),/p99.9 latency ≤ 250ms over 30d/)
    await card.locator('.studioLink').click()
    await loc('#ideaList [data-journey=checkout] [data-step="1"]:focus').waitFor()
    await loc('[data-review-tab=objectives]').click()
    await loc('#ideaList [data-objective=api-speed] .studioLink').click()
    await loc('#drawing g.located[data-id="cloud.api"]').waitFor()
    if(base.endsWith('#studio')){
      await loc('#go-review').click()
      await loc('[data-review-tab=requirements]').click()
    }else await loc('#workspaces [data-page=requirements]').click()
    const spec={schemaVersion:1,requirements:[{id:'fast-order',kind:'quality',priority:'recommended',status:'proposed',
      statement:'Keep checkout responsive.',goalRef:'objective:checkout-speed'}]}
    await loc('#specFile').setInputFiles({name:'Checkout.spec.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(spec))})
    await loc('#ideaBody [data-requirement="fast-order"]').waitFor()
    await loc('#ideaBody button').filter({hasText:'Latency objectives'}).click()
    await card.getByText('fast-order').waitFor()
    await action('Edit objective',card)
    await field('Latency target').fill('175ms')
    await action('Save objective')
    await card.getByText(/175ms/).waitFor()
    await saved()
    const revised=source()
    await action('Remove objective',card)
    await dialog.getByRole('alert').filter({hasText:'fast-order'}).waitFor()
    await action('Confirm removal')
    await card.waitFor({state:'detached'})
    await saved()
    assert.deepEqual(compileAzWeave(source()).model.objectives.map(t=>t.id),['api-speed'])
    await loc(base.endsWith('#studio')?'#go-design':'#workspaces [data-page=design]').click()
    await loc('#undo').click()
    await page.waitForFunction(()=>document.querySelector('#drawing > svg')?.d2.model.objectives?.[1]?.latency==='175ms')
    await saved()
    assert.equal(source(),revised)
    assert.deepEqual(errors,[])
    console.log('PASS: Studio objective scopes, companion links, validation, edits, removal and undo.')
  }finally{await page.close()}
}
