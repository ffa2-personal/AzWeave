import {parentPort} from 'node:worker_threads'
import {runD2} from '../core/d2-engine.mjs'

parentPort.on('message',async request=>{
  try{parentPort.postMessage({result:await runD2(request)})}
  catch(error){parentPort.postMessage({error:error.message})}
})
