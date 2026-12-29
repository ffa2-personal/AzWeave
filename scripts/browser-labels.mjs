import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'

// Typing must leave the last preview in place and the dialog where it is.
async function steadyTyping(page,label){
  await page.locator('.labelPreview > svg').waitFor()
  await page.evaluate(()=>{
    const dialog=document.querySelector('#studioDialog'),preview=document.querySelector('.labelPreview')
    const frames=window.labelFrames={sizes:new Set(),blank:0,running:true}
    const sample=()=>{
      const r=dialog.getBoundingClientRect()
      frames.sizes.add(Math.round(r.y)+':'+Math.round(r.height))
      if(!preview.querySelector('svg'))frames.blank++
      if(frames.running)requestAnimationFrame(sample)
    }
    sample()
  })
  const before=await page.locator('.labelPreview > svg').elementHandle()
  await label.press('Control+End')
  await label.pressSequentially(' and more',{delay:60})
  await page.waitForFunction(old=>!old.isConnected&&document.querySelector('.labelPreview').textContent.includes('and more'),before)
  // Clearing the text and starting again keeps the frame still too.
  const shown=await page.evaluate(()=>window.labelFrames.blank)
  await label.fill('')
  await page.locator('.labelPreview',{hasText:'No visible label'}).waitFor()
  await label.pressSequentially('Again')
  await page.locator('.labelPreview > svg').waitFor()
  const sizes=await page.evaluate(()=>{window.labelFrames.running=false;return [...window.labelFrames.sizes]})
  assert.equal(shown,0,'The preview went blank while typing')
  assert.equal(sizes.length,1,'The dialog moved or resized while typing: '+sizes.join(', '))
}

// A long note keeps its text size. The preview scrolls and follows typing at the end.
async function readableLength(page,label){
  const preview=page.locator('.labelPreview')
  const drawn=async text=>{
    await page.waitForFunction(text=>document.querySelector('.labelPreview > svg')?.textContent.includes(text),text)
    return preview.evaluate(p=>({scale:p.querySelector('svg').getScreenCTM().a,top:p.scrollTop,left:p.scrollLeft,
      end:p.scrollHeight-p.clientHeight,wide:p.scrollWidth-p.clientWidth}))
  }
  const list=Array.from({length:30},(_,i)=>'- Point '+i).join('\n')
  await label.fill('Short')
  const short=await drawn('Short')
  await label.fill(list)
  const long=await drawn('Point 29')
  assert.equal(long.scale,short.scale,'A long note shrank in the preview')
  assert.ok(long.end>0&&Math.abs(long.top-long.end)<=1,'The preview did not follow the end of the note')
  // An edit further up leaves the reader's place alone.
  await preview.evaluate(p=>{p.scrollTop=40})
  await label.evaluate(t=>t.setSelectionRange(2,2))
  await label.pressSequentially('First ')
  assert.equal((await drawn('First Point 0')).top,40)
  await label.fill('A long line '.repeat(30)+'finished')
  const line=await drawn('finished')
  assert.equal(line.scale,short.scale)
  assert.ok(line.wide>0&&line.left===0)
}

export async function checkLabels(browser,base,dir){
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(7000)
  const loc=s=>page.locator(s)
  const dialog=loc('#studioDialog')
  const label=dialog.getByLabel('Label content')
  const edit=async()=>{
    await loc('#inspectorBody button[aria-label="Edit label"]').click()
    await label.waitFor()
  }
  const node=loc('#drawing g.node[data-id="db"]')
  async function saved(language){
    await page.waitForFunction(language=>document.querySelector('#drawing > svg')?.d2.nodes.get('db')?.language===language,language)
    await loc('#status:not(.busy)').waitFor({state:'attached'})
    assert.equal(await node.locator('image').count(),1)
    assert.equal(await loc('#drawing > svg').evaluate(svg=>svg.d2.edges.length),1)
  }
  try{
    await page.goto(base)
    for(const ext of ['d2','azweave']){
      const name='Label test.'+ext
      const field=ext==='d2'?'shape: image; icon: "azure:sql-database"':'service: azure.sql-database'
      const text='# @layout elk\ndb: Orders {'+field+'}\nclient -> db\n'
      await loc('#file').setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from(text)})
      await loc('dialog[open] form button.primary:text-is("Import")').click()
      await page.waitForFunction(name=>document.querySelector('#fileSwitch').dataset.filename===name,name)
      await node.waitFor()
      await node.locator('image').click()
      await edit()
      await dialog.getByLabel('Label format').selectOption('markdown')
      await label.selectText()
      await dialog.getByRole('button',{name:'Bold'}).click()
      assert.equal(await label.inputValue(),'**Orders**')
      await dialog.locator('.labelPreview .md-native').waitFor()
      await steadyTyping(page,label)
      await readableLength(page,label)
      await label.fill('**Orders**')
      await dialog.getByText('Save label').click()
      await saved('markdown')
      await node.locator('.md-native').waitFor()
      await edit()
      assert.equal(await label.inputValue(),'**Orders**')
      await dialog.getByLabel('Label format').selectOption('code')
      await dialog.getByLabel('Code language').selectOption('sql')
      await label.fill('SELECT 1 | 2')
      await dialog.locator('.labelPreview .light-code').waitFor()
      await label.press('Control+Enter')
      await saved('sql')
      assert.ok(readFileSync(join(dir,name),'utf8').includes('||sql'))
      await page.reload()
      await saved('sql')
      await node.locator('.light-code').click()
      await edit()
      assert.equal(await label.inputValue(),'SELECT 1 | 2')
      await dialog.getByText('Clear label').click()
      await dialog.getByText('Save label').click()
      await saved('')
      assert.equal(await node.evaluate(g=>g.d2Shape.label),'')
      await loc('#undo').click()
      await saved('sql')
      await edit()
      await label.fill('discard')
      await dialog.getByText('Cancel').click()
      assert.ok(!readFileSync(join(dir,name),'utf8').includes('discard'))
    }
    assert.deepEqual(errors,[])
    console.log('PASS: Studio Markdown and code labels, preview, reload, clear, cancel and undo in both formats.')
  }finally{await page.close()}
}
