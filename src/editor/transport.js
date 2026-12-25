// The editor's only path to its library and engine. The web build replaces
// this module with src/browser/transport.js, which has the same exports.
export const hosted=false
// How this edition speaks of the place where diagrams are saved.
export const words={
  saved:'Saved locally',changed:'changed on disk',removal:'from disk',
  loaded:'Loaded the version on disk. Undo restores your edits.',
  kept:'Saved your version over the changes on disk.',
  synced:'Loaded changes from disk. Undo restores the previous version.'
}
export const drafts=null
// Designs arriving in a link. The local edition shares a folder with its MCP server instead.
export const incoming=null

export async function viewerTemplate(){
  const response=await fetch('/offline.html')
  if(!response.ok)throw Error('Offline viewer unavailable. Run npm run build.')
  return response.text()
}

export async function request(action,data){
  const response=await fetch('/api/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  const version=response.headers.get('X-AzWeave-Version')
  if(!response.ok)throw Object.assign(Error(await response.text()),{status:response.status,version})
  return {result:await response.json(),version}
}
