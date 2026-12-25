import {fail} from '../core/library-rules.mjs'
import {openStore} from './store.mjs'
import {createEngine,engineSource} from './engine.mjs'
import {createPreview} from './preview.mjs'

const localOnly=new Set(['folder','setup','installAssistant','testAssistant'])
const library=new Set(['list','legacy','read','create','save','rename','delete'])
// The worker's own helpers are not Studio actions.
const internal=new Set(['layout','draw','remember','verifyMoves'])

// Answers every action of server.mjs inside the browser. `engine` is the
// address of the bundled engine-worker.mjs.
export function createRun({engine:url,store=openStore(),timeout,budget}){
  const source=engineSource(url)
  // Load it now: a later deployment removes this version's files. A failure is
  // reported, and retried, when an action needs the engine.
  source().catch(()=>{})
  // A slow optional comparison must not occupy the editor's compiler queue.
  const engine=createEngine(source,store.api),comparison=createEngine(source)
  const preview=createPreview({engine,source,timeout,budget})
  return async function run(action,data={}){
    if(localOnly.has(action))fail('Available in the local edition.')
    if(library.has(action)){
      if(action==='create'&&data.workshopFrom)fail('Use the Workshop copy preview to create this design.')
      if(action==='save'&&data.nodeMoves!==undefined)data={...data,documentationRevision:await engine.call('verifyMoves',data)}
      return store.api(action,data)
    }
    if(action==='d2')return preview(data)
    if(internal.has(action))fail('Unknown action.')
    return (action==='compareLayout'?comparison:engine).call(action,data)
  }
}
