import {Worker} from 'node:worker_threads'
import {layoutOf} from '../core/d2-source.mjs'
import {runD2} from '../core/d2-engine.mjs'

// D2 can't cancel a synchronous layout inside its WASM worker. Terminating
// the parent worker also stops its children without resetting the ELK engine.
let worker,busy=false
function timedTala(request,timeout){
  if(busy)return Promise.resolve(null)
  const current=worker??=new Worker(new URL('./tala-worker.mjs',import.meta.url))
  busy=true
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>finish(null),timeout)
    function finish(message){
      clearTimeout(timer)
      current.off('message',finish)
      current.off('error',failed)
      current.off('exit',failed)
      busy=false
      if(!message){
        worker=null
        current.terminate()
      }else current.unref()
      if(message?.error)reject(Error(message.error))
      else resolve(message?.result??null)
    }
    function failed(){finish(null)}
    current.once('message',finish)
    current.once('error',failed)
    current.once('exit',failed)
    current.ref()
    current.postMessage(request)
  })
}

export async function preview(request,timeout=2500){
  if(typeof request.text!=='string'||request.format||request.move||request.check||request.compare||
    layoutOf(request.text)!=='tala')return runD2(request)
  const result=await timedTala(request,timeout)
  if(result)return result
  const fallback=await runD2({...request,previewLayout:'elk'})
  fallback.warnings??=[]
  fallback.warnings.push({message:'TALA was busy or took too long. Showing an ELK preview. Your source layout is unchanged.'})
  return fallback
}
