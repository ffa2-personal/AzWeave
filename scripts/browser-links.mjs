import assert from 'node:assert/strict'
import {readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

// Links to boards open them as pages. A link Studio can't open is reported and leaves an ordinary, editable shape.
export async function checkLinks(browser,base,dir){
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  const errors=[],name='Links.d2',file=join(dir,name)
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(12000)
  writeFileSync(file,'# @layout elk\napi: "Orders API" {link: ./notes.pdf}\ndb: "Orders DB"\nweb: "Docs" {link: "'+base+'/?linked"}\napi -> db: Read {link: layers.details}\ndb -> web\nlayers: {\n  details: { note: "More detail" }\n}\n')
  const node=id=>page.locator(`#drawing g.node[data-id="${id}"]`)
  const center=async id=>{const r=await node(id).locator('.shape').first().boundingBox();return [r.x+r.width/2,r.y+r.height/2]}
  try{
    await page.goto(base)
    await page.locator('.previewBrand').click()
    await page.getByRole('button',{name:'Open '+name,exact:true}).click()
    await node('api').waitFor()
    await page.waitForFunction(()=>document.querySelector('#notice')?.textContent.includes('"./notes.pdf" on Orders API'))
    assert.deepEqual(await page.locator('#drawing > svg a').evaluateAll(all=>all.map(a=>a.getAttribute('href'))),[new URL(base+'/?linked').href])

    // Select, then drag, the shape whose link was removed.
    await page.mouse.click(...await center('api'))
    await page.locator('#inspector').waitFor()
    assert.equal(await page.locator('#nodeLabel').inputValue(),'Orders API')
    await page.waitForTimeout(400)
    const [x,y]=await center('api')
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x+60,y+40,{steps:6})
    await page.mouse.up()
    for(let i=0;i<60&&!/# @azweave/.test(readFileSync(file,'utf8'));i++)await page.waitForTimeout(100)
    assert.match(readFileSync(file,'utf8'),/# @azweave .*"api"/,'the drag is saved')
    assert.match(readFileSync(file,'utf8'),/link: \.\/notes\.pdf/,'the source link is kept')

    // A web link still opens in a new tab.
    const popup=page.waitForEvent('popup')
    await page.mouse.click(...await center('web'))
    const opened=await popup
    assert.match(opened.url(),/linked|about:blank/)
    await opened.close()
    assert.deepEqual(errors,[])
    console.log('PASS: Unsupported links warn and leave shapes selectable and movable; web links still open.')
  }finally{
    await page.close()
    rmSync(file,{force:true})
  }
}
