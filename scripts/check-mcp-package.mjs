// Installs the built package the way a user does: npx, from a web address,
// with an empty npm cache and home folder. Needs network access.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import {once} from 'node:events'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import access from './parity/tools.json' with {type:'json'}
import {buildMcp} from './build-mcp.mjs'
import {blankIcon} from '../src/core/blank-icon.mjs'

const root=fs.mkdtempSync(join(tmpdir(),'azweave-npx-')),archive=fs.readFileSync(await buildMcp(join(root,'out')))
const site=http.createServer((_,res)=>{res.setHeader('Content-Type','application/octet-stream');res.end(archive)}).listen(0,'127.0.0.1')
await once(site,'listening')
const address=`http://127.0.0.1:${site.address().port}/azweave-mcp.tgz`
const npx=process.platform==='win32'?['cmd',['/c','npx']]:['npx',[]]
const env={...process.env,HOME:root,USERPROFILE:root,npm_config_cache:join(root,'cache')}
for(const name of ['AZWEAVE_DIR','AZWEAVE_ICON_ARCHIVES'])delete env[name]
async function start(...flags){
  const began=Date.now(),client=new Client({name:'npx-check',version:'1'})
  await client.connect(new StdioClientTransport({command:npx[0],args:[...npx[1],'-y','--allow-remote=root',address,...flags],cwd:root,env}),{timeout:180_000})
  return {client,ms:Date.now()-began}
}
const text='# azweave: 0.4\napi: "Orders API" {service: azure.app-service}\n'
const picture=async client=>(await client.callTool({name:'render_diagram',arguments:{text,format:'azweave'}})).content.find(({resource})=>resource).resource.text
try{
  let {client,ms}=await start()
  assert.deepEqual((await client.listTools()).tools.map(({name})=>name).sort(),Object.values(access).flat().sort())
  const saved=await client.callTool({name:'create_diagram',arguments:{name:'Orders.azweave',text}})
  assert.equal(saved.isError,undefined,saved.content[0].text)
  assert.ok(fs.existsSync(join(root,'Documents','AzWeave','Orders.azweave')))
  const png=await client.callTool({name:'render_diagram',arguments:{text,format:'azweave',output:'png'}})
  assert.equal(png.content[1]?.type,'image',png.content[0].text)
  await client.close()
  const first=ms
  const catalog=fs.globSync(join(root,'cache/_npx/*/node_modules/azweave-mcp/generated/microsoft.json'))[0]
  for(let n=0;n<90&&fs.readFileSync(catalog,'utf8').includes(blankIcon);n++)await new Promise(resolve=>setTimeout(resolve,1000))
  ;({client,ms}=await start())
  const svg=await picture(client),images=[...svg.matchAll(/data:image\/svg\+xml;base64,([\w+/=]+)/g)].map(([,data])=>Buffer.from(data,'base64').length)
  await client.close()
  assert.ok(images.some(size=>size>200),'The icons did not arrive by the second start.')
  // The published commands ask for the core tools.
  ;({client}=await start('--tools=core'))
  assert.equal((await client.listTools()).tools.length,25)
  const {structuredContent:{revision}}=await client.callTool({name:'create_diagram',arguments:{name:'Kept.azweave',text}})
  const kept=await client.callTool({name:'update_diagram',arguments:{name:'Kept.azweave',revision,text:text+'worker: Worker\napi -> worker\n'}})
  assert.equal(kept.structuredContent?.drawing,'kept',kept.content[0].text)
  await client.close()
  console.log(`First start ${first} ms with an empty cache, second ${ms} ms`)
}finally{
  site.close()
  site.closeAllConnections()
  fs.rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:300})
}
