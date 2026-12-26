import {eolOf,metadataJson} from './d2-source.mjs'

const marker=/^(?:#|%%) @story ([^\r\n]*)\r?$/m
export function readStory(code){
  const match=code.match(marker)
  if(!match)return []
  const scenes=metadataJson(code,match.index,match[1],'@story')
  if(!Array.isArray(scenes)||scenes.some(s=>!s||!['all','only','focus','reveal'].includes(s.mode)||
    (s.view!==undefined&&(typeof s.view!=='string'||!/^view-\d+$/.test(s.view)||s.board||s.mode!=='all'))||
    !Array.isArray(s.ids)||!s.ids.every(id=>typeof id==='string')||
    ![s.title,s.caption,s.notes].every(v=>typeof v==='string')))throw Error('Invalid story metadata.')
  return scenes
}
// A Deliver copy retains editable scenes and all other source. Process every
// story line, including duplicates, without normalizing unrelated whitespace.
export function withoutPresenterNotes(code){
  return code.replace(/^([ \t]*(?:#|%%)[ \t]+@story[ \t]+)([^\r\n]*)/gm,(line,prefix,raw)=>{
    let scenes
    try{scenes=readStory('# @story '+raw)}
    catch{throw Error('Cannot remove presenter notes. Check the @story metadata before packaging editable source.')}
    if(!scenes.some(scene=>scene.notes))return line
    return prefix+JSON.stringify(scenes.map(scene=>({...scene,notes:''})))
  })
}
export function writeStory(code,d2,scenes){
  const line=scenes.length?(d2?'#':'%%')+' @story '+JSON.stringify(scenes):''
  if(marker.test(code))return code.replace(marker,old=>line+(old.endsWith('\r')?'\r':''))
  return line?code+(code.endsWith('\n')?'':eolOf(code))+line+eolOf(code):code
}
export function sceneIds(scenes,index,all){
  const scene=scenes[index]
  if(scene.mode==='all')return new Set(all)
  const ids=new Set(scene.ids)
  for(let i=index;i>0&&scenes[i].mode==='reveal';i--){
    const prev=scenes[i-1]
    if(prev.mode==='all')return new Set(all)
    for(const id of prev.ids)ids.add(id)
  }
  return ids
}
