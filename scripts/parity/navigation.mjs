import {copyFileSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {loginSequence} from '../../src/core/sequence.mjs'
import {starters} from '../../src/core/d2-source.mjs'

export default async function run({browser,dir,origin}){
  const file='Orders platform.azweave'
  for(const f of [file,'Order intent.azweave','Fabric sales intelligence.azweave'])copyFileSync(join('examples',f),join(dir,f))
  writeFileSync(join(dir,'Workshop.d2'),starters.workshop)
  writeFileSync(join(dir,'Timeline.d2'),loginSequence)
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.setDefaultTimeout(20000)
  const $=s=>page.locator(s).first(),click=s=>$(s).click()
  const btn=(label,root='#ideas')=>page.locator(root).getByRole('button',{name:label,exact:true}).first()
  const hit=(...args)=>btn(...args).click()
  const modal=label=>hit(label,'#studioDialog')
  const field=label=>page.locator('#studioDialog').getByLabel(label,{exact:true})
  const saved=async()=>{await page.waitForSelector('#status:not(.busy)',{state:'attached'});await page.waitForSelector('#presentNow:enabled',{state:'attached'})}

  const start=readFileSync(join(dir,file),'utf8')
  const find=async(name,query=name)=>{
    await click('#previewMenu')
    await click('#studioDialog button:has-text("Find a tool")')
    await field('Search').fill(query)
    await click('#studioDialog .results button:has-text("'+name+'")')
  }
  const switchFile=async name=>{
    await click('#fileSwitch')
    await click('#studioDialog .results button:has-text("'+name+'")')
    await $('#fileSwitch[data-filename="'+name+'"]').waitFor({state:'attached'})
    await saved()
  }
  await page.goto(origin+'/#studio')
  await saved()
  await switchFile(file)
  await click('#go-review')
  await $('#ideas[open]').waitFor()
  await find('Outline','source tree')
  await $('body[data-page="design"][data-mode="split"] #tree').waitFor()
  await click('button[data-mode="canvas"]')
  await find('References')
  await $('#refDialog[open]').waitFor()
  await page.keyboard.press('Escape')
  await find('Snapping','guides')
  await $('#snapMode:focus').waitFor()
  await page.keyboard.press('Control+k')
  await field('Search').fill('service catalog')
  await page.keyboard.press('Enter')
  await $('#ideas[open][data-view="catalog"]').waitFor()
  await click('#ideas [data-close]')
  await click('#previewMenu')
  await click('#studioDialog button:has-text("Find a tool")')
  await page.keyboard.press('Escape')
  assert.equal(readFileSync(join(dir,file),'utf8'),start)
  await switchFile('Workshop.d2')
  await find('Connector routing')
  await $('#d2Routing:focus').waitFor()
  await click('button[data-mode="canvas"]')
  await find('Toggle dark theme')
  await page.setViewportSize({width:390,height:844})
  await switchFile('Timeline.d2')
  await click('#modebar .front button:has-text("Sequence")')
  await $('#sequencePanel .seqItem').waitFor()
  await click('#inspector [data-action=inspector]')
  await page.setViewportSize({width:320,height:720})
  await find('Sequence editor','participants')
  await $('#sequencePanel .seqItem').waitFor()
  assert.deepEqual(errors,[])
  console.log('Passed Review to Outline, References, Snapping, Quick find to catalog, unchanged source, D2 routing, mobile sequence and dark mode.')
}
