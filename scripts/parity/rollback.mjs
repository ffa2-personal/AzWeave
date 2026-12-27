import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync,symlinkSync,unlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {startServer} from './fixture.mjs'
import {openDiagram,privateNote,seed,topology,withMcp} from './documents.mjs'

// Pin actual historical trees. Checking a second copy of today's renderer
// would miss a new file that the previous implementation could no longer open.
export const lastClassic='9a4728ecbac081a273500e7053984ada56b3ecaa'
const releases=[
  [lastClassic,true], // last release with the Classic interface
  ['3a9cc57caa0f65781b09b08fdb6e80689873dab3',false], // remote baseline, 0.1 and 0.2
  ['02bad1fcf4bc3ba45ff42444ebd3d749bbdb4012',true],  // preserved Classic
  ['2100343ea02d2265862a141b96e077d047d254af',true]   // shared engine before dual UI
]

// A snapshot can borrow today's node_modules while every package it was locked
// to is unchanged. A package added since at the top level is never loaded by
// it. A nested one could replace a version an existing package uses. AzWeave's
// own version changes with each release and is not a dependency.
export function sameDependencies(before,now){
  const {'':{version:_,...root},...packages}=before,{'':{version:__,...current},...installed}=now
  const added=Object.keys(installed).filter(path=>!packages[path]&&/^node_modules\/(?:@[^/]+\/)?[^/]+$/.test(path))
  for(const path of added)delete installed[path]
  const names=new Set(added.map(path=>path.slice('node_modules/'.length)))
  const kept=deps=>Object.fromEntries(Object.entries(deps??{}).filter(([name])=>!names.has(name)))
  assert.deepEqual({...packages,'':root},{...installed,'':{...current,dependencies:kept(current.dependencies),devDependencies:kept(current.devDependencies)}},
    'Historical dependency versions differ. Build that snapshot with its own locked dependencies.')
}

// After an upgrade a snapshot runs on the packages it was locked to, as a
// rollback would install them. Snapshots with the same lock share one install.
// `today` keeps today's packages, to compare two interfaces on one renderer.
const installs=new Map()
function packagesFor(cwd,today){
  if(today)return resolve('node_modules')
  const lock=readFileSync(join(cwd,'package-lock.json'))
  try{
    sameDependencies(JSON.parse(lock).packages,JSON.parse(readFileSync('package-lock.json','utf8')).packages)
    return resolve('node_modules')
  }catch{}
  const key=createHash('sha256').update(lock).digest('hex')
  if(!installs.has(key)){
    const home=mkdtempSync(join(tmpdir(),'azweave-parity-packages-'))
    process.on('exit',()=>rmSync(home,{recursive:true,force:true}))
    for(const file of ['package.json','package-lock.json'])copyFileSync(join(cwd,file),join(home,file))
    execFileSync('npm',['ci','--ignore-scripts','--no-audit','--no-fund'],{cwd:home,stdio:'inherit',shell:true})
    installs.set(key,join(home,'node_modules'))
  }
  return installs.get(key)
}

export async function historical(base,dir,revision,run,{today=false}={}){
  const cwd=mkdtempSync(join(base,revision.slice(0,7)+'-')),archive=cwd+'.tar'
  execFileSync('git',['archive','--format=tar','--output='+archive,revision,
    'src','public','docs','examples','knowledge','schemas','scripts','bin','server.mjs','mcp.mjs','package.json','package-lock.json'])
  execFileSync('tar',['-xf',archive,'-C',cwd])
  mkdirSync(join(cwd,'generated'))
  for(const file of ['azure.json','microsoft.json'])
    copyFileSync(join('generated',file),join(cwd,'generated',file))
  const deps=join(cwd,'node_modules')
  symlinkSync(packagesFor(cwd,today),deps,process.platform==='win32'?'junction':'dir')
  try{
    execFileSync(process.execPath,['scripts/build.mjs'],{cwd,env:{...process.env,AZWEAVE_DIR:dir},stdio:'inherit'})
    const server=await startServer(cwd,dir)
    try{await run(server.origin)}finally{await server.stop()}
  }finally{unlinkSync(deps)}
}

async function edit(browser,origin,doc,dir,marker,shell=''){
  const page=await openDiagram(browser,origin,doc.name,shell)
  const file=join(dir,doc.name)
  try{
    const actual=await page.locator('#drawing > svg').evaluate(svg=>({
      nodes:[...svg.d2.nodes.keys()].sort(),
      edges:svg.d2.edges.map(e=>[e.id,e.src,e.dst]).sort()
    }))
    assert.deepEqual(actual,doc.topology)
    assert.equal(readFileSync(file,'utf8'),doc.text,'Opening must not rewrite source')
    await page.click('button[data-mode=code]')
    await page.locator('.cm-content').focus()
    await page.keyboard.press('Control+End')
    const addition='\n# '+marker+'\n'
    await page.keyboard.insertText(addition)
    await page.waitForFunction(()=>document.querySelector('#status span').textContent==='Saved locally')
    await page.locator('#presentNow:enabled').waitFor({state:'attached'})
    doc.text+=addition
    assert.equal(readFileSync(file,'utf8'),doc.text,'Only the intentional edit may change')
  }finally{await page.close()}
}

export default async function rollback({browser,base,dir,env,origin}){
  await withMcp(env,async call=>{
    const docs=[await seed(call,dir,'d2'),await seed(call,dir,'azweave')]
    for(const doc of docs)await edit(browser,origin,doc,dir,'Studio')
    const name='Intent.azweave',text=readFileSync('examples/Order intent.azweave','utf8')
    const validated=await call('compile_azweave',{text})
    await call('create_diagram',{name,text})
    const intent={name,text,topology:topology(validated)}
    await edit(browser,origin,intent,dir,'Studio')
    for(const [revision,modern] of releases){
      const supported=modern?[...docs,intent]:docs
      await historical(base,dir,revision,async older=>{
        for(const doc of supported)await edit(browser,older,doc,dir,'Rollback '+revision.slice(0,7))
      })
      for(const doc of supported){
        const page=await openDiagram(browser,origin,doc.name)
        const visual=await call('inspect_visual',{name:doc.name})
        assert.deepEqual(topology(visual),doc.topology)
        assert.equal(readFileSync(join(dir,doc.name),'utf8'),doc.text)
        if(doc!==intent){
          await page.locator('#drawing .explanatory').waitFor({state:'attached'})
          const attachment=await call('get_documentation',{name:doc.name,id:'internal'})
          assert.equal(attachment.items[0].content,privateNote)
        }
        await page.close()
      }
      console.log('PASS rollback and recovery',revision.slice(0,7),supported.map(d=>d.name))
    }
  })
}
