import assert from 'node:assert/strict'
import {readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {blankAzWeave} from '../src/core/azweave.mjs'
import {readDesign} from '../src/core/designers.mjs'

export async function checkDesigners(browser,base,dir){
  for(const format of ['azweave','d2']){
    const name='Designers.'+format,path=join(dir,name)
    const page=await browser.newPage({viewport:{width:1440,height:900}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(10000)
    const loc=s=>page.locator(s),modal=loc('#studioDialog')
    const field=name=>modal.getByLabel(name,{exact:true})
    const press=name=>modal.getByRole('button',{name,exact:true}).press('Enter')
    const read=()=>readFileSync(path,'utf8')
    const ready=async()=>{
      await loc('#presentNow:enabled').waitFor({state:'attached'})
      await loc('#status:not(.busy)').waitFor({state:'attached'})
    }
    let trigger
    async function open(uml,key=''){
      await ready()
      if(!await loc('#designTools').isVisible())await loc('[data-action=tools]').press('Enter')
      trigger=loc(uml?'#classDesigner':'#tableDesigner')
      await trigger.press('Enter')
      await field('Edit').selectOption(key)
    }
    async function save(label){
      await press(label)
      await page.waitForFunction(()=>!document.querySelector('#studioDialog').open||document.querySelector('.schemaDesigner .error')?.textContent)
      if(await modal.isVisible())throw Error(await modal.innerText())
      await ready()
      assert.ok(await trigger.evaluate(el=>el===document.activeElement),'Return to designer trigger')
    }
    async function entity(uml,id,members){
      await open(uml)
      await field(uml?'Class ID':'Table ID').fill(id)
      for(const [i,[key,type,option]] of members.entries()){
        if(i)await press(uml?'Add member':'Add column')
        await field(uml?'Name or signature':'Column name').nth(i).fill(key)
        await field(uml?'Return or field type':'Data type').nth(i).fill(type)
        await field(uml?'Visibility':'Constraint').nth(i).selectOption(option)
      }
      await save(uml?'Save class':'Save table')
    }
    async function link(uml,src,dst){
      await open(uml,':link')
      await field(uml?'From class':'From column').selectOption(src)
      await field(uml?'To class':'Referenced column').selectOption(dst)
      if(uml)await field('Relationship type').selectOption('Inheritance')
      await save('Add relationship')
    }
    try{
      writeFileSync(path,(format==='azweave'?blankAzWeave:'')+'# keep me\nstart -> finish\n')
      await page.goto(base)
      await page.locator('#fileSwitch[data-filename]:not([data-filename=""])').first().waitFor({state:'attached'})
      // The initial filename is published before the first render completes.
      await ready()
      await loc('.previewBrand').press('Enter')
      await page.getByRole('button',{name:'Open '+name,exact:true}).press('Enter')
      await loc('#fileSwitch[data-filename="'+name+'"]').waitFor({state:'attached'})
      await ready()
      await loc('#drawing [data-id="start"]').first().waitFor()
      await entity(false,'users',[['id','int','primary-key'],['code','int','unique']])
      await entity(false,'orders',[['customer','int','foreign-key'],['manager','int','foreign-key']])
      await link(false,'orders.customer','users.id')
      await link(false,'orders.manager','users.code')
      await page.reload()
      await loc('#drawing [data-id="orders"]').first().waitFor()
      const original=read()
      assert.match(original,/orders.customer -> users.id\norders.manager -> users.code/)
      await open(false,'users')
      await field('Column name').first().fill('user_id')
      await press('Save table')
      await save('Confirm changes')
      assert.match(read(),/orders.customer -> users.user_id/)
      await loc('#undo').press('Enter')
      await ready()
      assert.equal(read(),original)
      await open(false,'users')
      await press('Remove column 2')
      await press('Save table')
      assert.match(await modal.innerText(),/Remove orders.manager/)
      // Wait for the native close listener to restore table focus before pressing Enter on UML.
      await modal.evaluate(el=>{el.closeFinished=new Promise(resolve=>el.addEventListener('close',()=>resolve(true),{once:true}))})
      await press('Cancel')
      await modal.evaluate(el=>el.closeFinished)
      assert.ok(await trigger.evaluate(el=>el===document.activeElement),'Cancel returns to the table designer')
      assert.equal(read(),original)
      await entity(true,'Order',[['id','int','-'],['submit()','void','+']])
      await entity(true,'Record',[['name','string','#']])
      await link(true,'Order','Record')
      await page.reload()
      await loc('#drawing [data-id="Record"]').first().waitFor()
      const saved=read()
      assert.deepEqual(readDesign(saved,true).entities[0].members.map(m=>m.name),['id','submit()'])
      assert.match(saved,/Order -> Record/)
      await open(true,'Order')
      await field('Find member').selectOption('1')
      assert.ok(await field('Name or signature').nth(1).evaluate(el=>el===document.activeElement))
      await press('Add member')
      await field('Name or signature').last().fill('id')
      await field('Return or field type').last().fill('bool')
      await press('Save class')
      assert.match(await modal.innerText(),/Duplicate member/)
      assert.equal(await field('Return or field type').last().inputValue(),'bool')
      await press('Remove member 3')
      await field('Visibility').first().selectOption('+')
      await save('Save class')
      assert.match(read(),/"\+id": "int"/)
      await loc('#undo').press('Enter')
      await ready()
      assert.equal(read(),saved)
      await page.setViewportSize({width:320,height:640})
      await open(false,'users')
      assert.ok(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
      await press('Cancel')
      assert.deepEqual(errors,[])
      console.log('PASS: Database and UML designers, column links, key rename, duplicate prevention, keyboard and undo in '+format)
    }finally{
      await page.close()
      rmSync(path,{force:true})
    }
  }
}
