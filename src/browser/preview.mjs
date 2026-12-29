import {layoutOf} from '../core/d2-source.mjs'
import {arrangementLog,withoutArrangement} from '../core/arrangement.mjs'
import {createEngine} from './engine.mjs'

// The browser's version of src/server/preview.mjs, with the same timing and
// messages. Finished TALA layouts hold diagram content: they stay in memory.
const keepRecent=20

export function createPreview({engine,source,timeout=2500,budget=180000,tala=createEngine(source)}){
  // Each finished layout keeps the arrangement it was drawn from, and an edit
  // of a drawing shown last is drawn on it unless `fresh` asks for TALA.
  const recent=new Map(),shown=arrangementLog()
  function remember(key,result){
    recent.delete(key)
    recent.set(key,result)
    if(recent.size>keepRecent)recent.delete(recent.keys().next().value)
  }
  // TALA can't be cancelled, so it has a worker of its own to stop. One layout
  // runs at a time and the newest request wins.
  let job
  function arrange(key,request){
    if(job?.key===key)return job.done
    if(job)tala.stop()
    const mine=job={key},timer=setTimeout(()=>{if(job===mine)tala.stop()},budget)
    mine.done=tala.call('layout',request).then(async result=>{
      remember(key,result)
      shown.note(key,result.arrangement,request.name)
      await engine.call('remember',{request,result})
      return result
    },error=>{
      if(error.stopped)return null
      throw error
    }).finally(()=>{
      clearTimeout(timer)
      if(job===mine)job=null
    })
    // A compile error after the caller stopped waiting has no one to report to.
    mine.done.catch(()=>{})
    return mine.done
  }

  return async function preview(request){
    if(typeof request.text!=='string'||request.format||request.move||request.check||request.compare)return engine.call('layout',request)
    if(layoutOf(request.text)!=='tala')return engine.call('draw',{request})
    const {wait,fresh,...source}=request
    const key=JSON.stringify(source),stored=recent.get(key)
    const reuse=stored=>{
      shown.note(key,stored.arrangement,source.name)
      return withoutArrangement(structuredClone(stored))
    }
    // `fresh` asks for TALA's own layout, never a drawing kept from an earlier one.
    const usable=stored=>stored&&!(fresh&&stored.arrangement?.reused)
    if(usable(stored)){
      remember(key,stored)
      return reuse(stored)
    }
    const candidates=fresh?[]:shown.candidates(source.name)
    const done=arrange(key,{...source,arrangement:true,...candidates.length?{candidates}:{}})
    let timer
    const result=await (wait?done:Promise.race([done,new Promise(resolve=>{timer=setTimeout(resolve,timeout)})]))
    clearTimeout(timer)
    if(result)return withoutArrangement(structuredClone(result))
    const fallback=await engine.call('draw',{request:source,previewLayout:'elk'})
    // TALA can finish or be stopped while the stand-in is drawn. Answer from
    // where it stands now. A finished layout needs no stand-in, and asking again
    // for a stopped one would restart it over the newer request.
    const finished=result===undefined&&recent.get(key)
    if(usable(finished))return reuse(finished)
    fallback.warnings??=[]
    if(result===undefined&&job?.key===key){
      fallback.pending=true
      fallback.warnings.push({message:'TALA is still arranging this diagram. Showing ELK until it finishes. Your source layout is unchanged.'})
    }else fallback.warnings.push({message:'TALA was interrupted or took too long. Showing an ELK preview. Your source layout is unchanged.'})
    return fallback
  }
}
