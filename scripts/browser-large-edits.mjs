import assert from 'node:assert/strict'
import {readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {mortgageFlow} from '../src/core/flowchart.mjs'

// An edit in Code before anything is pinned, a move, a new note, service or
// connection, a removal, a new label or a new size, or a move into another
// group or out of one, on a large TALA diagram that is already arranged keeps
// that arrangement: no new layout runs, until Reapply layout asks for one,
// and the drawing is back within a few seconds. Prints the timings so a
// regression is visible in the log. The same holds for a file with boards,
// page by page, for swimlanes and for a sequence.
const kinds=[
  ['app-service','app-services'],['functions','function-apps'],['sql-database','sql-database'],
  ['storage-account','storage-accounts'],['key-vault','key-vaults'],['api-management','api-management-services'],
  ['service-bus','azure-service-bus'],['cosmos-db','azure-cosmos-db'],['container-apps','worker-container-app']
]
export function largeDiagram(semantic,groups=4,each=9){
  const lines=semantic?['# azweave: 0.7']:[]
  lines.push('direction: right')
  for(let g=0;g<groups;g++){
    lines.push(`zone${g}: Zone ${g+1} {`)
    for(let i=0;i<each;i++){
      const [kind,icon]=kinds[(g*each+i)%kinds.length]
      lines.push(`  s${i}: Service ${g+1}.${i+1} {${semantic?'service: azure.'+kind:`icon: "azure:${icon}"`}}`)
    }
    for(let i=1;i<each;i++)lines.push(`  s${i-1} -> s${i}: Call`)
    lines.push('}')
  }
  // Cross links make it a realistic, harder arrangement than parallel chains.
  for(let g=1;g<groups;g++)for(let i=0;i<each;i+=2)lines.push(`zone${g-1}.s${i} -> zone${g}.s${(i*3+g)%each}: Handoff`)
  return lines.join('\n')+'\n'
}

// Calls to the local API and redraws, timed in the page.
const probe=()=>{
  const log=window.__largeEdits={calls:[],lastDraw:0}
  const fetch=window.fetch
  window.fetch=async(url,init)=>{
    const action=String(url).match(/\/api\/(\w+)/)?.[1]
    if(!action)return fetch(url,init)
    let body={}
    try{body=JSON.parse(init?.body||'{}')}catch{}
    const call={action,wait:!!body.wait,elk:body.previewLayout==='elk',kind:body.edit?.kind,start:performance.now()}
    log.calls.push(call)
    try{
      const response=await fetch(url,init)
      if(action==='d2'||action==='studioPreview')response.clone().json().then(r=>{call.pending=!!r?.pending;call.layout=r?.layout},()=>{})
      return response
    }finally{call.end=performance.now()}
  }
  addEventListener('DOMContentLoaded',()=>{
    new MutationObserver(()=>log.lastDraw=performance.now()).observe(document.querySelector('#drawing'),{childList:true})
  })
}

export async function checkLargeEdits(browser,base,dir,{report=console.log,limits=true,shot}={}){
  const page=await browser.newPage({viewport:{width:1500,height:950}}),errors=[],files=[],results=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(240000)
  await page.addInitScript(probe)
  const $=s=>page.locator(s)
  const now=()=>page.evaluate(()=>performance.now())
  // Settled: nothing in flight and no redraw for a second, and the file is saved.
  const settle=async since=>{
    await page.waitForFunction(()=>{
      const {calls}=window.__largeEdits
      const idle=calls.every(c=>c.end!==undefined)
      const last=Math.max(0,...calls.map(c=>c.end??Infinity),window.__largeEdits.lastDraw||0)
      return idle&&performance.now()-last>1000&&document.querySelector('#status span')?.textContent==='Saved locally'
    },null,{polling:200})
    return page.evaluate(since=>{
      const {calls}=window.__largeEdits
      const after=calls.filter(c=>c.start>=since&&c.end!==undefined)
      return {settled:Math.max(since,...after.map(c=>c.end))-since,
        calls:after.map(c=>({action:c.action,ms:Math.round(c.end-c.start),wait:c.wait||undefined,elk:c.elk||undefined,pending:c.pending||undefined,layout:c.layout,kind:c.kind}))}
    },since)
  }
  const drawn=since=>page.waitForFunction(since=>window.__largeEdits.lastDraw>since,since,{polling:50}).then(()=>page.evaluate(s=>window.__largeEdits.lastDraw-s,since))
  try{
    for(const ext of ['azweave','d2']){
      const name='Large.'+ext,path=join(dir,name),semantic=ext==='azweave'
      writeFileSync(path,largeDiagram(semantic))
      files.push(path)
      await page.goto(base)
      await $('.previewBrand').click()
      // The first arrangement is TALA's own and may take a while.
      let start=await now()
      await page.getByRole('button',{name:'Open '+name,exact:true}).click()
      await $('#drawing g[data-id="zone0.s0"]').waitFor()
      const opened=await settle(start)
      report(`${ext} open: ${Math.round(opened.settled)} ms`,JSON.stringify(opened.calls))

      // Edit the source before anything is pinned: the new service is drawn
      // beside the arrangement shown, and no position is saved.
      await $('button[data-mode=split]').click()
      const service=semantic?'extra: Extra {service: azure.key-vault}':'extra: Extra {icon: "azure:key-vaults"}'
      start=await now()
      await $('#editor .cm-content').fill(readFileSync(path,'utf8')+service+'\nextra -> zone0.s0\n')
      await $('#drawing g[data-id="extra"]').waitFor()
      const coded=await drawn(start),code=await settle(start)
      results.push({ext,action:'code',drawn:Math.round(coded),settled:Math.round(code.settled),calls:code.calls})
      report(`${ext} code: drawn ${Math.round(coded)} ms, settled ${Math.round(code.settled)} ms`,JSON.stringify(code.calls))
      assert.doesNotMatch(readFileSync(path,'utf8'),/^# @azweave /m,'an edit in Code sets no positions')
      await $('button[data-mode=canvas]').click()
      if(await $('#inspector').isHidden())await $('#modebar [data-action=inspector]').click().catch(()=>{})
      if(!await $('#preview.editing').count())await $('button[data-tool=select]').click()
      await $('#preview.editing').waitFor()
      // Reapply layout offers TALA's own arrangement, and the source stays as it is.
      if(await $('#designTools').isHidden())await $('[data-action=tools]').click()
      const unpinned=readFileSync(path,'utf8')
      await $('#resetLayoutBtn').click()
      await $('#studioDialog h2').filter({hasText:'Reapply the TALA layout?'}).waitFor()
      assert.match(await $('#studioDialog').textContent(),/drawn where they fit/)
      start=await now()
      await $('#studioDialog [data-reapply]').click()
      // The layout request follows the edit's short pause; settle once it is sent.
      await page.waitForFunction(since=>window.__largeEdits.calls.some(c=>c.action==='d2'&&c.start>=since),start,{polling:50})
      const fresh=await settle(start)
      assert.ok(fresh.calls.some(c=>c.action==='d2'&&(c.wait||c.pending||c.layout==='tala')),'TALA arranges again')
      assert.equal(readFileSync(path,'utf8'),unpinned,'arranging again changes no source')
      report(`${ext} reapply unpinned: settled ${Math.round(fresh.settled)} ms`,JSON.stringify(fresh.calls))
      await $('#resetLayoutBtn').waitFor({state:'hidden'})

      // Drag one service.
      const node=$('#drawing g[data-id="zone1.s4"]')
      await node.evaluate(g=>g.querySelector(':scope > .shape')?.scrollIntoView?.())
      const box=await node.locator(':scope > .shape').first().boundingBox()
      const before=await node.evaluate(g=>[g.d2Shape.pos.x,g.d2Shape.pos.y])
      await page.mouse.move(box.x+box.width/2,box.y+box.height/2)
      await page.mouse.down()
      await page.mouse.move(box.x+box.width/2+30,box.y+box.height/2+40,{steps:6})
      start=await now()
      await page.mouse.up()
      const visible=await drawn(start)
      const moved=await settle(start)
      const after=await page.locator('#drawing g[data-id="zone1.s4"]').evaluate(g=>[g.d2Shape.pos.x,g.d2Shape.pos.y])
      assert.ok(after[0]>before[0]&&after[1]>before[1],`zone1.s4 should move: ${before} → ${after}`)
      results.push({ext,action:'drag',drawn:Math.round(visible),settled:Math.round(moved.settled),calls:moved.calls})
      report(`${ext} drag: drawn ${Math.round(visible)} ms, settled ${Math.round(moved.settled)} ms`,JSON.stringify(moved.calls))
      const positions=JSON.parse(readFileSync(path,'utf8').match(/^# @azweave (\{.*\})$/m)[1]).positions
      assert.equal(Object.keys(positions).length>=36,true,'the move pins the arrangement')
      await shot?.(page,ext+'-moved')

      // Add a Markdown note.
      await page.keyboard.press('Escape')
      await page.keyboard.press('m')
      const insert=$('#studioDialog button.primary').filter({hasText:'Insert block'})
      await insert.waitFor()
      start=await now()
      await insert.click()
      await $('#studioDialog').waitFor({state:'hidden'})
      const closed=await now()-start
      await $('#drawing g[data-id="markdown_block"]').waitFor()
      const shown=await now()-start
      const added=await settle(start)
      results.push({ext,action:'note',closed:Math.round(closed),drawn:Math.round(shown),settled:Math.round(added.settled),calls:added.calls})
      report(`${ext} note: dialog ${Math.round(closed)} ms, drawn ${Math.round(shown)} ms, settled ${Math.round(added.settled)} ms`,JSON.stringify(added.calls))
      // Nothing moved under the note.
      const kept=JSON.parse(readFileSync(path,'utf8').match(/^# @azweave (\{.*\})$/m)[1]).positions
      for(const [id,p] of Object.entries(positions))assert.deepEqual(kept[id],p,`${id} keeps its place`)
      assert.ok(kept.markdown_block,'the note is placed beside the arrangement')
      await shot?.(page,ext+'-note')

      // Remove a service and its connections.
      await page.keyboard.press('Escape')
      await $('#drawing g[data-id="zone3.s8"]').locator('text').first().click({force:true})
      start=await now()
      await page.keyboard.press('Delete')
      await $('#drawing g[data-id="zone3.s8"]').waitFor({state:'detached'})
      const gone=await now()-start
      const removed=await settle(start)
      results.push({ext,action:'remove',drawn:Math.round(gone),settled:Math.round(removed.settled),calls:removed.calls})
      report(`${ext} remove: drawn ${Math.round(gone)} ms, settled ${Math.round(removed.settled)} ms`,JSON.stringify(removed.calls))
      const left=JSON.parse(readFileSync(path,'utf8').match(/^# @azweave (\{.*\})$/m)[1]).positions
      for(const [id,p] of Object.entries(kept))if(id!=='zone3.s8')assert.deepEqual(left[id],p,`${id} stays after the removal`)

      // The next edits each add one thing; nothing that is drawn moves.
      const placed=()=>JSON.parse(readFileSync(path,'utf8').match(/^# @azweave (\{.*\})$/m)[1]).positions
      const timed=async(action,run,except=[])=>{
        const earlier=placed()
        const start=await now()
        await run()
        const seen=await drawn(start)
        const done=await settle(start)
        results.push({ext,action,drawn:Math.round(seen),settled:Math.round(done.settled),calls:done.calls})
        report(`${ext} ${action}: drawn ${Math.round(seen)} ms, settled ${Math.round(done.settled)} ms`,JSON.stringify(done.calls))
        const later=placed()
        for(const [key,p] of Object.entries(earlier))if(!except.includes(key))assert.deepEqual(later[key],p,`${key} stays after the ${action}`)
        return Object.keys(later).filter(key=>!Object.hasOwn(earlier,key))
      }
      // Drag an icon from the palette onto empty canvas.
      await page.keyboard.press('Escape')
      // The palette and Reapply layout sit in the editing bar under Design tools.
      const tools=async()=>{if(await $('#designTools').isHidden())await $('[data-action=tools]').click()}
      await tools()
      await $('#paletteBtn').click()
      await $('#paletteSearch').fill('Cosmos DB')
      const area=await $('#canvas').boundingBox()
      const dropped=await timed('palette',()=>$('#paletteItems button').first().dragTo($('#canvas'),
        {targetPosition:{x:Math.floor(area.width*.92),y:Math.floor(area.height*.12)}}))
      assert.equal(dropped.length,1,'the dropped service is placed where it fell')
      await $('#drawing g[data-id="'+dropped[0]+'"]').waitFor()
      await $('#hidePalette').click()
      // Add a service from Insert: it goes to the right of the drawing.
      await page.keyboard.press('Escape')
      await $('#insertObjects').click()
      await $('.insertPanel input').fill('Key Vault')
      const inserted=await timed('service',()=>$('.insertTile').filter({hasText:'Key Vault'}).first().click())
      assert.equal(inserted.length,1,'the new service is placed beside the drawing')
      await $('#drawing g[data-id="'+inserted[0]+'"]').waitFor()
      if(await $('.insertPanel').isVisible())await $('.insertPanel').getByRole('button',{name:'Close Insert'}).click()
      // Draw a connection with the connect tool.
      await page.keyboard.press('Escape')
      await $('[data-tool=connect]').click()
      await $('#drawing g[data-id="zone0.s1"]').locator('text').first().click({force:true})
      await timed('connect',()=>$('#drawing g[data-id="zone2.s5"]').locator('text').first().click({force:true}))
      assert.match(readFileSync(path,'utf8'),/^zone0\.s1 -> zone2\.s5$/m,'the connection is saved')
      await shot?.(page,ext+'-added')

      // Relabel and resize a service from the inspector. It may then overlap
      // its neighbours; nothing moves to make room.
      await page.keyboard.press('Escape')
      await $('button[data-tool=select]').click()
      const pick=async id=>{
        await $(`#drawing g[data-id="${id}"] > .shape`).first().click({force:true})
        await page.waitForFunction(id=>document.querySelector(`#drawing g[data-id="${id}"]`)?.classList.contains('selected'),id,{timeout:5000})
      }
      await pick('zone1.s2')
      await $('#inspectorBody').getByRole('button',{name:'Edit label'}).click()
      await $('#studioDialog textarea').fill('Orders API with a much longer name')
      await timed('relabel',()=>$('#studioDialog button.primary').filter({hasText:'Save label'}).click())
      assert.match(readFileSync(path,'utf8'),/s2: (?:"Orders API with a much longer name"|Orders API with a much longer name) \{/,'the label is saved')
      await pick('zone1.s3')
      await $('#inspectorBody input[data-size=width]').fill('260')
      await $('#inspectorBody input[data-size=height]').fill('120')
      await timed('resize',()=>$('#inspectorBody [data-size=apply]').click())
      const resized=await $('#drawing g[data-id="zone1.s3"]').evaluate(g=>[g.d2Shape.width,g.d2Shape.height])
      assert.deepEqual(resized,[260,120],'the service takes the size entered')
      // Move the dropped service into another group with the group dialog.
      await page.keyboard.press('Escape')
      await tools()
      await $('#groupBtn').click()
      await $('#groupTarget').selectOption('zone2')
      await $(`#groupMembers input[value="${dropped[0]}"]`).check()
      const regrouped=await timed('group',()=>$('#applyGroup').click(),[dropped[0]])
      assert.deepEqual(regrouped,['zone2.'+dropped[0]],'the service moves into the group')
      await $(`#drawing g[data-id="zone2.${dropped[0]}"]`).waitFor()
      // Move a connected service out of its group. Its box keeps TALA's size,
      // which only the earlier arrangement can tell.
      await $('#groupBtn').click()
      await $('#groupTarget').selectOption('')
      await $('#groupMembers input[value="zone0.s1"]').check()
      const ungrouped=await timed('ungroup',()=>$('#applyGroup').click(),['zone0.s1'])
      assert.deepEqual(ungrouped,['s1'],'the service moves out of its group')
      await $('#drawing g[data-id="s1"]').waitFor()
      await shot?.(page,ext+'-changed')

      // Reapply layout says what it discards and asks first.
      await tools()
      const reapply=$('#resetLayoutBtn')
      await reapply.waitFor()
      assert.equal(await reapply.textContent(),'Reapply layout')
      await shot?.(page,ext+'-toolbar')
      const pinned=readFileSync(path,'utf8'),count=Object.keys(placed()).length
      await reapply.click()
      const ask=$('#studioDialog')
      await ask.locator('h2').filter({hasText:'Reapply the TALA layout?'}).waitFor()
      assert.match(await ask.textContent(),new RegExp(`The ${count} positions set by dragging or inserting will be discarded`))
      await shot?.(page,ext+'-reapply')
      await ask.getByRole('button',{name:'Keep my positions'}).click()
      await ask.waitFor({state:'hidden'})
      assert.equal(readFileSync(path,'utf8'),pinned,'keeping the positions changes nothing')
      await reapply.click()
      start=await now()
      await ask.locator('[data-reapply]').click()
      await page.waitForFunction(()=>document.querySelector('#status span')?.textContent==='Saved locally')
      const arranged=await settle(start)
      const text=readFileSync(path,'utf8')
      assert.doesNotMatch(text,/^# @azweave /m,'the positions are discarded')
      assert.equal(text,pinned.replace(/^# @azweave .*\r?\n?/m,''),'nothing else changes')
      assert.ok(arranged.calls.some(c=>c.action==='d2'&&(c.wait||c.pending||c.layout==='tala')),'TALA arranges again')
      report(`${ext} reapply: settled ${Math.round(arranged.settled)} ms`,JSON.stringify(arranged.calls))
      await reapply.waitFor({state:'hidden'})
    }
    // Boards, swimlanes and a sequence: an edit in Code is drawn on what was
    // shown, on every page, and nothing is arranged again.
    const steps='steps: {\n  one: {\n    queue: Queue\n    zone0.s2 -> queue\n  }\n  two: {\n    worker: Worker\n    queue -> worker\n  }\n}\n'+
      'layers: {\n  detail: {\n    a: A\n    b: B\n    a -> b\n  }\n}\n'
    const lanes=[{id:'lane_1',name:'Applicant',steps:['submit']},{id:'lane_2',name:'Intake',steps:['complete','request']},{id:'lane_3',name:'Underwriting',steps:['review']}]
    const onBase=line=>text=>text.replace('direction: right\n','direction: right\n'+line+'\nextra -> zone0.s0\n')
    const kinds=[
      ['Lanes.d2','# @layout tala\n'+mortgageFlow.replace('}}','},"lanes":'+JSON.stringify(lanes)+'}'),text=>text+'archive: Archive\nreview -> archive\n','Archive'],
      ['Sequence.d2','# @layout tala\nlayout: sequence\nuser: User\nweb: Web app\napi: Orders API\nuser -> web: Sign in\nweb -> api: Token\napi -> web: Result\n',
        text=>text+'cache: Cache\napi -> cache: Store\n','Cache'],
      ['Boards.azweave',largeDiagram(true,2,6)+steps,onBase('extra: Extra {service: azure.key-vault}'),'Extra','Step · two'],
      ['Boards.d2',largeDiagram(false,2,6)+steps,onBase('extra: Extra {icon: "azure:key-vaults"}'),'Extra','Step · two']
    ]
    for(const [name,text,edit,label,board] of kinds){
      const path=join(dir,name)
      writeFileSync(path,text)
      files.push(path)
      await $('.previewBrand').click()
      let start=await now()
      await page.getByRole('button',{name:'Open '+name,exact:true}).click()
      await $('#fileSwitch[data-filename="'+name+'"]').waitFor({state:'attached'})
      await $('#drawing svg').first().waitFor()
      const opened=await settle(start)
      report(`${name} open: ${Math.round(opened.settled)} ms`,JSON.stringify(opened.calls))
      await $('button[data-mode=split]').click()
      start=await now()
      await $('#editor .cm-content').fill(edit(readFileSync(path,'utf8')))
      await $('#drawing svg text').filter({hasText:label}).first().waitFor()
      const coded=await drawn(start),code=await settle(start)
      results.push({ext:name,action:'code',drawn:Math.round(coded),settled:Math.round(code.settled),calls:code.calls})
      report(`${name} code: drawn ${Math.round(coded)} ms, settled ${Math.round(code.settled)} ms`,JSON.stringify(code.calls))
      assert.ok(await page.evaluate(()=>document.querySelector('#drawing svg').dataset.kept!==undefined),name+' is drawn on the arrangement shown')
      assert.doesNotMatch(readFileSync(path,'utf8'),/^# @azweave /m,'an edit in Code sets no positions')
      await $('button[data-mode=canvas]').click()
      await shot?.(page,name)
      if(!board)continue
      // The step shows the new service too.
      await $('#modebar .front .outline').filter({hasText:'Views'}).click()
      await $('#boardPage').selectOption({label:board})
      await $('#exploreCanvas svg text').filter({hasText:label}).first().waitFor()
      await shot?.(page,name+'-step')
      await $('#boardPage').selectOption({index:0})
      await page.keyboard.press('Escape')
    }
    if(limits)for(const r of results){
      // No call after an edit waits for TALA or shows a stand-in, and the drawing is back promptly.
      const tala=r.calls.filter(c=>c.pending||c.wait)
      assert.deepEqual(tala,[],`${r.ext} ${r.action} ran TALA again`)
      assert.ok(r.settled<4000,`${r.ext} ${r.action} took ${r.settled} ms`)
    }
    assert.deepEqual(errors,[])
    return results
  }finally{
    await page.close()
    for(const path of files)for(const end of ['','.history.jsonl'])rmSync(path+end,{force:true})
  }
}
