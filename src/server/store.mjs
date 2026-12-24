import fs from 'node:fs'
import {isUtf8} from 'node:buffer'
import {join,resolve,isAbsolute} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {isD2Name} from '../core/d2-source.mjs'
import {isAzWeave,nativeName,sourceFormat,stem} from '../core/formats.mjs'
import {validateItems} from './documentation-validation.mjs'

const configuredDir=process.env.AZWEAVE_DIR
const root=resolve(import.meta.dirname,'../..')
const plugin=process.argv.includes('--plugin')
if(plugin&&!isAbsolute(process.env.AZWEAVE_DIR??''))throw Error('Configure an absolute AzWeave plugin library directory.')
export const dir=resolve(configuredDir||join(root,'Diagrams'))
export const readOnly=process.argv.includes('--read-only')||(plugin&&!process.argv.includes('--plugin-access=write'))
if(!readOnly&&!fs.existsSync(dir)){
  if(configuredDir)fs.mkdirSync(dir,{recursive:true})
  else fs.cpSync(join(root,'examples'),dir,{recursive:true})
}
export const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status})}
const version=text=>createHash('sha256').update(text).digest('hex')
function file(name){
  if(typeof name!=='string'||!name.trim()||name!==name.trim()||
    /[<>:"/\\|?*\x00-\x1f]|[.]$|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name))
    fail('Choose a valid file name without a path.')
  if(!nativeName(name)&&!/\.(mmd|mermaid)$/i.test(name))fail('Include a .d2 or .azweave filename.')
  if(!stem(name).trim())fail('Enter a diagram name before the extension.')
  const path=join(dir,name)
  const stat=fs.lstatSync(path,{throwIfNoEntry:false})
  if(stat&&!stat.isFile())fail('Invalid file.')
  return path
}
export function api(action,args){
  try{return library(action,args)}
  catch(e){
    // Tell a missing diagram apart from a missing installation file.
    if(e.code==='ENOENT')e.diagram=true
    throw e
  }
}
// The full native filename is part of the private companion's name. An
// Orders.d2 and an Orders.azweave can coexist without sharing documentation.
const documentationLimit=2*1024*1024
function sidecarStat(path){
  const stat=fs.lstatSync(path,{throwIfNoEntry:false})
  if(stat&&(!stat.isFile()||stat.nlink!==1))fail('Documentation must be a regular file without links.')
  return stat
}
function checkSize(size){
  if(size>documentationLimit)fail('Documentation exceeds 2 MiB.',413)
}
function readSidecar(path){
  const stat=sidecarStat(path)
  if(!stat)return {documentationRevision:'none',items:[]}
  checkSize(stat.size)
  const fd=fs.openSync(path,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0))
  let data
  try{
    const current=fs.fstatSync(fd)
    if(current.dev!==stat.dev||current.ino!==stat.ino||current.nlink!==1)fail('Documentation changed during read.',409)
    data=fs.readFileSync(fd)
  }finally{fs.closeSync(fd)}
  checkSize(data.length)
  let doc
  try{
    doc=isUtf8(data)&&JSON.parse(data.toString('utf8'))
    if(doc?.version!==1||Object.keys(doc).length!==2)throw Error()
    validateItems(doc.items)
  }catch{fail('Invalid version 1 documentation file. Check the companion before editing.')}
  return {documentationRevision:version(data),items:doc.items}
}
function encodeSidecar(items){
  try{validateItems(items)}catch(e){fail(e.message)}
  const data=JSON.stringify({version:1,items})+'\n'
  checkSize(Buffer.byteLength(data))
  return data
}
function moveTargets(path,moves,expected){
  if(!Array.isArray(moves))fail('Expected a list of node moves.')
  const targets=new Map(),used=new Set()
  for(const move of moves){
    if(![move?.from,move?.to].every(id=>typeof id==='string'&&id.trim())||targets.has(move.from)||used.has(move.to))
      fail('Each node move must have a unique source and destination.')
    targets.set(move.from,move.to)
    used.add(move.to)
  }
  if(!targets.size)return
  const {items,documentationRevision}=readSidecar(path)
  if(expected!==undefined&&documentationRevision!==expected)
    fail('Documentation changed while checking node moves. Retry the save.',409)
  let changed=false,expanded=0
  for(const {target} of items){
    for(const key of ['node','src','dst']){
      const to=targets.get(target[key])
      if(to&&to!==target[key]){
        // Bound repeated expansions before serializing the remapped file.
        expanded+=to.length
        checkSize(expanded)
        target[key]=to
        changed=true
      }
    }
  }
  if(changed)return encodeSidecar(items)
}
const temporary=()=>join(dir,randomUUID()+'.tmp')
function replaceFile(path,data){
  const tmp=temporary()
  try{
    fs.writeFileSync(tmp,data,{flag:'wx',mode:nativeName(path)?0o666:0o600})
    fs.renameSync(tmp,path)
  }finally{fs.rmSync(tmp,{force:true})}
}
// Move the companion first under the same writer lock. If the diagram
// operation fails, put back the original bytes, including manual formatting.
function moveTogether(path,dest,update){
  if(!sidecarStat(path))return update()
  fs.renameSync(path,dest)
  try{update()}catch(e){
    try{fs.renameSync(dest,path)}
    catch{fail(`Could not restore documentation. Recover the original from ${dest} before continuing.`,500)}
    throw e
  }
}
function library(action,{name,text,revision,to,documentationRevision,items,nodeMoves,workshopFrom}={}){
  if(readOnly){
    if(!['list','legacy','read','readDocumentation'].includes(action))fail('Read-only library.',403)
    if((action==='list'||action==='legacy')&&!fs.existsSync(dir))return []
  }
  if(action==='list'||action==='legacy')return fs.readdirSync(dir,{withFileTypes:true})
    .filter(f=>f.isFile()&&(action==='list'?nativeName(f.name):/\.(mmd|mermaid)$/i.test(f.name)))
    .map(f=>f.name).sort((a,b)=>a.localeCompare(b))
  const path=file(name)
  if(action==='read'){
    const current=fs.readFileSync(path,'utf8')
    return {text:current,revision:version(current)}
  }
  if(!nativeName(name))fail('Mermaid originals are read-only. Convert to a new .d2 file.')
  const sidecar=path+'.docs.json'
  if(action==='readDocumentation'){
    // Readers, including read-only MCP sessions, never create a lock.
    if(fs.existsSync(lock)&&!abandoned())busy()
    const revision=version(fs.readFileSync(path,'utf8'))
    const result=readSidecar(sidecar)
    if(fs.existsSync(lock)&&!abandoned())busy()
    if(revision!==version(fs.readFileSync(path,'utf8')))fail('Diagram changed during read.',409)
    return {revision,...result}
  }
  acquire()
  try{
    if(action==='create'||action==='save'){
      if(typeof text!=='string'||text.length>8000000)fail('Invalid or oversized diagram.')
    }
    if(action==='create'){
      if(workshopFrom){
        if(!isD2Name(workshopFrom.name)||!isAzWeave(name))fail('Workshop needs a D2 original and a new .azweave file.')
        // Recheck under the same library lock as the exclusive create.
        if(version(fs.readFileSync(file(workshopFrom.name)))!==workshopFrom.revision)
          fail('The D2 file changed. Reopen the latest diagram and preview again.',409)
        if(fs.existsSync(path))fail('Name already in use. Choose another name for the copy.',409)
      }
      if(sidecarStat(sidecar))fail('Documentation already exists for this name. Choose a different name.')
      fs.writeFileSync(path,text,{flag:'wx'})
      return {text,revision:version(text)}
    }
    if(version(fs.readFileSync(path,'utf8'))!==revision)
      fail('File changed on disk. Read the latest version before updating.',409)
    if(action==='saveDocumentation'){
      if(readSidecar(sidecar).documentationRevision!==documentationRevision)
        fail('Documentation changed on disk. Read it again before updating.',409)
      const data=encodeSidecar(items)
      replaceFile(sidecar,data)
      return {revision,documentationRevision:version(data),items}
    }
    if(action==='save'){
      const data=nodeMoves===undefined?undefined:moveTargets(sidecar,nodeMoves,documentationRevision)
      if(data!==undefined){
        const backup=temporary()
        moveTogether(sidecar,backup,()=>{
          replaceFile(sidecar,data)
          replaceFile(path,text)
        })
        fs.unlinkSync(backup)
      }else replaceFile(path,text)
      return {revision:version(text)}
    }
    if(action==='rename'){
      const dest=file(to)
      if(!nativeName(to)||sourceFormat(name)!==sourceFormat(to))fail('Keep the original diagram format.')
      const same=path===dest||process.platform==='win32'&&path.toLowerCase()===dest.toLowerCase()
      if(!same&&fs.existsSync(dest))fail('Name already in use.')
      const next=dest+'.docs.json'
      if(!same&&sidecarStat(next))fail('Documentation already exists for this name. Choose a different name.')
      moveTogether(sidecar,next,()=>fs.renameSync(path,dest))
    }else if(action==='delete'){
      const backup=temporary()
      moveTogether(sidecar,backup,()=>fs.unlinkSync(path))
      fs.rmSync(backup,{force:true})
    }
    else fail('Unknown action.')
    return {}
  }finally{fs.rmSync(lock,{recursive:true,force:true})}
}

// Serialize the revision check and replacement across editor and MCP processes.
const lock=join(dir,'.azweave-write.lock'),owner=join(lock,'owner')
const busy=()=>fail('Another writer is active. Retry the operation.',423)
function acquire(){
  try{fs.mkdirSync(lock)}catch(e){
    if(e.code!=='EEXIST')throw e
    if(!abandoned())busy()
    // Move a crashed writer's lock aside. Only one process can rename it.
    const stale=`${lock}.${randomUUID()}.stale`
    try{fs.renameSync(lock,stale)}catch{busy()}
    fs.rmSync(stale,{recursive:true,force:true})
    try{fs.mkdirSync(lock)}catch{busy()}
  }
  fs.writeFileSync(owner,String(process.pid))
}
// A lock whose process has exited, or an unowned one older than any write, is abandoned.
function abandoned(){
  let pid
  try{pid=Number(fs.readFileSync(owner,'utf8'))}catch{}
  if(!Number.isSafeInteger(pid)||pid<=0){
    const stat=fs.statSync(lock,{throwIfNoEntry:false})
    return !!stat&&Date.now()-stat.mtimeMs>30000
  }
  // Writes are synchronous, so this process cannot still be holding it.
  if(pid===process.pid)return true
  try{process.kill(pid,0);return false}catch(e){return e.code==='ESRCH'}
}
