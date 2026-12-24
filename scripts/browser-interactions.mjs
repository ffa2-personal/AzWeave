import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {compileAzWeave} from '../src/core/azweave.mjs'

export async function checkInteractions(browser,base,dir){
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  page.setDefaultTimeout(9000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const loc=s=>page.locator(s)
  const preview=base.endsWith('#studio')
  const name='Delivery checks.azweave'
  const operation='publish-order-'+'x'.repeat(50)
  const text=['# azweave: 0.6','# @layout elk',
    'orders -> queue: Price {operation: price-order; protocol: https; interaction: event; delivery: at-least-once}',
    `orders -> queue: Publish {operation: ${operation}; protocol: amqp}`,
    'queue -- audit: Audit log'].join('\n')
  const model=()=>compileAzWeave(readFileSync(join(dir,name),'utf8')).model
  const saved=()=>loc('#status:not(.busy)').waitFor({state:'attached'})
  const field=key=>loc('#inspectorBody:not([inert]) [data-field='+key+']')
  const next=async(key,value)=>{
    await field(key).focus()
    await field(key).selectOption(value)
    await page.waitForFunction(([key,value,operation])=>{
      const call=document.querySelector('#drawing > svg')?.d2?.model?.connections.find(c=>c.operation===operation)
      return call&&(call[key]??'')===value
    },[key,value,operation])
    await saved()
    assert.ok(await field(key).evaluate(el=>el===document.activeElement),key+' should keep keyboard focus after preview')
  }
  async function select(label){
    await loc('#quick').click()
    await loc('#studioDialog input').fill(label)
    await loc('#studioDialog .studioLink').filter({hasText:label}).first().click()
  }
  async function review(){
    await loc(preview?'#go-review':'#workspaces [data-page=review]').click()
    await loc('[data-review-tab=review]').click()
    await loc(preview?'.reviewRow':'#ideaBody > .reviewIndex .studioLink').filter({hasText:'publish-order'}).first().click()
  }
  async function located(){
    await loc('#drawing .located').waitFor()
    assert.equal(await loc('#drawing > svg').evaluate(svg=>svg.d2.edges.find(e=>e.group.classList.contains('located'))?.operation),operation)
    assert.equal(await field('operation').inputValue(),operation)
  }
  const finding=loc(`#ideaList [data-finding=repeat-delivery][data-operation=${operation}]`)
  try{
    await page.goto(base)
    await loc('#file').setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from(text)})
    await loc('dialog[open] form button.primary:text-is("Import")').click()
    await page.waitForFunction(n=>document.querySelector('#fileSwitch').dataset.filename===n&&
      document.querySelector('#drawing > svg')?.d2?.model?.version==='0.6',name)
    await select('Audit log')
    assert.equal(await field('interaction').count(),0)
    await select('Publish')
    assert.equal(await field('interaction').inputValue(),'')
    assert.equal(await field('delivery').isDisabled(),true)
    await field('operation').fill('Invalid ID')
    await field('operation').press('Enter')
    assert.equal(await field('operation').inputValue(),operation)
    assert.match(await field('operation').evaluate(el=>document.getElementById(el.getAttribute('aria-describedby'))?.textContent),/lowercase/)
    await next('interaction','request')
    assert.equal(await field('delivery').isDisabled(),true)
    await next('interaction','event')
    assert.equal(await field('delivery').inputValue(),'')
    await page.keyboard.press('Tab')
    assert.ok(await field('delivery').evaluate(el=>el.matches(':focus-visible')))
    await next('delivery','at-least-once')
    assert.equal(await field('interaction').locator('option[value=request]').isDisabled(),true)
    assert.equal(model().connections[1].protocol,'amqp')
    await review()
    await finding.getByRole('button',{name:/Inspect operation/}).click()
    await located()
    assert.ok(await field('interaction').evaluate(el=>el===document.activeElement),'Inspect operation moves focus to its interaction')
    await review()
    await page.setViewportSize({width:320,height:700})
    const inspect=finding.getByRole('button',{name:/Inspect operation/})
    assert.ok(await inspect.evaluate(el=>el.scrollWidth<=el.clientWidth&&el.getBoundingClientRect().right<=innerWidth),'Long operation must fit Review')
    await finding.getByRole('button',{name:'Track question'}).press('Enter')
    if(preview){
      await loc('#studioDialog').getByRole('button',{name:'Add question',exact:true}).click()
      await loc('[data-question]:visible .locateTarget').waitFor()
      await loc('[data-review-tab=review]').click()
      await loc('.reviewRow').filter({hasText:operation}).first().click()
      await finding.getByText(/Tracked question/).waitFor()
    }else{
      await finding.getByText(/Tracked by question/).waitFor()
      assert.equal(await loc('#ideaList [data-finding=repeat-delivery].tracked').count(),1)
      assert.ok(await inspect.evaluate(el=>el===document.activeElement),'Tracking restores focus to the same finding')
    }
    await saved()
    assert.equal(model().questions[0].on.operation,operation)
    await loc('[data-review-tab=questions]').click()
    await loc('#ideaList [data-question] .locateTarget').click()
    await located()
    assert.ok(await loc('#inspector').evaluate(el=>el.scrollWidth<=el.clientWidth))
    for(const [key,label] of [['interaction','Interaction'],['delivery','Delivery']]){
      const control=field(key)
      assert.ok(await control.evaluate((el,title)=>el.labels[0].innerText.includes(title)&&
        document.getElementById(el.getAttribute('aria-describedby'))?.innerText.length>0&&
        el.offsetHeight>=parseInt(getComputedStyle(el).getPropertyValue('--control-height')),label))
    }
    await next('delivery','')
    await next('interaction','')
    const {connections:[first,second]}=model()
    assert.equal(first.delivery,'at-least-once')
    assert.equal(second.delivery,undefined)
    assert.equal(second.interaction,undefined)
    assert.equal(second.protocol,'amqp')
    assert.deepEqual(errors,[])
    console.log('PASS: Studio interaction and delivery fields, exact operation finding, tracking and clearing.')
  }finally{await page.close()}
}
