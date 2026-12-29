// Installs the setup program the way a user does, starts Studio, then
// uninstalls. Needs Windows, Inno Setup 6 and network access. Pass the path of
// a built installer to check that one instead of building.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import {execFileSync,spawn,spawnSync} from 'node:child_process'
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
const mode=process.env.DIAG_MODE||'watch'
console.log('Diagnostics mode: '+mode)
// TEMPORARY: a stalled job keeps no log, so each stage is also an annotation.
let count=0
const mark=text=>{if(process.env.GITHUB_ACTIONS)console.log(`::${count++%2?'warning':'notice'} title=stage ${String(count).padStart(2,'0')}::${text}`)}
const at=name=>{
  console.log(`[${new Date().toISOString().slice(11,19)}] ${stage=name}`)
  mark(name)
}
process.on('exit',code=>mark(`exit ${code} at ${stage}`))
setTimeout(()=>{
  console.error(`The check did not finish in 10 minutes. It stopped at: ${stage}`)
  process.exit(1)
},600_000).unref()
// A setup program or uninstaller that waits for something never returns by itself.
function run(file,args,minutes){
  try{execFileSync(file,args,{stdio:'inherit',timeout:minutes*60_000})}
  catch(error){throw error.code==='ETIMEDOUT'?Error(`${file} did not finish in ${minutes} minutes, at: ${stage}`):error}
}
const get=(address,options)=>fetch(address,{...options,signal:AbortSignal.timeout(120_000)}).catch(error=>{
  throw error.name==='TimeoutError'?Error(`${address} did not answer in 2 minutes, at: ${stage}`):error
})
const env={...process.env,USERPROFILE:home,HOME:home,AZWEAVE_PORT:String(port)}
for(const name of ['AZWEAVE_DIR','AZWEAVE_ICON_ARCHIVES'])delete env[name]
const url=`http://127.0.0.1:${port}`
async function start(){
  const began=Date.now(),child=spawn(join(app,'node.exe'),[join(app,'start.mjs')],mode==='apart'||mode==='dying-apart'?{cwd:root,env,windowsHide:true,stdio:['ignore','pipe','pipe']}:{cwd:root,env,stdio:['ignore','pipe','inherit']})
  let said=''
  child.stdout.setEncoding('utf8').on('data',text=>said+=text)
  child.stderr?.setEncoding('utf8').on('data',text=>said+=text)
  try{
    while(!said.includes('AzWeave is running')){
      assert.equal(child.exitCode,null,'Studio stopped:\n'+said)
      assert.ok(Date.now()-began<300_000,'Studio did not start:\n'+said)
      await new Promise(resolve=>setTimeout(resolve,200))
    }
  }catch(error){
    // A Studio left running keeps its folder in use.
    child.kill()
    throw error
  }
  return {child,said,ms:Date.now()-began}
}
async function stop(child){
  child.kill()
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
// TEMPORARY: what the setup program's Restart Manager found and closed.
let installs=0
function install(){
  at('install')
  const log=join(root,`setup-${++installs}.log`)
  try{run(setup,['/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/CURRENTUSER',`/DIR=${app}`,`/LOG=${log}`,...mode==='noclose'||mode==='quiet'?['/NOCLOSEAPPLICATIONS']:[]],5)}
  finally{
    const lines=fs.existsSync(log)?fs.readFileSync(log,'utf8').split(/\r?\n/):[]
    const found=lines.filter(line=>/restart|application|shut|reboot|in use|clos/i.test(line)&&!/Dest filename|Installing the file|-- File entry --/.test(line))
    console.log(`Setup log ${installs}: ${lines.length} lines\n`+found.map(line=>'  '+line).join('\n'))
    for(const line of found.filter(line=>/found an application|Shutting down|could not be shut|restart applications/i.test(line)).slice(0,3))mark('RM: '+line.slice(0,200))
  }
  installed=true
}
try{
  fs.mkdirSync(home)
  install()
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
  // TEMPORARY: writes straight to this step's log, also while a setup program runs.
  const dying=mode.startsWith('dying')
  const watch=dying?{kill(){}}:spawn('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',join(import.meta.dirname,'windows','rm-watch.ps1'),'-App',app,'-Seconds','75','-Log',join(root,'setup-2.log')],{stdio:['ignore','inherit','inherit']})
  if(!dying)await new Promise(resolve=>setTimeout(resolve,4000))
  at('second start')
  ;({child,said,ms}=await start())
  await new Promise(resolve=>setTimeout(resolve,500))
  if(mode==='watch'||mode==='quiet'||dying){
    at('stop')
    await stop(child)
  }
  assert.ok(!said.includes('Preparing Studio'),'The second start prepared Studio again.')
  console.log(`First start ${first} ms with the icon download, second ${ms} ms`)

  // TEMPORARY: upgrades with Studio stopped at a chosen moment before the
  // setup program asks Restart Manager who uses its files.
  if(dying){
    const stampOf=(text,phrase)=>{
      const line=text.split(/\r?\n/).find(line=>line.includes(phrase))
      if(!line)return null
      const [h,m,sec]=line.slice(11,23).split(':')
      return (+h*3600+ +m*60+ +sec)*1000
    }
    const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
    let gap=null
    // First a plain upgrade to measure the gap, then stops timed around it.
    for(const shift of [null,-70,-45,-30,-18,-8,4]){
      let studio
      if(shift!==null){
        ;({child:studio}=await start())
        await sleep(500)
      }
      const log=join(root,`setup-${++installs}.log`)
      const args=['/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/CURRENTUSER',`/DIR=${app}`,`/LOG=${log}`,...mode==='dying-noclose'?['/NOCLOSEAPPLICATIONS']:[]]
      const began=Date.now()
      const program=spawn(setup,args,{stdio:'inherit'})
      const ended=once(program,'exit')
      let killed='not stopped'
      if(shift!==null){
        let seen=0
        while(!seen&&Date.now()-began<60_000){
          try{if(fs.readFileSync(log,'utf8').includes('Created temporary directory'))seen=performance.now()}catch{}
          if(!seen)await new Promise(setImmediate)
        }
        while(performance.now()-seen<gap+shift)await new Promise(setImmediate)
        console.log(`attempt ${installs}: stopping Studio ${studio.pid} now, ${gap+shift} ms after the temporary directory line`)
        studio.kill()
        killed=new Date().toISOString().slice(11,23)
      }
      const [code]=await ended
      const text=fs.readFileSync(log,'utf8')
      const made=stampOf(text,'Created temporary directory'),asked=stampOf(text,"Calling RestartManager's RmGetList")
      if(shift===null)gap=asked-made
      const found=text.split(/\r?\n/).filter(line=>/RestartManager|Shutting down|restart applications|could not/i.test(line)).map(line=>line.slice(11))
      console.log(`attempt ${installs}: shift ${shift}, gap ${asked-made} ms, Studio stopped at ${killed}, setup exit ${code}\n  `+found.join('\n  '))
      if(studio)await stop(studio)
    }
    console.log('Survived every timed upgrade')
    mark('survived every timed upgrade')
  }
  // An upgrade replaces what the old version prepared and keeps the designs.
  fs.writeFileSync(join(app,'src','dropped.mjs'),'')
  const stays=mode!=='watch'&&mode!=='quiet'&&!dying
  if(stays)console.log(`Studio ${child.pid} stays running during the upgrade`)
  install()
  if(stays){
    console.log(`After the upgrade Studio ${child.pid}: exit code ${child.exitCode}, signal ${child.signalCode}`)
    mark(`survived the upgrade with Studio running; Studio exit ${child.exitCode}`)
    at('stop')
    await stop(child)
  }
  assert.equal(fs.existsSync(join(app,'src','dropped.mjs')),false,'The upgrade kept a file of the old version.')
  assert.equal(fs.existsSync(join(app,'public','app.js')),false)
  watch.kill()
  at('start after the upgrade')
  ;({child,said}=await start())
  at('stop')
  await stop(child)
  assert.ok(said.includes('Preparing Studio'),said)
  assert.ok(fs.existsSync(join(library,'Orders.azweave')),'Upgrading removed a design.')

  at('uninstall')
  run(join(app,'unins000.exe'),['/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART'],3)
  // The uninstaller finishes from a copy of itself.
  for(let n=0;n<100&&fs.existsSync(app);n++)await new Promise(resolve=>setTimeout(resolve,300))
  installed=false
  assert.equal(fs.existsSync(app),false,'The installation folder remains.')
  assert.equal(fs.existsSync(shortcut),false,'The Start menu shortcut remains.')
  assert.ok(fs.existsSync(join(library,'Orders.azweave')),'Uninstalling removed a design.')
  console.log(`Checked ${setup}`)
}finally{
  at('clean up')
  if(installed&&fs.existsSync(join(app,'unins000.exe')))spawnSync(join(app,'unins000.exe'),['/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART'],{timeout:180_000})
  fs.rmSync(root,{recursive:true,force:true,maxRetries:20,retryDelay:300})
  at('finished')
}
