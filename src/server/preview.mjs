import fs from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {Worker} from 'node:worker_threads'
import {layoutOf} from '../core/d2-source.mjs'
import {runD2,rememberPreview} from '../core/d2-engine.mjs'
import {arrangementLog,withoutArrangement} from '../core/arrangement.mjs'

// A layout depends on the source and on the code that compiles it. Sizes and
// times of the local sources stand in for a build number, so a stored layout
// is never reused after an upgrade or while developing.
const root=new URL('../../',import.meta.url)
let build
function buildId(){
  if(build)return build
  const hash=createHash('sha256')
  for(const path of ['src/core/','src/intelligence/','knowledge/catalog.json','generated/azure.json','node_modules/@d2lang/d2/package.json']){
    const target=new URL(path,root)
    for(const name of path.endsWith('/')?fs.readdirSync(target).sort():['']){
      const stat=fs.statSync(new URL(name,target),{throwIfNoEntry:false})
      hash.update(`${path}${name}:${stat?.size}:${stat?.mtimeMs}\n`)
    }
  }
  return build=hash.digest('hex')
}
const keyOf=request=>createHash('sha256').update(buildId()).update(JSON.stringify(request)).digest('hex')

// Finished TALA layouts, newest last, each with the arrangement it was drawn
// from. The folder holds diagram content, so it belongs beside the diagrams
// it was made from.
const recent=new Map(),keepRecent=20,keepStored=60
// The arrangements of the drawings Studio showed last. A fully pinned edit of
// one of them is drawn on it instead of being arranged again.
const shown=arrangementLog()
function recall(key,folder){
  let result=recent.get(key)
  if(!result&&folder){
    try{result=JSON.parse(fs.readFileSync(join(folder,key+'.json'),'utf8'))}catch{}
  }
  if(!result)return
  recent.delete(key)
  recent.set(key,result)
  if(recent.size>keepRecent)recent.delete(recent.keys().next().value)
  return structuredClone(result)
}
function remember(key,result,folder){
  recent.set(key,result)
  if(recent.size>keepRecent)recent.delete(recent.keys().next().value)
  if(!folder)return
  // The cache is an optimisation: a read-only or full disk must not fail a preview.
  try{
    fs.mkdirSync(folder,{recursive:true})
    const temporary=join(folder,`${key}.${process.pid}.tmp`)
    fs.writeFileSync(temporary,JSON.stringify(result))
    fs.renameSync(temporary,join(folder,key+'.json'))
    const stored=fs.readdirSync(folder).filter(name=>/^[\da-f]{64}\.json$/.test(name))
      .map(name=>[name,fs.statSync(join(folder,name)).mtimeMs]).sort((a,b)=>b[1]-a[1])
    for(const [name] of stored.slice(keepStored))fs.rmSync(join(folder,name),{force:true})
  }catch{}
}

// D2 can't cancel a synchronous layout inside its WASM worker. Terminating
// the parent worker also stops its children without resetting the ELK engine.
// One layout runs at a time and the newest request wins: an older one is for
// source that has since changed.
let worker,job
function arrange(key,request,budget,folder){
  if(job?.key===key)return job.done
  job?.stop()
  const current=worker??=new Worker(new URL('./tala-worker.mjs',import.meta.url))
  const mine=job={key}
  mine.done=new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>finish(null),budget)
    function finish(message){
      clearTimeout(timer)
      current.off('message',finish)
      current.off('error',failed)
      current.off('exit',failed)
      if(job===mine)job=null
      if(!message){
        if(worker===current)worker=null
        current.terminate()
      }else current.unref()
      if(message?.error)reject(Error(message.error))
      else{
        if(message?.result){
          rememberPreview(request,message.result)
          remember(key,message.result,folder)
          shown.note(key,message.result.arrangement,request.name)
        }
        resolve(message?.result??null)
      }
    }
    function failed(){finish(null)}
    mine.stop=failed
    current.once('message',finish)
    current.once('error',failed)
    current.once('exit',failed)
    current.ref()
    current.postMessage(request)
  })
  // A compile error after the caller stopped waiting has no one to report to.
  mine.done.catch(()=>{})
  return mine.done
}

// TALA gets `timeout` to answer directly. After that the caller receives an
// ELK preview marked `pending` while TALA carries on for up to `budget`; the
// same request with `wait` then resolves once TALA has finished or given up.
// An edit is drawn on an arrangement shown earlier when one fits, so TALA runs
// when a diagram is first shown, or when `fresh` asks to arrange it again.
export async function preview(request,{timeout=2500,budget=180000,cache,draw=runD2,kept}={}){
  if(typeof request.text!=='string'||request.format||request.move||request.check||request.compare)return runD2(request)
  if(layoutOf(request.text)!=='tala'){
    const result=await runD2(request)
    rememberPreview(request,result)
    return result
  }
  const {wait,fresh,...source}=request
  const key=keyOf(source)
  const reuse=stored=>{
    shown.note(key,stored.arrangement,source.name)
    return withoutArrangement(stored)
  }
  // `fresh` asks for TALA's own layout, never a drawing kept from an earlier one.
  const usable=stored=>stored&&!(fresh&&stored.arrangement?.reused)
  const stored=recall(key,cache)
  if(usable(stored))return reuse(stored)
  // The picture kept beside the file comes after what Studio itself has shown.
  // Arranging again on purpose replaces it.
  if(fresh&&source.name)kept?.drop(source.name)
  const beside=!fresh&&source.name?kept?.read(source.name)?.arrangement:null
  const candidates=fresh?[]:[...shown.candidates(source.name),...beside?[beside]:[]]
  const done=arrange(key,{...source,arrangement:true,...candidates.length?{candidates}:{}},budget,cache)
  let timer
  const result=await (wait?done:Promise.race([done,new Promise(resolve=>{timer=setTimeout(resolve,timeout)})]))
  clearTimeout(timer)
  if(result)return withoutArrangement(structuredClone(result))
  const fallback=await draw({...source,previewLayout:'elk'})
  // TALA can finish or be stopped while the stand-in is drawn. Answer from
  // where it stands now. A finished layout needs no stand-in, and asking again
  // for a stopped one would restart it over the newer request.
  const finished=result===undefined&&recall(key,cache)
  if(usable(finished))return reuse(finished)
  rememberPreview(source,fallback)
  fallback.warnings??=[]
  if(result===undefined&&job?.key===key){
    fallback.pending=true
    fallback.warnings.push({message:'TALA is still arranging this diagram. Showing ELK until it finishes. Your source layout is unchanged.'})
  }else fallback.warnings.push({message:'TALA was interrupted or took too long. Showing an ELK preview. Your source layout is unchanged.'})
  return fallback
}
