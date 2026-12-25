import './local-storage.js'
import {latestAzWeaveVersion} from '../core/azweave.mjs'
import orders from '../../examples/Orders platform.azweave'
import {openStore} from './store.mjs'
import {createRun} from './actions.mjs'
import {createDrafts} from './drafts.js'

// Same exports as src/editor/transport.js, answered inside the browser.
export const hosted=true
export const words={
  get saved(){return store.blocked?'Not saved · storage blocked':'Saved in this browser'},
  changed:'changed in another tab',removal:'from this browser',
  loaded:'Loaded the saved version. Undo restores your edits.',
  kept:'Saved your version over the other tab’s changes.',
  synced:'Loaded changes from another tab'
}
// A first visit starts with a synthetic example instead of an empty library.
const store=openStore({seed:{'Orders platform.azweave':orders}})
// scripts/build-web.mjs supplies the address of the bundled engine worker.
const run=createRun({engine:AZWEAVE_ENGINE,store})
export const drafts=createDrafts(store)

export const request=async(action,data)=>({result:await run(action,data),version:latestAzWeaveVersion})
