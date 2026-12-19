import fs from 'node:fs'
import {join,resolve,isAbsolute} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {nativeName,sourceFormat,stem} from '../core/formats.mjs'

const configuredDir=process.env.AZWEAVE_DIR||process.env.KNOTFIN_DIR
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
function library(action,{name,text,revision,to}={}){
  if(readOnly){
    if(!['list','legacy','read'].includes(action))fail('Read-only library.',403)
    if(action!=='read'&&!fs.existsSync(dir))return []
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
  acquire()
  try{
    if(action==='create'||action==='save'){
      if(typeof text!=='string'||text.length>8000000)fail('Invalid or oversized diagram.')
    }
    if(action==='create'){
      fs.writeFileSync(path,text,{flag:'wx'})
      return {text,revision:version(text)}
    }
    if(version(fs.readFileSync(path,'utf8'))!==revision)
      fail('File changed on disk. Read the latest version before updating.',409)
    if(action==='save'){
      const tmp=join(dir,randomUUID()+'.tmp')
      try{
        fs.writeFileSync(tmp,text,{flag:'wx'})
        fs.renameSync(tmp,path)
      }finally{fs.rmSync(tmp,{force:true})}
      return {revision:version(text)}
    }
    if(action==='rename'){
      const dest=file(to)
      if(!nativeName(to)||sourceFormat(name)!==sourceFormat(to))fail('Keep the original diagram format.')
      if(fs.existsSync(dest)&&(process.platform!=='win32'||path.toLowerCase()!==dest.toLowerCase()))fail('Name already in use.')
      fs.renameSync(path,dest)
    }else if(action==='delete')fs.unlinkSync(path)
    else fail('Unknown action.')
    return {}
  }finally{fs.rmSync(lock,{recursive:true,force:true})}
}

// Serialize the revision check and replacement across editor and MCP processes.
// The name predates AzWeave; keep it so mixed versions still exclude each other.
const lock=join(dir,'.knotfin-write.lock'),owner=join(lock,'owner')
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
