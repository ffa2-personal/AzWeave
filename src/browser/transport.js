import './local-storage.js'
import {latestAzWeaveVersion} from '../core/azweave.mjs'
import orders from '../../examples/Orders platform (zone-redundant).azweave'
import {openStore} from './store.mjs'
import {createRun} from './actions.mjs'
import {createDrafts} from './drafts.js'
export {incoming} from './links.js'

// Same exports as src/editor/transport.js, answered inside the browser.
export const hosted=true
export const words={
  get saved(){return store.problem?'Not saved · storage '+store.problem:'Saved in this browser'},
  changed:'changed in another tab',removal:'from this browser',
  loaded:'Loaded the saved version. Undo restores your edits.',
  kept:'Saved your version over the other tab’s changes.',
  synced:'Loaded changes from another tab. Undo restores the previous version.'
}
// A first visit starts with a synthetic example instead of an empty library.
const store=openStore({seed:{'Orders platform.azweave':orders},written:()=>drafts.persist()})
// scripts/build-web.mjs supplies the addresses of the engine worker and the
// offline viewer.
const run=createRun({engine:AZWEAVE_ENGINE,store})
export const drafts=createDrafts(store)

// The offline viewer's template, from the same build as this script.
export async function viewerTemplate(){
  let response
  try{response=await fetch(AZWEAVE_VIEWER)}catch{throw Error('The offline viewer did not load. Check your connection and try again.')}
  if(!response.ok)throw Error('AzWeave was updated. Reload the page, then export again.')
  return response.text()
}

export const request=async(action,data)=>({result:await run(action,data),version:latestAzWeaveVersion})
