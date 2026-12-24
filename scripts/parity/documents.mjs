import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {writeStory,readStory} from '../../src/core/story-source.mjs'
import {writeViews} from '../../src/core/named-views.mjs'

export const privateNote='InternalAttachment713'
export const speakerNote='SpeakerOnly622'
export const comment='InternalComment549'

export async function withMcp(env,run){
  const client=new Client({name:'file-parity',version:'1'})
  try{
    await client.connect(new StdioClientTransport({command:process.execPath,args:['mcp.mjs'],env}))
    await run(async(name,args)=>{
      const result=await client.callTool({name,arguments:args})
      assert.ok(!result.isError,name+' '+result.content[0].text.slice(0,250))
      return result.structuredContent
    })
  }finally{await client.close()}
}

export const topology=graph=>({
  nodes:graph.shapes.map(n=>n.id).sort(),
  edges:graph.edges.map(e=>[e.id,e.src,e.dst]).sort()
})

// Author through the real writer. The private attachment lives in the library
// beside the source. A separate presenter note and comment live in the source.
export async function seed(call,dir,format){
  const az=format==='azweave',name='Parity.'+format
  const api=az?'platform.api':'api',hidden=az?'platform.db':'db'
  let text=az?readFileSync('examples/Orders platform.azweave','utf8'):
    '# @layout elk\napi: Orders API\ndb: Orders DB\napi -> db: Read\napi -> db: Write\n'
  const scenes=az?readStory(text):[
    {mode:'all',ids:[],title:'Overview',caption:'Follow the order',notes:''},
    {mode:'focus',ids:['api'],title:'Request',caption:'Receive an order',notes:''}
  ]
  scenes[0].notes=speakerNote
  scenes.push({mode:'only',ids:[api],title:'Single service',caption:'The API',notes:''},
    {mode:'all',ids:[],view:'view-1',title:'Briefing',caption:'Customer scope',notes:''})
  text=writeStory(text,true,scenes)+'# '+comment+'\n'
  text=writeViews(text,[{id:'view-1',name:'Briefing',preset:'full',include:[],exclude:[hidden],collapsed:[]}])
  const validated=await call(az?'compile_azweave':'validate_d2',{text})
  const graph=await call('inspect_visual',{text,format})
  assert.deepEqual(topology(graph),topology(validated))
  assert.ok(graph.shapes.some(n=>n.id===api))
  let {revision}=await call('create_diagram',{name,text})
  for(const edit of [
    {kind:'content',action:{op:'create',id:'brief',format:'markdown',content:'## Public scope'}},
    {kind:'explanation',action:{op:'add',from:'brief',to:api}}
  ]){
    const plan=await call('preview_visual_edit',{name,edit})
    const applied=await call('apply_visual_edit',{name,edit,revision})
    assert.equal(readFileSync(join(dir,name),'utf8'),plan.text)
    revision=applied.revision
    text=plan.text
  }
  await call('set_documentation',{name,revision,documentationRevision:'none',
    item:{id:'internal',kind:'markdown',target:{node:api},title:'Internal',content:privateNote}})
  const saved=await call('inspect_visual',{name})
  assert.deepEqual(topology(saved).edges,topology(graph).edges)
  assert.equal(saved.explanations.length,1)
  assert.equal(saved.explanations[0].broken,false)
  return {name,text,scenes,format,api,hidden,topology:topology(saved)}
}

export async function openDiagram(browser,origin,name,shell=''){
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  page.setDefaultTimeout(20000)
  await page.addInitScript(n=>localStorage.setItem('last',n),name)
  await page.goto(origin+'/'+shell)
  await page.waitForFunction(n=>{
    const control=document.querySelector('#fileSwitch')
    return control?.dataset.filename===n||control?.title===n+' · Switch diagram'
  },name)
  await page.locator('#presentNow:enabled').waitFor({state:'attached'})
  return page
}
