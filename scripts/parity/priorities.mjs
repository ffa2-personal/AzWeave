import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'

// AW-50 meeting: the customer changed who calls the API and the design was revised.
const file='Customer web app.azweave'
const revised=`# azweave: 0.2
decisions: {
  private-api: "Only the web server calls the API" {status: superseded}
  browser-api: "The browser calls the API directly" {
    status: agreed
    supersedes: private-api
    on: "browser -> api"
  }
  public-api: "Public HTTPS with user tokens" {
    status: proposed
    on: api
  }
}
questions: {
  recovery: "How much downtime and data loss can the business accept?" {
    rule: restore
    on: db
  }
}
direction: right
browser: Browser
web: Front end {service: azure.static-web-apps}
api: API {
  service: azure.app-service
  identity: system-assigned
}
db: Database {service: azure.sql-database}
browser -> web: Load the app
browser -> api: Request
api -> db: Query {authentication: managed-identity}
`

export default async function run({browser,dir,env,origin}){
  writeFileSync(join(dir,file),revised)
  const client=new Client({name:'priorities',version:'1'})
  try{
    await client.connect(new StdioClientTransport({command:process.execPath,args:['mcp.mjs'],env}))
    const call=async(name,args={})=>{
      const r=await client.callTool({name,arguments:{name:file,...args}})
      assert.ok(!r.isError,r.content[0].text.slice(0,200));return r.structuredContent
    }
    const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(20000)
    const $=s=>page.locator(s).first()
    const load=async()=>{
      await page.waitForSelector('#status:not(.busy)',{state:'attached'})
      await page.waitForSelector('#presentNow:enabled',{state:'attached'})
      await $('#go-review').click()
      await $('.reviewRow').waitFor()
    }
    const tab=async id=>{
      await $('[data-review-tab="'+id+'"]').click()
      await page.waitForSelector('#ideas[open][data-view="'+id+'"]',{state:'attached'})
      await page.waitForTimeout(120)
    }
    const agrees=async()=>{
      const {priorities}=await call('review_design')
      await tab('review')
      assert.equal(await $('.reviewFirst strong').textContent(),priorities.ask.question)
      assert.match(await $('.reviewFirst .reviewMore').textContent(),/more questions? for the customer|topics? for us/)
      // Studio lists dependency findings in their own tab.
      const {findings}=await call('review_design')
      const own=priorities.items.filter(i=>i.rule&&findings.some(f=>f.id===i.rule&&f.pillar!=='Dependencies')).map(i=>i.title)
      assert.deepEqual((await page.locator('.reviewRow strong').allTextContents()).slice(0,own.length),own)
      return priorities
    }
    await page.goto(origin)
    await load()
    const before=await agrees()
    assert.equal(before.ask.record,'recovery')
    assert.deepEqual(before.agreed.map(d=>d.id),['browser-api'])
    assert.deepEqual(before.proposed.map(d=>d.id),['public-api'])
    if(process.env.AW50_SHOTS)await page.screenshot({path:join(process.env.AW50_SHOTS,'review-desktop.png')})
    await tab('decisions')
    const statuses=Object.fromEntries(await page.locator('.reviewRow').evaluateAll(rows=>rows.map(r=>[r.dataset.key,r.querySelector('.reviewState').dataset.state])))
    assert.deepEqual(statuses,{'private-api':'superseded','browser-api':'agreed','public-api':'proposed'})
    console.log('PASS revised design shows the same first question, count, order and decision status as MCP')

    await tab('review')
    await $('.reviewFirst').getByRole('button',{name:'Open question'}).click()
    await $('.reviewRow[data-key="recovery"][aria-pressed=true]').waitFor()
    await $('#ideaList textarea:visible').fill('One hour of downtime, no data loss.')
    await page.locator('#ideas').getByRole('button',{name:'Save answer',exact:true}).first().click()
    for(let i=0;i<80&&!/status: answered/.test(readFileSync(join(dir,file),'utf8'));i++)await page.waitForTimeout(100)
    const answered=await agrees()
    assert.notEqual(answered.ask.record,'recovery')
    assert.equal(answered.remaining,before.remaining-1)
    console.log('PASS an answer in Studio moves MCP to the next question')

    const {revision}=await call('inspect_diagram')
    await call('record_question',{revision,id:'recovery',status:'open',text:'How much downtime and data loss can the business accept?'})
    await page.reload()
    await load()
    assert.equal((await agrees()).ask.record,'recovery')
    console.log('PASS a question reopened through MCP returns to the top in Studio')

    // The notice must stay readable in the dark theme.
    const contrast=()=>page.evaluate(()=>{
      const luminance=c=>{const [r,g,b]=c.match(/[\d.]+/g).slice(0,3).map(v=>(v/=255)<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b}
      const box=document.querySelector('.reviewFirst'),back=luminance(getComputedStyle(box).backgroundColor)
      return Math.min(...[...box.querySelectorAll('small,strong,p')].map(e=>{const l=luminance(getComputedStyle(e).color);return (Math.max(l,back)+.05)/(Math.min(l,back)+.05)}))
    })
    assert.ok(await contrast()>=4.5,'light contrast')
    await page.evaluate(()=>document.body.classList.add('evening'))
    if(process.env.AW50_SHOTS)await page.screenshot({path:join(process.env.AW50_SHOTS,'review-dark.png')})
    assert.ok(await contrast()>=4.5,'dark contrast')
    await page.evaluate(()=>document.body.classList.remove('evening'))

    const status=async()=>{
      const {agreed,proposed}=(await call('review_design')).priorities
      return agreed.some(d=>d.id==='public-api')?'agreed':proposed.some(d=>d.id==='public-api')?'proposed':'neither'
    }
    const change=async(to,confirm)=>{
      await tab('decisions')
      await $('.reviewRow[data-key="public-api"]').click()
      await page.locator('#ideas').getByRole('button',{name:'Edit decision',exact:true}).first().click()
      const dialog=page.locator('#studioDialog')
      await dialog.getByLabel('Status',{exact:true}).selectOption(to)
      if(confirm){
        // Agreement always needs the SE's explicit confirmation.
        await dialog.getByRole('button',{name:'Save changes',exact:true}).click()
        await $('#studioDialog .error:not(:empty)').waitFor()
        assert.equal(await status(),'proposed')
        await $('#studioDialog input[type=checkbox]').click()
      }
      await dialog.getByRole('button',{name:'Save changes',exact:true}).click()
      for(let i=0;i<50&&await status()!==to;i++)await page.waitForTimeout(100)
      assert.equal(await status(),to)
    }
    assert.equal(await status(),'proposed')
    await change('agreed',true)
    await change('proposed',false)
    console.log('PASS a decision confirmed in Studio reads as agreed in MCP and can be reversed')

    for(const width of [390,320]){
      await page.setViewportSize({width,height:780})
      await tab('review')
      const box=await $('.reviewFirst').boundingBox()
      assert.ok(box.x>=0&&box.x+box.width<=width,'notice fits at '+width)
      if(process.env.AW50_SHOTS&&width===390)await page.screenshot({path:join(process.env.AW50_SHOTS,'review-mobile.png')})
    }
    assert.deepEqual(errors,[])
    console.log('PASS narrow screens')
  }finally{await client.close()}
}
