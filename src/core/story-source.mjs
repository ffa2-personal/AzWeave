const marker=/^(?:#|%%) @story ([^\r\n]*)\r?$/m
export function readStory(code){
  const match=code.match(marker)
  if(!match)return []
  const scenes=JSON.parse(match[1])
  if(!Array.isArray(scenes)||scenes.some(s=>!s||!['all','only','focus','reveal'].includes(s.mode)||
    (s.view!==undefined&&(typeof s.view!=='string'||!/^view-\d+$/.test(s.view)||s.board||s.mode!=='all'))||
    !Array.isArray(s.ids)||!s.ids.every(id=>typeof id==='string')||
    ![s.title,s.caption,s.notes].every(v=>typeof v==='string')))throw Error('Invalid story metadata.')
  return scenes
}
export function writeStory(code,d2,scenes){
  const line=scenes.length?(d2?'#':'%%')+' @story '+JSON.stringify(scenes):''
  if(marker.test(code))return code.replace(marker,()=>line)
  return line?code+(code.endsWith('\n')?'':'\n')+line+'\n':code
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
