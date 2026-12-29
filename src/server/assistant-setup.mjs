import fs from 'node:fs'
import {homedir} from 'node:os'
import {basename,delimiter,dirname,isAbsolute,join} from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {randomUUID} from 'node:crypto'
import {pluginArgs,verifyPlugin} from './plugin.mjs'

const run=promisify(execFile)
const win=process.platform==='win32'
const mac=process.platform==='darwin'
const desktop=win&&process.env.APPDATA?join(process.env.APPDATA,'Claude','claude_desktop_config.json'):
  mac?join(homedir(),'Library','Application Support','Claude','claude_desktop_config.json'):null

// New connections start with the core tools; all includes the specialist ones.
export function entry(dir,write=false,all=false){
  const args=[join(import.meta.dirname,'..','..','mcp.mjs')]
  if(write!==true)args.push('--read-only')
  if(all!==true)args.push('--tools=core')
  return {command:process.execPath,args,env:{AZWEAVE_DIR:dir}}
}

// Only fixed client commands and server-generated arguments. Never pass
// browser-supplied paths, configuration text or shell commands to a process.
function findClient(client){
  if(!['copilot','codex','claude'].includes(client))return null
  const paths=(process.env.PATH||'').split(delimiter).filter(p=>isAbsolute(p)&&p!==process.cwd())
  for(const path of paths){
    // VS Code puts its own copilot launcher on PATH even without the CLI. It only offers to install it.
    if(client==='copilot'&&/^(copilot-shim|copilotCli)$/i.test(basename(path)))continue
    const file=join(path,client+(win?'.exe':''))
    if(fs.statSync(file,{throwIfNoEntry:false})?.isFile())return {file}
  }
  return null
}
export function setupInfo(dir){
  const clients=['copilot','codex','claude'].filter(id=>findClient(id))
  if(desktop&&fs.existsSync(dirname(desktop)))clients.push('desktop')
  return {clients,read:entry(dir),write:entry(dir,true),readAll:entry(dir,false,true),writeAll:entry(dir,true,true)}
}
export function installArgs(client,config){
  const {command,args,env}=config
  const library=`AZWEAVE_DIR=${env.AZWEAVE_DIR}`
  switch(client){
    case 'copilot':
    case 'codex':return ['mcp','add','azweave','--env',library,'--',command,...args]
    case 'claude':return ['mcp','add','--scope','user','azweave','--env',library,'--',command,...args]
    default:throw Error('Unsupported local client.')
  }
}
export function mergeDesktop(file,config){
  const stat=fs.lstatSync(file,{throwIfNoEntry:false})
  if(stat&&!stat.isFile())throw Error('Use manual setup for a linked settings file.')
  const original=stat?fs.readFileSync(file,'utf8'):'{}'
  let data
  try{data=JSON.parse(original.replace(/^\uFEFF/,''))}
  catch{throw Error('Claude settings contain invalid JSON. Fix the file or use manual setup.')}
  const object=v=>v&&typeof v==='object'&&!Array.isArray(v)
  if(!object(data)||('mcpServers' in data&&!object(data.mcpServers)))throw Error('Unrecognized Claude Desktop settings. Use manual setup.')
  data.mcpServers??={}
  if(JSON.stringify(data.mcpServers.azweave)===JSON.stringify(config))return
  data.mcpServers.azweave=config
  const tmp=file+'.'+randomUUID()
  fs.writeFileSync(tmp,JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600})
  try{
    if(stat){
      if(fs.readFileSync(file,'utf8')!==original)throw Error('Settings changed. Try again.')
      if(!fs.existsSync(file+'.azweave.bak'))fs.writeFileSync(file+'.azweave.bak',original,{flag:'wx',mode:0o600})
      fs.renameSync(tmp,file)
    }else fs.writeFileSync(file,fs.readFileSync(tmp),{flag:'wx',mode:0o600})
  }finally{fs.rmSync(tmp,{force:true})}
}
export async function install(dir,{client,write,all=false,plugin=false}){
  if(plugin){
    if(client!=='claude')throw Error('Plugin installation requires Claude Code.')
    const cli=findClient(client)
    if(!cli)throw Error('Claude Code was not found. Use manual MCP setup.')
    verifyPlugin()
    try{
      await run(cli.file,pluginArgs(dir,write),{windowsHide:true,timeout:30000})
    }catch{
      throw Error('Claude Code could not install the plugin. Check support for plugin install --marketplace and --config, or use MCP setup.')
    }
    return {message:`AzWeave plugin installed for Claude Code (${write===true?'editing enabled':'read-only'}). Start a new session and try /azweave:review followed by a filename.`}
  }
  const config=entry(dir,write,all)
  if(client==='desktop'&&desktop&&fs.existsSync(dirname(desktop))){
    mergeDesktop(desktop,config)
    return {message:'Claude Desktop configured. Quit it completely and reopen it.'}
  }
  const cli=findClient(client)
  if(!cli)throw Error('Client command not found. Use manual setup below.')
  try{
    await run(cli.file,installArgs(client,config),{windowsHide:true,timeout:20000})
  }catch(error){
    if(client==='copilot')throw Error(/already exists/i.test(error.stderr)?
      'AzWeave is already registered in GitHub Copilot, and that entry was kept. To replace it, run copilot mcp remove azweave and try again.':
      'Copilot CLI could not add AzWeave. Check that ~/.copilot/mcp-config.json is valid JSON, or use manual setup below.')
    throw Error(client==='claude'?'Claude Code could not add AzWeave. If already registered, remove the old user entry with claude mcp remove --scope user azweave and try again.':'The client could not add AzWeave. Try manual setup below.')
  }
  return {message:client==='copilot'?
    'Added to GitHub Copilot. Start a new Copilot session in VS Code or the terminal. If you added AzWeave to VS Code before, remove the old entry with “MCP: Open User Configuration”.':
    'AzWeave registered. Start a new assistant session to load it.'}
}

export async function testLocal(dir,write,all=false){
  const {Client}=await import('@modelcontextprotocol/sdk/client/index.js')
  const {StdioClientTransport}=await import('@modelcontextprotocol/sdk/client/stdio.js')
  const client=new Client({name:'azweave-setup',version:'1'})
  const transport=new StdioClientTransport(entry(dir,write,all))
  try{
    await client.connect(transport,{timeout:10000})
    const {tools}=await client.listTools()
    const has=name=>tools.some(t=>t.name===name)
    if(!has('d2_reference')||has('create_diagram')!==(write===true))throw Error('Unexpected MCP tools or access mode.')
    const check=async(format,text)=>(await client.callTool({name:'check_draft',arguments:{text,format,expectedEdges:[{src:'client',dst:'api'}]}})).structuredContent
    if((await check('d2','client -> api: HTTPS'))?.coverage!=='matched')throw Error('D2 validation failed.')
    if(!(await check('azweave','# azweave: 0.7\nclient -> api: HTTPS\napi: API {service: azure.app-service}'))?.forCustomer.length)throw Error('AzWeave validation failed.')
    return {message:`Local MCP ready · ${tools.length} tools · AzWeave and D2 compile passed. Test the assistant with the prompt below.`}
  }finally{await client.close()}
}
