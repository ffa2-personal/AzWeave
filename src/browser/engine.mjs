// Every worker runs the script this page loaded first. A tab left open while
// a new version is deployed can then still start workers of its own version.
export function engineSource(url){
  let source
  return ()=>source??=(async()=>{
    try{
      const response=await fetch(url)
      if(!response.ok)throw Error()
      return URL.createObjectURL(new Blob([await response.blob()],{type:'text/javascript'}))
    }catch{
      source=null
      throw Error('The drawing engine did not load. Check your connection and try again.')
    }
  })()
}

// One worker, started on first use and again after it stops. `api` answers
// its requests to the library, which only the page opens.
export function createEngine(source,api){
  let worker,next=0,stops=0
  const waiting=new Map()
  const stopped=()=>Object.assign(Error('The drawing engine stopped. Try again.'),{stopped:true})
  function stop(){
    stops++
    worker?.terminate()
    worker=null
    for(const {reject} of waiting.values())reject(stopped())
    waiting.clear()
  }
  function start(url){
    const current=worker=new Worker(url,{type:'module'})
    worker.onmessage=async({data:{id,result,error,ask}})=>{
      if(ask){
        let reply
        try{reply={result:await api(ask.action,ask.data)}}
        catch({message,status}){reply={error:{message,status}}}
        return current.postMessage({answer:id,...reply})
      }
      const {resolve,reject}=waiting.get(id)
      waiting.delete(id)
      if(error)reject(Object.assign(Error(error.message),error.status&&{status:error.status}))
      else resolve(result===undefined?undefined:JSON.parse(result))
    }
    worker.onerror=stop
  }
  return {
    stop,
    async call(action,data){
      const text=JSON.stringify(data),before=stops,url=await source()
      // Stopped while the script was still loading.
      if(before!==stops)throw stopped()
      if(!worker)start(url)
      return new Promise((resolve,reject)=>{
        const id=next++
        waiting.set(id,{resolve,reject})
        worker.postMessage({id,action,data:text})
      })
    }
  }
}
