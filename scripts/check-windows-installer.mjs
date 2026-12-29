// Installs the setup program the way a user does, starts Studio, then
// uninstalls. Needs Windows, Inno Setup 6 and network access. Pass the path of
// a built installer to check that one instead of building.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import {spawn,spawnSync} from 'node:child_process'
import {once} from 'node:events'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {stageWindows,compileWindows} from './build-windows.mjs'
import {blankIcon} from '../src/core/blank-icon.mjs'

// A silent install would replace the copy this person uses.
const key='HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{6F0E4C1B-9B7A-4D55-8E0C-2A7D3F1C5A90}_is1'
if(spawnSync('reg',['query',key],{stdio:'ignore'}).status===0)throw Error('AzWeave is installed for this user. Uninstall it, or run this check on another account.')

const root=fs.mkdtempSync(join(tmpdir(),'azweave-setup-')),app=join(root,'app'),home=join(root,'home'),library=join(home,'Documents','AzWeave')
const shortcut=join(process.env.APPDATA,'Microsoft','Windows','Start Menu','Programs','AzWeave.lnk')
const setup=process.argv[2]||compileWindows(await stageWindows(join(root,'out')),join(root,'out'))
const port=await new Promise(resolve=>{
  const probe=net.createServer().listen(0,'127.0.0.1',()=>{
    const {port}=probe.address()
    probe.close(()=>resolve(port))
  })
})
// A stall must fail with the stage it is in. A job that only times out leaves no log.
let stage='start'
const at=name=>console.log(`[${new Date().toISOString().slice(11,19)}] ${stage=name}`)
setTimeout(()=>{
  console.error(`The check did not finish in 10 minutes. It stopped at: ${stage}`)
  process.exit(1)
},600_000).unref()
// Nothing the check starts shares this program's console or output. In CI
// that console is the runner's own, so a signal sent to close Studio must not
// arrive there, and a program that outlives the check must not hold its output.
const apart={windowsHide:true}
// A setup program or uninstaller that waits for something never returns by
// itself, and it works in a copy of itself, so stop the whole tree.
async function run(file,args,minutes){
  const child=spawn(file,args,{...apart,stdio:'ignore'})
  let late=false
  const timer=setTimeout(()=>{
    late=true
    spawnSync('taskkill',['/PID',String(child.pid),'/T','/F'],{...apart,stdio:'ignore',timeout:60_000})
    child.kill()
  },minutes*60_000)
  const [code]=await once(child,'exit').finally(()=>clearTimeout(timer))
  if(late)throw Error(`${file} did not finish in ${minutes} minutes, at: ${stage}`)
  if(code)throw Error(`${file} ended with code ${code}, at: ${stage}`)
}
const get=(address,options)=>fetch(address,{...options,signal:AbortSignal.timeout(120_000)}).catch(error=>{
  throw error.name==='TimeoutError'?Error(`${address} did not answer in 2 minutes, at: ${stage}`):error
})
const env={...process.env,USERPROFILE:home,HOME:home,AZWEAVE_PORT:String(port)}
for(const name of ['AZWEAVE_DIR','AZWEAVE_ICON_ARCHIVES'])delete env[name]
const url=`http://127.0.0.1:${port}`
async function start(){
  const began=Date.now(),child=spawn(join(app,'node.exe'),[join(app,'start.mjs')],{...apart,cwd:root,env,stdio:['ignore','pipe','pipe']})
  let said=''
  for(const stream of [child.stdout,child.stderr])stream.setEncoding('utf8').on('data',text=>said+=text)
  try{
    while(!said.includes('AzWeave is running')){
      assert.equal(child.exitCode,null,'Studio stopped:\n'+said)
      assert.ok(Date.now()-began<300_000,'Studio did not start:\n'+said)
      await new Promise(resolve=>setTimeout(resolve,200))
    }
  }catch(error){
    // A Studio left running keeps its folder in use.
    await stop(child).catch(()=>{})
    throw error
  }
  return {child,said,ms:Date.now()-began}
}
async function stop(child){
  child.kill()
  // A program Studio started can still hold these pipes, which would keep
  // this check running after its last line.
  child.stdout.destroy()
  child.stderr.destroy()
  if(child.exitCode!==null||child.signalCode!==null)return
  let timer
  const late=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(`Studio did not stop in 1 minute, at: ${stage}`)),60_000)})
  await Promise.race([once(child,'exit'),late]).finally(()=>clearTimeout(timer))
}
const post=async(action,body)=>{
  at('ask '+action)
  const res=await get(`${url}/api/${action}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  assert.equal(res.status,200,await res.clone().text())
  return res.json()
}
let installed=false
// A silent setup program asks Windows Restart Manager which programs use the
// files it replaces, and closes them. It can still find a Studio that was
// stopped a moment ago. In CI that signal ended this check and its shell, and
// at times the runner, which then stopped reporting until the job timed out.
// The check stops Studio itself, so the setup program closes nothing.
async function install(){
  at('install')
  await run(setup,['/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/NOCLOSEAPPLICATIONS','/CURRENTUSER',`/DIR=${app}`],5)
  installed=true
}
try{
  fs.mkdirSync(home)
  await install()
  for(const name of ['node.exe','start.mjs','server.mjs','mcp.mjs','azweave.ico','unins000.exe','licenses/Node.js.txt','THIRD_PARTY_NOTICES.md'])assert.ok(fs.existsSync(join(app,name)),name)
  assert.ok(fs.existsSync(shortcut),'No Start menu shortcut.')
  for(const name of ['azure.json','microsoft.json'])assert.ok(fs.readFileSync(join(app,'generated',name),'utf8').includes(blankIcon),`The installer holds artwork in ${name}.`)
  assert.equal(fs.existsSync(join(app,'public','app.js')),false)

  at('first start')
  let {child,said,ms}=await start()
  const first=ms
  try{
    assert.ok(said.includes(`Files: ${library}`),said)
    assert.ok(!fs.readFileSync(join(app,'generated','azure.json'),'utf8').includes(blankIcon),'The icons did not arrive:\n'+said)
    at('read pages')
    for(const name of ['','app.js','offline.html','inter.woff2'])assert.equal((await get(`${url}/${name}`)).status,200,name)
    const text='# azweave: 0.4\napi: "Orders API" {service: azure.app-service}\n'
    await post('create',{name:'Orders.azweave',text})
    assert.equal(fs.readFileSync(join(library,'Orders.azweave'),'utf8'),text)
    const {svg}=await post('d2',{text,sourceFormat:'azweave'})
    assert.match(svg,/<image href="azure:app-services"/)
    // The drawing names its icons and Studio's bundle supplies the artwork.
    const [{src}]=JSON.parse(fs.readFileSync(join(app,'generated','azure.json'),'utf8'))
    assert.ok((await (await get(url+'/app.js')).text()).includes(src.slice(-200)),'Studio was built without the icons.')
    // Connect assistant must point at the installed Node.js and server.
    const setupInfo=JSON.stringify(await post('setup',{}))
    assert.ok(setupInfo.includes(JSON.stringify(join(app,'node.exe')).slice(1,-1)),setupInfo.slice(0,400))
  }finally{
    at('stop')
    await stop(child)
  }
  at('second start')
  ;({child,said,ms}=await start())
  at('stop')
  await stop(child)
  assert.ok(!said.includes('Preparing Studio'),'The second start prepared Studio again.')
  console.log(`First start ${first} ms with the icon download, second ${ms} ms`)

  // An upgrade replaces what the old version prepared and keeps the designs.
  fs.writeFileSync(join(app,'src','dropped.mjs'),'')
  await install()
  assert.equal(fs.existsSync(join(app,'src','dropped.mjs')),false,'The upgrade kept a file of the old version.')
  assert.equal(fs.existsSync(join(app,'public','app.js')),false)
  at('start after the upgrade')
  ;({child,said}=await start())
  at('stop')
  await stop(child)
  assert.ok(said.includes('Preparing Studio'),said)
  assert.ok(fs.existsSync(join(library,'Orders.azweave')),'Upgrading removed a design.')

  at('uninstall')
  await run(join(app,'unins000.exe'),['/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART'],3)
  // The uninstaller finishes from a copy of itself.
  for(let n=0;n<100&&fs.existsSync(app);n++)await new Promise(resolve=>setTimeout(resolve,300))
  installed=false
  assert.equal(fs.existsSync(app),false,'The installation folder remains.')
  assert.equal(fs.existsSync(shortcut),false,'The Start menu shortcut remains.')
  assert.ok(fs.existsSync(join(library,'Orders.azweave')),'Uninstalling removed a design.')
  console.log(`Checked ${setup}`)
}finally{
  at('clean up')
  if(installed&&fs.existsSync(join(app,'unins000.exe')))await run(join(app,'unins000.exe'),['/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART'],3).catch(()=>{})
  fs.rmSync(root,{recursive:true,force:true,maxRetries:20,retryDelay:300})
  at('finished')
}
