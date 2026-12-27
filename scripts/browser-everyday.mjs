import assert from 'node:assert/strict'
import {readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

// Everyday canvas and Review behaviour: scroll to pan, one card style, a file
// changed by an assistant while it is open, and names after saving an answer.
export async function checkEveryday(browser,base,dir){
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(12000)
  const name='Everyday.azweave',file=join(dir,name),disk=()=>readFileSync(file,'utf8')
  const original=readFileSync(new URL('../examples/Orders platform.azweave',import.meta.url),'utf8')
  const long={redis:'Azure Managed Redis',flexible:'Azure Database for PostgreSQL flexible server'}
  writeFileSync(file,original+'\n'+Object.entries(long).map(([id,label])=>
    `${id}: ${JSON.stringify(label)} {service: azure.managed-redis; width: 162; height: 78}\n`).join(''))
  const tala='Everyday TALA.azweave',card='service: azure.managed-redis; width: 162; height: 78'
  writeFileSync(join(dir,tala),`# azweave: 0.2
direction: right
api: Orders API {${card}}
placed: Orders cache {${card}; label.near: outside-bottom-center}
lake: OneLake {service: fabric.onelake}
bi: Power BI {service: fabric.power-bi}
buyer: Customer {shape: person}
api -> placed
`)
  const node=id=>page.locator(`#drawing [data-id="${id}"]`)
  const box=id=>node(id).evaluate(g=>{const r=g.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})
  const percent=()=>page.locator('#percent').innerText()
  const near=(a,b,slack,message)=>assert.ok(Math.abs(a-b)<=slack,`${message}: ${a} and ${b}`)
  const saved=()=>page.waitForFunction(()=>document.querySelector('#status span')?.textContent==='Saved locally')
  try{
    await page.goto(base)
    await page.locator('.previewBrand').click()
    await page.getByRole('button',{name:'Open '+name,exact:true}).click()
    await node('redis').waitFor()

    // Every service uses the same card, and no title leaves its box.
    for(const id of Object.keys(long)){
      assert.ok(await node(id).evaluate(g=>g.classList.contains('serviceCard')),id+' uses the service card')
      const [title,rect,icon]=await node(id).evaluate(g=>[g.querySelector(':scope > text'),g.querySelector('rect,path'),g.querySelector(':scope > image')]
        .map(e=>{const {left,right,top,bottom}=e.getBoundingClientRect();return {left,right,top,bottom}}))
      assert.ok(title.left>=rect.left&&title.right<=rect.right&&title.bottom<=rect.bottom,id+' title fits its card')
      assert.ok(icon.right<=title.left||icon.bottom<=title.top+2,id+' icon does not cover the title')
      assert.equal((await node(id).locator(':scope > text').first().textContent()).trim(),long[id])
    }

    // TALA moves names out of the box; the card brings them back. A name the
    // author placed stays where it is.
    await page.locator('.previewBrand').click()
    await page.getByRole('button',{name:'Open '+tala,exact:true}).click()
    await node('placed').waitFor()
    await page.waitForFunction(()=>document.querySelector('#drawing [data-id="api"].serviceCard'))
    // Short names in the narrow box that D2 chooses are cards too.
    for(const id of ['lake','bi']){
      const [title,rect,icon]=await node(id).evaluate(g=>g.classList.contains('serviceCard')&&[':scope > text','rect',':scope > image']
        .map(s=>{const {left,right,top,bottom}=g.querySelector(s).getBoundingClientRect();return {left,right,top,bottom}}))
      assert.ok(title.left>=icon.right-1&&title.right<=rect.right&&title.top>=rect.top&&title.bottom<=rect.bottom,id+' name is inside its card')
    }
    assert.equal(await node('placed').evaluate(g=>g.classList.contains('serviceCard')),false)
    // A person keeps its proportions and matches the cards beside it.
    const [figure,shade]=await node('buyer').evaluate(g=>{
      const path=g.querySelector('.shape path'),{width,height}=path.getBBox()
      return [width/height,getComputedStyle(path).fill]
    })
    near(figure,58/66,.03,'person proportions')
    assert.equal(shade,'rgb(223, 234, 251)')
    await page.locator('.previewBrand').click()
    await page.getByRole('button',{name:'Open '+name,exact:true}).click()
    await node('platform.api').waitFor()

    // Wheel pans in both directions; Ctrl+wheel (also a trackpad pinch) zooms at the pointer.
    const zoom=await percent(),area=await page.locator('#canvas').boundingBox()
    let [x,y]=await box('platform.api')
    const wheel=async(dx,dy,key)=>{
      if(key)await page.keyboard.down(key)
      await page.mouse.wheel(dx,dy)
      if(key)await page.keyboard.up(key)
      await page.waitForTimeout(120)
    }
    await page.mouse.move(area.x+area.width/2,area.y+area.height/2)
    for(const [dx,dy,key,mx,my] of [[0,60,null,0,-60],[40,0,null,-40,0],[0,50,'Shift',-50,0]]){
      await wheel(dx,dy,key)
      const [nx,ny]=await box('platform.api')
      near(nx-x,mx,1.5,'horizontal pan');near(ny-y,my,1.5,'vertical pan')
      assert.equal(await percent(),zoom);[x,y]=[nx,ny]
    }
    await page.mouse.move(x,y)
    await wheel(0,-100,'Control')
    assert.ok(parseInt(await percent())>parseInt(zoom),'Ctrl+wheel zooms in')
    const [zx,zy]=await box('platform.api')
    near(zx,x,2,'zoom stays at the pointer');near(zy,y,2,'zoom stays at the pointer')

    // An assistant's write keeps zoom, position, selection and undo history.
    await node('platform.api').click()
    await page.locator('#inspectorBody h2').filter({hasText:'Orders API'}).waitFor()
    const before={percent:await percent(),at:await box('platform.api'),text:disk()}
    const external=before.text.replace('"Azure Managed Redis"','"Session cache"')
    assert.notEqual(external,before.text)
    writeFileSync(file,external)
    await page.waitForFunction(()=>document.querySelector('#drawing [data-id="redis"]')?.textContent.includes('Session cache'))
    assert.equal(await percent(),before.percent)
    const at=await box('platform.api')
    near(at[0],before.at[0],2,'selected node stays in place');near(at[1],before.at[1],2,'selected node stays in place')
    assert.equal(await page.locator('#inspectorBody h2').innerText(),'Orders API')
    await saved()
    assert.equal(disk(),external,'loading does not write the file')
    await page.locator('#undo').click()
    await page.waitForFunction(()=>document.querySelector('#drawing [data-id="redis"]')?.textContent.includes('Managed'))
    await saved()
    assert.equal(disk(),before.text)
    await page.locator('#redo').click()
    await saved()
    assert.equal(disk(),external)

    // Review keeps showing names, not IDs, after an answer is saved.
    await page.locator('#go-review').click()
    const rows=page.locator('.reviewRow')
    await rows.first().waitFor()
    const names=/Orders API/,ids=/platform\.\w+/
    assert.match((await rows.allInnerTexts()).join('\n'),names)
    await page.locator('#ideaList textarea:visible').first().fill('Yes, private access')
    await page.getByRole('button',{name:'Save answer'}).first().click()
    await rows.filter({hasText:/answered/i}).first().waitFor()
    for(let i=0;i<4;i++){
      const text=(await rows.allInnerTexts()).join('\n')+'\n'+(await page.locator('.locateTarget:visible').allInnerTexts()).join('\n')
      assert.match(text,names)
      assert.doesNotMatch(text,ids)
      await page.waitForTimeout(400)
    }

    // The previous wheel behaviour is one setting away.
    await page.locator('#go-design').click()
    await page.locator('#previewMenu').click()
    await page.locator('#studioDialog .studioLink').filter({hasText:'Settings'}).click()
    await page.getByLabel('Zoom with the mouse wheel instead of panning').check()
    await page.keyboard.press('Escape')
    const start=parseInt(await percent())
    await page.mouse.move(area.x+area.width/2,area.y+area.height/2)
    await wheel(0,200)
    assert.ok(parseInt(await percent())<start,'the setting restores wheel zoom')
    assert.deepEqual(errors,[])
    console.log('PASS: Scroll pans, service cards share one style, disk changes keep the view and undo, and Review keeps names.')
  }finally{
    await page.close()
    for(const f of [name,tala])rmSync(join(dir,f),{force:true})
  }
}
