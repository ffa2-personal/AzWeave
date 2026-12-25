import assert from 'node:assert/strict'
import {copyFileSync} from 'node:fs'
import {join} from 'node:path'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import groups from './controls.json' with {type:'json'}
import access from './tools.json' with {type:'json'}
import {walk} from './design.mjs'

// A multiset, since "Close", "Cancel" and fit buttons repeat. The parent
// container prevents a different dialog or a hidden copy in Insert qualifying.
async function inventory(page){
  const actual=await page.locator('button,select').evaluateAll(nodes=>nodes.map(el=>[
    el.parentElement.closest('[id]')?.id,el.id,
    el.title||el.getAttribute('aria-label')||el.innerText.trim(),
    el.dataset.action||el.dataset.page||el.dataset.tool||''
  ]))
  // Hidden text no longer includes line breaks between a title and its badge.
  const key=tuple=>JSON.stringify(tuple.map(s=>s?.replace(/\s+/g,'').toLowerCase()))
  const remaining=actual.map(key)
  const failures=[]
  for(const {destination,entry,controls} of groups){
    for(const control of controls){
      const i=remaining.indexOf(key(control))
      if(i<0)failures.push({destination,control})
      else remaining.splice(i,1)
    }
    if(!await page.locator(entry).first().isVisible())failures.push({destination,entry})
  }
  assert.equal(groups.flatMap(group=>group.controls).length,179)
  assert.deepEqual(failures,[])
}

async function checkTools(client,readOnly){
  const {tools}=await client.listTools()
  const expected=readOnly?access.read:Object.values(access).flat()
  assert.deepEqual(tools.map(t=>t.name).sort(),[...expected].sort())
  for(const {name,annotations} of tools){
    const read=access.read.includes(name)
    assert.deepEqual(annotations,{
      readOnlyHint:read,destructiveHint:access.destructive.includes(name),idempotentHint:read&&name!=='open_in_studio',openWorldHint:name==='open_in_studio'
    },name)
  }
}

export default async function studio({dir,origin,browser,env}){
  for(const name of ['Orders platform.azweave','Fabric sales intelligence.azweave'])
    copyFileSync(join('examples',name),join(dir,name))
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  page.setDefaultTimeout(20000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const $=s=>page.locator(s).first(),click=s=>$(s).click()
  const ready=()=>$('#presentNow:enabled').waitFor({state:'attached'})
  await page.goto(origin)
  await $('#drawing [data-id="platform.api"]').click()
  await $('#inspectorBody [data-field=owner]').waitFor()
  await inventory(page)
  await click('#go-review')
  await click('[data-review-tab=questions]')
  await page.locator('#ideas').getByRole('button',{name:'Add question',exact:true}).waitFor()
  await click('.reviewBack')
  await click('#previewMenu')
  for(const text of ['Settings','Shortcuts','Requirements','Find a tool','Home','Switch diagram','Edit story'])
    await $('#studioDialog').getByRole('button',{name:new RegExp('^'+text)}).waitFor()
  await page.locator('#studioDialog button').filter({hasText:'Settings'}).click()
  await page.locator('#studioDialog button').filter({hasText:'Open local folder'}).waitFor()
  await page.keyboard.press('Escape')
  await click('#fileSwitch')
  for(const title of ['Orders platform','Fabric sales intelligence'])
    await $('#studioDialog').getByRole('button',{name:new RegExp(title)}).first().waitFor()
  await page.keyboard.press('Escape')
  await click('#modebar [data-action=inspector]')
  console.log('PASS Studio command inventory, menu, settings and file picker')
  for(const readOnly of [true,false]){
    const client=new Client({name:'studio-parity',version:'1'})
    try{
      const args=readOnly?['mcp.mjs','--read-only']:['mcp.mjs']
      await client.connect(new StdioClientTransport({command:process.execPath,args,env}))
      await checkTools(client,readOnly)
      if(readOnly)continue
      const call=async(name,args,fail=false)=>{
        const result=await client.callTool({name,arguments:args})
        assert.equal(!!result.isError,fail,result.content[0].text.slice(0,400))
        return result.structuredContent
      }
      await walk({dir,origin,page,$,click,call,ready})
    }finally{await client.close()}
  }
  assert.deepEqual(errors,[])
}
