import fs from 'node:fs'
import {isUtf8} from 'node:buffer'
import {join,resolve,isAbsolute} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {isD2Name} from '../core/d2-source.mjs'
import {isAzWeave,nativeName,sourceFormat} from '../core/formats.mjs'
import {validateItems} from '../core/documentation-validation.mjs'
import {fail,checkName,checkText,checkSize,encodeDocumentation,moveMap,remapDocumentation} from '../core/library-rules.mjs'
import {appendHistory,readHistory,historyFile,historyExists} from './history.mjs'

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
export {fail}
const version=text=>createHash('sha256').update(text).digest('hex')
function file(name){
  checkName(name)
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
function sidecarStat(path){
  const stat=fs.lstatSync(path,{throwIfNoEntry:false})
  if(stat&&(!stat.isFile()||stat.nlink!==1))fail('Documentation must be a regular file without links.')
  return stat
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
function moveTargets(path,moves,expected){
  if(!moveMap(moves).size)return
  const {items,documentationRevision}=readSidecar(path)
  if(expected!==undefined&&documentationRevision!==expected)
    fail('Documentation changed while checking node moves. Retry the save.',409)
  const moved=remapDocumentation(items,moves)
  if(moved)return encodeDocumentation(moved)
}
const temporary=()=>join(dir,randomUUID()+'.tmp')
// Windows refuses to replace a file, or to create the lock folder, while
// another program such as a reader or a virus scanner has it open. That passes
// in milliseconds, so wait briefly, then report the file as busy like a lock.
const pause=new Int32Array(new SharedArrayBuffer(4))
function patiently(operation){
  for(let wait=10;;wait*=2){
    try{return operation()}catch(e){
      if(process.platform!=='win32'||!['EPERM','EACCES','EBUSY'].includes(e.code))throw e
      if(wait>80)fail('The file is in use by another program. Retry the operation.',423)
      Atomics.wait(pause,0,0,wait)
    }
  }
}
function replaceFile(path,data){
  const tmp=temporary()
  try{
    fs.writeFileSync(tmp,data,{flag:'wx',mode:nativeName(path)?0o666:0o600})
    patiently(()=>fs.renameSync(tmp,path))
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
// Diagram writes that a stale revision refuses. Each refusal is logged, never its content.
const logged=['save','rename','delete','refused']
function library(action,{name,text,revision,to,documentationRevision,items,nodeMoves,workshopFrom,limit}={}){
  if(readOnly){
    if(!['list','legacy','read','readDocumentation','readHistory'].includes(action))fail('Read-only library.',403)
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
  const sidecar=path+'.docs.json',history=historyFile(path)
  // The save log is read without a lock and is never created by a read.
  if(action==='readHistory')return {revision:version(fs.readFileSync(path,'utf8')),...readHistory(history,limit)}
  // One line per saved revision, appended under the write lock after the
  // diagram itself. A failure is returned as a warning: the save stands.
  const record=(entry,file=history)=>{
    const historyWarning=appendHistory(file,{action,...entry})
    return historyWarning?{historyWarning}:{}
  }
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
    if(action==='create'||action==='save')checkText(text)
    if(action==='create'){
      if(workshopFrom){
        if(!isD2Name(workshopFrom.name)||!isAzWeave(name))fail('Workshop needs a D2 original and a new .azweave file.')
        // Recheck under the same library lock as the exclusive create.
        if(version(fs.readFileSync(file(workshopFrom.name)))!==workshopFrom.revision)
          fail('The D2 file changed. Reopen the latest diagram and preview again.',409)
        if(fs.existsSync(path))fail('Name already in use. Choose another name for the copy.',409)
      }
      if(sidecarStat(sidecar))fail('Documentation already exists for this name. Choose a different name.')
      // A log left by an earlier diagram of this name is not continued as this one's.
      if(!fs.existsSync(path)&&fs.lstatSync(history,{throwIfNoEntry:false}))fail('History already exists for this name. Choose a different name.')
      fs.writeFileSync(path,text,{flag:'wx'})
      // A copy starts its own history, and says what it was copied from.
      const made=version(text),copied=workshopFrom&&{copiedFrom:{name:workshopFrom.name,revision:workshopFrom.revision}}
      return {text,revision:made,...record({event:'created',previous:null,revision:made,...copied,
        summary:copied?`Workshop copy of "${workshopFrom.name}"`:undefined,fallback:'Created the diagram'})}
    }
    const current=version(fs.readFileSync(path,'utf8'))
    if(current!==revision){
      if(logged.includes(action))record({event:'refused',held:revision,current,fallback:'Refused: the caller held an earlier revision'})
      if(action==='refused')return {}
      throw Object.assign(Error('File changed on disk. Read the latest version before updating.'),{status:409,recorded:logged.includes(action)})
    }
    if(action==='refused')return {}
    if(action==='saveDocumentation'){
      if(readSidecar(sidecar).documentationRevision!==documentationRevision)
        fail('Documentation changed on disk. Read it again before updating.',409)
      const data=encodeDocumentation(items)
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
      const saved=version(text)
      // Saving the same text again is not a new revision.
      return {revision:saved,...(saved!==revision&&record({event:'saved',previous:revision,revision:saved,fallback:'Saved the diagram'}))}
    }
    if(action==='rename'){
      const dest=file(to)
      if(!nativeName(to)||sourceFormat(name)!==sourceFormat(to))fail('Keep the original diagram format.')
      const same=path===dest||process.platform==='win32'&&path.toLowerCase()===dest.toLowerCase()
      if(!same&&fs.existsSync(dest))fail('Name already in use.')
      const next=dest+'.docs.json'
      if(!same&&sidecarStat(next))fail('Documentation already exists for this name. Choose a different name.')
      const moved=historyFile(dest)
      if(!same&&historyExists(moved))fail('History already exists for this name. Choose a different name.')
      moveTogether(sidecar,next,()=>fs.renameSync(path,dest))
      // The log follows the diagram. Left behind, it is reported and the rename stands.
      try{fs.renameSync(path+'.layout.json',dest+'.layout.json')}catch{} // The picture kept for it, if any.
      try{if(historyExists(history))fs.renameSync(history,moved)}
      catch(e){return {historyWarning:`The diagram was renamed, but its history could not be moved (${e.code??e.message}).`}}
      return record({event:'renamed',previous:revision,revision,summary:`Renamed "${name}" to "${to}"`},moved)
    }else if(action==='delete'){
      const backup=temporary()
      moveTogether(sidecar,backup,()=>fs.unlinkSync(path))
      fs.rmSync(path+'.layout.json',{force:true})
      fs.rmSync(backup,{force:true})
      try{fs.rmSync(history,{force:true})}
      catch(e){return {historyWarning:`The diagram was deleted, but its history could not be removed (${e.code??e.message}).`}}
    }
    else fail('Unknown action.')
    return {}
  }finally{fs.rmSync(lock,{recursive:true,force:true})}
}

// Serialize the revision check and replacement across editor and MCP processes.
const lock=join(dir,'.azweave-write.lock'),owner=join(lock,'owner')
const busy=()=>fail('Another writer is active. Retry the operation.',423)
function acquire(){
  try{patiently(()=>fs.mkdirSync(lock))}catch(e){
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
