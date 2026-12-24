import assert from 'node:assert/strict'
import {existsSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {blankAzWeave,compileAzWeave,latestAzWeaveVersion} from '../src/core/azweave.mjs'

export async function checkBlank(browser,base,dir){
  const page=await browser.newPage(),files=[],errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(10000)
  const loc=s=>page.locator(s),click=s=>loc(s).click()
  const ready=async()=>{
    await loc('#presentNow:enabled').waitFor({state:'attached'})
    await loc('#status:not(.busy)').waitFor({state:'attached'})
  }
  const start=async()=>{
    await click(base.endsWith('#studio')?'.previewBrand':'#workspaces [data-page=home]')
    await click('#createDiagram')
    assert.equal(await loc('#starter').inputValue(),'blankAzWeave')
  }
  async function create(title,key){
    await start()
    if(key)await loc('#starter').selectOption(key)
    await page.getByLabel('Diagram name',{exact:true}).fill(title)
    await click('#diagramDialog .primary')
    const name=title+'.azweave'
    files.push(join(dir,name))
    await loc('#fileSwitch[data-filename="'+name+'"]').waitFor({state:'attached'})
    await ready()
    return ()=>readFileSync(join(dir,name),'utf8')
  }
  const empty=loc('#blankArchitecture')
  async function service(){
    await loc('#findService').fill('Key Vault')
    await loc('#ideaList [data-icon="azure:key-vaults"]').getByRole('button',{name:'Add to diagram'}).click()
    await loc('#ideas').waitFor({state:'hidden'})
    await empty.waitFor({state:'hidden'})
    await ready()
  }
  try{
    // An older Node process can serve a freshly rebuilt Studio bundle.
    await page.route('**/api/**',async route=>{
      if(route.request().url().endsWith('/api/d2')&&route.request().postDataJSON().text===blankAzWeave)
        return route.fulfill({status:400,body:'Unsupported AzWeave version or malformed header. Use # azweave: 0.1 or 0.2.'})
      const response=await route.fetch()
      await route.fulfill({response,headers:{...response.headers(),'x-azweave-version':''}})
    })
    const response=await page.goto(base)
    assert.equal(response.headers()['x-azweave-version'],latestAzWeaveVersion)
    await start()
    await page.getByLabel('Diagram name',{exact:true}).fill('Version mismatch')
    await click('#diagramDialog .primary')
    await loc('#diagramDialog [role=alert]').filter({hasText:'Restart the AzWeave server'}).waitFor()
    assert.equal(existsSync(join(dir,'Version mismatch.azweave')),false)
    await page.unrouteAll({behavior:'wait'})
    await page.reload()
    await start()
    await loc('#starter').selectOption('blankSequence')
    await click('#diagramDialog .outline')
    const read=await create('Fresh design')
    await empty.waitFor()
    assert.equal(read(),blankAzWeave)
    await page.setViewportSize({width:320,height:640})
    assert.ok(await empty.evaluate(el=>el.scrollWidth<=el.clientWidth))
    await empty.getByRole('button',{name:'Add a service'}).press('Enter')
    await service()
    assert.equal(compileAzWeave(read()).model.services[0].service,'azure.key-vault')
    await click('#undo')
    await empty.waitFor()
    await ready()
    assert.equal(read(),blankAzWeave)
    await page.setViewportSize({width:1440,height:900})
    await empty.getByText('Define requirements').click()
    await page.getByRole('button',{name:'Edit targets'}).click()
    await page.getByLabel('availability',{exact:true}).fill('99.9%')
    await page.getByRole('button',{name:'Save requirements'}).click()
    await ready()
    assert.equal(compileAzWeave(read()).model.requirements.availability,'99.9%')
    await click(base.endsWith('#studio')?'#go-design':'#workspaces [data-page=design]')
    await empty.getByText('Add a boundary').click()
    await click('#studioDialog .primary')
    await loc('#studioDialog [role=alert]').waitFor()
    await page.getByLabel('Boundary name').fill('Production')
    await page.getByLabel('Boundary type').fill('subscription')
    await click('#studioDialog .primary')
    await loc('#drawing [data-id="zone"]').first().waitFor()
    await ready()
    assert.equal(compileAzWeave(read()).model.boundaries[0].boundary,'subscription')
    if(base.endsWith('#studio')){
      await page.keyboard.press('Control+k')
      await loc('#studioDialog input').fill('Service catalog')
      await loc('#studioDialog input').press('Enter')
    }else await click('#floatBar [data-view-link=catalog]')
    await service()
    await click('[data-action=tools]')
    await click('#groupBtn')
    await loc('#groupTarget').selectOption('zone')
    await loc('#groupMembers input').check()
    await click('#applyGroup')
    await loc('#groupDialog').waitFor({state:'hidden'})
    await ready()
    assert.match(compileAzWeave(read()).model.services[0].id,/^zone\./)
    await page.reload()
    await loc('#drawing .cluster[data-id="zone"]').waitFor()
    for(const [key,title] of [['azure','Azure application'],['fabric','Fabric analytics'],['sales','Fabric sales intelligence']]){
      const example=await create('Native '+key,key)
      assert.equal(example(),readFileSync(new URL('../examples/'+title+'.azweave',import.meta.url),'utf8'))
      assert.ok(await empty.isHidden())
    }
    for(const key of ['simple','workshop','loginSuccess','loginSequence']){
      const example=await create('Native '+key,key)
      assert.ok(example().startsWith(blankAzWeave))
      assert.ok(await empty.isHidden())
      if(key.startsWith('login'))await loc('#sequencePanel:not([inert]) .seqItem').first().waitFor()
    }
    await click('#modebar [data-mode=code]')
    const second=await create('Another blank')
    await empty.waitFor()
    assert.equal(second(),blankAzWeave)
    assert.deepEqual(errors,[])
    console.log('PASS: Blank AzWeave, first service, undo, targets, boundary membership, reload and architecture examples.')
  }finally{
    await page.close()
    for(const file of files)rmSync(file,{force:true})
  }
}
