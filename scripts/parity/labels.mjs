import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {openDiagram,seed,topology,withMcp} from './documents.mjs'

export default async function labels({browser,dir,origin,env}){
  await withMcp(env,async call=>{
    for(const format of ['azweave','d2']){
      const doc=await seed(call,dir,format)
      const {name,api,hidden}=doc
      const source=()=>readFileSync(join(dir,name),'utf8')
      const inspect=()=>call('inspect_visual',{name})
      const before=await inspect()
      const target=before.edges.find(e=>e.src===api&&e.dst===hidden&&e.label===(format==='d2'?'Write':'TDS'))
      const id=target.id
      const page=await openDiagram(browser,origin,name,'#studio')
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      const caption=label=>page.locator('#drawing text.edgeCaption').filter({hasText:new RegExp('^'+label+'$')})
      const field=page.getByLabel('Connection label',{exact:true})
      const wait=label=>page.waitForFunction(({id,label})=>
        document.querySelector('#status span')?.textContent==='Saved locally'&&
        document.querySelector('#drawing svg')?.d2.edges.find(e=>e.id===id)?.label===label,{id,label})
      const plan=label=>call('preview_visual_edit',{name,edit:{kind:'connectionLabel',id,label}})
      const change=async label=>{
        const preview=await plan(label)
        await field.fill(label)
        await page.click('#studioDialog button.primary')
        await wait(label)
        assert.equal(source(),preview.text)
        const saved=await inspect()
        assert.deepEqual(topology(saved),doc.topology)
        assert.deepEqual(saved.edges.map(e=>e.label),before.edges.map(e=>e.id===id?label:e.label))
        if(format==='azweave')assert.ok(source().includes('protocol: TDS'))
      }

      // The first click starts with the new inspector collapsed.
      await caption(target.label).dblclick()
      await change('Write order')
      await page.keyboard.press('Control+z')
      await wait(target.label)
      assert.equal(source(),doc.text)
      await page.keyboard.press('Control+y')
      await wait('Write order')
      await caption('Write order').click()
      await page.getByRole('button',{name:/^Edit connection label/}).click()
      await field.fill('Cancelled')
      await page.keyboard.press('Escape')
      assert.ok(!source().includes('Cancelled'))
      await page.keyboard.press('F2')
      await change('Write order v2')
      await page.click('#previewMenu')
      await page.locator('#studioDialog').getByRole('button',{name:/Return to Classic Studio/}).click()
      await caption('Write order v2').click()
      await page.getByRole('button',{name:/^Edit connection label/}).click()
      await change('Classic write')
      await page.reload()
      await page.locator('.returnPreview').waitFor()
      await caption('Classic write').waitFor()
      await caption('Classic write').dblclick()
      await field.waitFor()
      await page.keyboard.press('Escape')
      const {revision}=await inspect(),edit={kind:'connectionLabel',id,label:'Assistant write'}
      await call('apply_visual_edit',{name,edit,revision})
      await caption('Assistant write').waitFor()
      await caption('Assistant write').click()
      await page.keyboard.press('F2')
      assert.equal(await field.inputValue(),'Assistant write')
      await page.click('#studioDialog button:has-text("Clear label")')
      await page.click('#studioDialog button.primary')
      await wait('')
      assert.equal((await inspect()).edges.find(e=>e.id===id).label,'')
      await page.keyboard.press('Control+z')
      await wait('Assistant write')
      assert.deepEqual(errors,[])
      await page.close()
      console.log('PASS connection labels, Classic, new Studio, MCP, undo and reopen',name)
    }
  })
}
