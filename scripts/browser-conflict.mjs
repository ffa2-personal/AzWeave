import assert from 'node:assert/strict'
import {readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

// An assistant saves through MCP while the editor holds unsaved edits. The
// caller provides a fresh server backed by its own temporary library.
export async function checkConflict(browser,base,dir){
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(10000)
  const name='Conflict.d2',file=join(dir,name),disk=()=>readFileSync(file,'utf8')
  const code=()=>page.locator('.cm-content').innerText()
  const status=text=>page.waitForFunction(t=>document.querySelector('#status span')?.textContent===t,text)
  const dialog=page.locator('#conflictDialog')
  writeFileSync(file,'a -> b\n')
  writeFileSync(join(dir,'Other.d2'),'x -> y\n')
  try{
    await page.goto(base)
    await page.locator(base.endsWith('#studio')?'.previewBrand':'#workspaces [data-page=home]').click()
    await page.getByRole('button',{name:'Open '+name,exact:true}).click()
    await page.locator('button[data-mode=code]').click()
    await page.locator('.cm-content').filter({hasText:'a -> b'}).waitFor()
    await status('Saved locally')
    // Hold the editor's save until the file has changed underneath it.
    async function collide(external,typed){
      await page.route('**/api/save',async route=>{
        writeFileSync(file,external)
        await route.continue()
      },{times:1})
      await page.locator('.cm-line').first().click()
      await page.keyboard.press('End')
      await page.keyboard.type(typed)
      await dialog.waitFor({state:'visible'})
      await status('Not saved · changed on disk')
      assert.equal(disk(),external)
    }

    await collide('a -> disk\n',' # mine')
    assert.match(await page.locator('#conflictName').textContent(),/Conflict\.d2/)
    // Deciding later keeps the edits local: typing saves nothing and switching files is refused.
    await dialog.locator('[data-close]').first().click()
    // The caret returns to the code, so typing continues where it left off.
    await page.waitForFunction(()=>document.querySelector('.cm-content').contains(getSelection().anchorNode))
    await page.keyboard.type('!')
    await page.waitForTimeout(800)
    await status('Not saved · changed on disk')
    assert.equal(disk(),'a -> disk\n')
    assert.match(await code(),/a -> b # mine!/)
    await page.keyboard.press('Control+s')
    await dialog.waitFor({state:'visible'})
    await dialog.locator('[data-close]').first().click()
    if(base.endsWith('#studio')){await page.click('#fileSwitch');await page.locator('#studioDialog .studioLink').filter({hasText:'Other.d2'}).click()}
    else await page.locator('#recent button[title="Other.d2"]').click()
    await dialog.waitFor({state:'visible'})
    assert.equal(await page.locator('#fileSwitch').getAttribute('data-filename'),name)
    assert.match(await code(),/a -> b # mine!/)

    // Load the disk version; Undo brings the user's edits back and saves them.
    await page.locator('#conflictLoad').click()
    await status('Saved locally')
    assert.match(await code(),/^a -> disk/)
    assert.equal(disk(),'a -> disk\n')
    await page.locator('#undo').click()
    await status('Saved locally')
    assert.match(await code(),/a -> b # mine!/)
    assert.equal(disk(),'a -> b # mine!\n')

    // Keep my version replaces the change on disk.
    await collide('a -> assistant\n',' # kept')
    await page.locator('#conflictKeep').click()
    await dialog.waitFor({state:'hidden'})
    await status('Saved locally')
    assert.equal(disk(),'a -> b # mine! # kept\n')
    assert.deepEqual(errors,[])
    console.log('PASS: Editor save conflicts: decide later, switch refused, load from disk with undo, keep mine.')
  }finally{
    await page.close()
    // Leave the shared library as the later checks expect it.
    for(const f of [name,'Other.d2'])rmSync(join(dir,f),{force:true})
  }
}
