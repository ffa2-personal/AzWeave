import {parseAzWeave} from './azweave.mjs'
import {resolveView,visibleGraph,projectionSource} from './visibility.mjs'
import {selectView} from './architecture-views.mjs'

export const presets=['selection','full','logical','executive','network','security']
const lists=['include','exclude','collapsed']
const prefix='# @views '
function marker(text){
  if(!/^# @views /m.test(text))return
  const lines=parseAzWeave(text).comments.filter(([i])=>(!i||text[i-1]==='\n')&&text.startsWith(prefix,i))
  if(lines.length>1)throw Error('Keep one @views comment in Code.')
  return lines[0]
}
function validate(views){
  const ids=new Set(),names=new Set()
  if(!Array.isArray(views)||views.some(v=>{
    if(!v||typeof v.id!=='string'||!/^view-\d+$/.test(v.id)||ids.has(v.id)||
       typeof v.name!=='string'||!v.name.trim()||v.name.length>64||/[\x00-\x1f]/.test(v.name)||
       names.has(v.name.toLowerCase())||!presets.includes(v.preset)||
       lists.some(k=>!Array.isArray(v[k])||v[k].some(id=>typeof id!=='string')))return true
    ids.add(v.id);names.add(v.name.toLowerCase())
  }))throw Error('Check the names, IDs and component lists in @views.')
  return views
}
export function readViews(text){
  const line=marker(text)
  if(!line)return []
  let views
  try{views=JSON.parse(text.slice(line[0]+prefix.length,line[1]))}
  catch{throw Error('Check the @views JSON in Code.')}
  return validate(views)
}
export function writeViews(text,views){
  const line=marker(text),eol=text.includes('\r\n')?'\r\n':'\n'
  const next=views.length?prefix+JSON.stringify(validate(views)):''
  if(line){
    const end=text[line[1]-1]==='\r'?line[1]-1:line[1]
    return text.slice(0,line[0])+next+text.slice(end)
  }
  return next?text+(text.endsWith('\n')?'':eol)+next+eol:text
}
export function remapViews(text,to){
  const views=readViews(text)
  let changed=false
  for(const view of views)for(const key of lists)view[key]=view[key].map(id=>{
    const next=to(id)
    if(next!==id)changed=true
    return next
  })
  return changed?writeViews(text,views):text
}
export function resolveNamed(graph,view,extra=[]){
  const base=view.preset==='selection'?null:selectView(graph,view.preset)
  const excluded=new Set(view.exclude)
  const chosen=[...(base?.included||[])].filter(id=>!excluded.has(id))
  const result=resolveView(graph.nodes,{direct:[],context:[],collapsed:view.collapsed,notice:base?.notice||''},
    new Set([...chosen,...view.include,...extra]))
  const missing=[...new Set(lists.flatMap(key=>view[key]))].filter(id=>!graph.nodes.has(id))
  if(missing.length)result.notice+=' Missing components: '+missing.join(', ')+'.'
  for(const id of result.included)result.reasons.set(id,base?.reasons.get(id)??[id+' in '+view.name])
  return result
}
export function namedProjection(graph,view){
  return namedDrawing(graph,view).text
}
export function namedDrawing(graph,view){
  const {included,collapsed,notice}=resolveNamed(graph,view)
  if(!included.size)throw Error('No visible components in “'+view.name+'”. Edit it in Explore.')
  const projection=visibleGraph(graph,collapsed,included)
  return {...projectionSource(projection),projection,notice}
}
