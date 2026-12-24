import {parseAzWeave,readScalar} from './azweave.mjs'
import {append} from './d2-source.mjs'

const identifier=/^[A-Za-z_][\w-]*$/
const signature=/^[A-Za-z_]\w*(?:\([^(){}\n]*\))?$/
const quote=text=>JSON.stringify(text).replaceAll('$','\\$')
const attribute=/^(?:shape|label|tooltip|style|link|icon|width|height|class|near|direction|opacity)(?:\.|$)/i
const message='Use a simple ID starting with a letter or underscore.'
const unsupported='This declaration has custom syntax. Edit it in Code.'
export const constraints=['','primary-key','foreign-key','unique','not-null']
export const relations={
  Association:['--',''],
  Dependency:['->',' {style.stroke-dash: 4}'],
  Inheritance:['->',' {target-arrowhead: {shape: triangle; style.filled: false}}'],
  Composition:['->',' {target-arrowhead: {shape: diamond; style.filled: true}}'],
  Aggregation:['->',' {target-arrowhead: {shape: diamond; style.filled: false}}'],
  References:['->','']
}

// A member's identity is its original declaration, never its editable name.
// Restrict changes to direct declarations with explicit, unchained links.
export function readDesign(text,uml){
  const {root}=parseAzWeave(text)
  const entities=[],links=[]
  for(const entry of root){
    if(entry.arrows.length===1&&!entry.indexed&&!entry.wildcard){
      const [[from,to,arrow]]=entry.arrows
      const src=text.slice(entry.start,from).trim(),dst=text.slice(to,entry.keyEnd).trim()
      links.push({entry,src,dst,arrow})
    }
    const shape=entry.children?.find(e=>e.key==='shape')
    if(!shape||readScalar(shape.value).replace('_','-')!==(uml?'class':'sql-table'))continue
    const members=[]
    const entity={entry,id:entry.key,label:readScalar(entry.value)||entry.key,members}
    entities.push(entity)
    if(!identifier.test(entity.id)||entry.children.some(e=>e.key==='label'))entity.locked=true
    for(const field of entry.children){
      if(attribute.test(field.key))continue
      const raw=readScalar(field.key)
      const visibility=uml?raw.match(/^[+#-]/)?.[0]||'':''
      const name=raw.slice(visibility.length)
      const constraint=readScalar(field.children?.find(e=>e.key==='constraint')?.value)
      if(!(uml?signature:identifier).test(name)||field.arrows.length||!constraints.includes(constraint)||
        field.children?.some(e=>uml||e.key!=='constraint'||e.children))entity.locked=true
      members.push({field,name,type:readScalar(field.value),visibility,constraint})
    }
  }
  return {entities,links,root}
}

const splice=(text,edits)=>edits.sort((a,b)=>b[0]-a[0]).reduce((s,[a,b,value])=>s.slice(0,a)+value+s.slice(b),text)
const declaration=(m,uml)=>quote((uml?m.visibility:'')+m.name)+': '+quote(m.type)+
  (!uml&&m.constraint?' {constraint: '+m.constraint+'}':'')
function removeEntry(text,e){
  const end=text[e.end]===';'?e.end+1:e.end
  return [e.start,end,'']
}

export function planEntity(text,uml,original,draft){
  const {entities,links,root}=readDesign(text,uml)
  const {id,label,members}=draft
  if(!identifier.test(id)||attribute.test(id))throw Error(message+' Avoid D2 keywords.')
  if(original&&(original.id!==id||original.locked))throw Error(unsupported)
  if(!original&&root.some(e=>e.key.split('.')[0].toLowerCase()===id.toLowerCase()))throw Error('That ID is already in use.')
  if(!members.length)throw Error(uml?'Add at least one field or method.':'Add at least one column.')
  const names=new Set()
  for(const m of members){
    if(!(uml?signature:identifier).test(m.name))throw Error(uml?'Enter a field name or method signature such as find(id: int).':message)
    if(!m.type)throw Error('Enter a type for '+m.name+'.')
    if(!constraints.includes(m.constraint)||!['','+','-','#'].includes(m.visibility))throw Error(unsupported)
    const key=m.name.toLowerCase()
    if(names.has(key))throw Error('Duplicate member “'+m.name+'”. Choose a unique name.')
    names.add(key)
  }
  const edits=[],affected=[]
  const title=label||id
  if(!original){
    const fields=members.map(m=>'  '+declaration(m,uml)).join('\n')
    return {text:append(text,id+': '+quote(title)+' {\n  shape: '+(uml?'class':'sql-table')+'\n'+fields+'\n}'),affected}
  }
  if(entities.filter(e=>e.id===id).length!==1)throw Error('This ID has multiple declarations. Edit in Code.')
  if(title!==original.label)edits.push([original.entry.keyEnd,original.entry.open,': '+quote(title)+' '])
  const removed=new Set(),rename=new Map()
  for(const old of original.members){
    const next=members.find(m=>m.field===old.field)
    if(next&&['name','type','constraint','visibility'].every(k=>next[k]===old[k]))continue
    const field=old.field
    if(parseAzWeave(text.slice(field.start,field.end)).comments.length)throw Error('Edit this commented field in Code to preserve the comments.')
    if(!next)edits.push(removeEntry(text,field))
    else edits.push([field.start+text.slice(field.start,field.end).search(/\S/),field.end,declaration(next,uml)])
    const path=id+'.'+old.name
    if(!next||old.name!==next.name||old.visibility!==next.visibility){
      if(uml){
        if(root.some(e=>e.arrows.length&&e.key.includes(id+'.')))throw Error('Review class member references in Code before changing this signature.')
      }else if(!next)removed.add(path)
      else rename.set(path,id+'.'+next.name)
    }
  }
  for(const link of links){
    const {src,dst,entry,arrow}=link
    if(![src,dst].some(s=>removed.has(s)||rename.has(s)))continue
    const deleted=removed.has(src)||removed.has(dst)
    affected.push((deleted?'Remove ':'Update ')+entry.key)
    if(deleted){
      if(entry.children||entry.key.includes('*'))throw Error('Review annotated references in Code before removing this column.')
      edits.push(removeEntry(text,entry))
    }else edits.push([entry.start+text.slice(entry.start,entry.keyEnd).search(/\S/),entry.keyEnd,
      (rename.get(src)||src)+' '+arrow+' '+(rename.get(dst)||dst)])
  }
  const extra=members.filter(m=>!m.field)
  if(extra.length){
    const pos=original.entry.end-1
    edits.push([pos,pos,(text[pos-1]==='\n'?'':'\n')+extra.map(m=>'  '+declaration(m,uml)+'\n').join('')])
  }
  return {text:splice(text,edits),affected,removed,rename}
}

export function addRelationship(text,uml,src,dst,kind,label){
  const {entities}=readDesign(text,uml)
  const choices=entities.filter(e=>!e.locked).flatMap(e=>uml?[e.id]:e.members.map(m=>e.id+'.'+m.name))
  if(!choices.includes(src)||!choices.includes(dst)||src===dst)throw Error('Choose two different endpoints.')
  if(!Object.hasOwn(relations,kind)||uml===(kind==='References'))throw Error('Choose a supported relationship.')
  const [arrow,style]=relations[kind]
  return append(text,src+' '+arrow+' '+dst+(label||style?': '+(label?quote(label):'')+style:''))
}

export function removeRelationship(text,link){
  if(link.entry.children?.some(e=>!['style.stroke-dash','target-arrowhead'].includes(e.key)))throw Error('Review this annotated relationship in Code.')
  return splice(text,[removeEntry(text,link.entry)])
}
// Check the actual renderer inventory. A missing column can otherwise cause
// D2 to synthesize a new member and quietly keep the old reference alive.
export function verifyDesign(before,after,{draft,uml,plan,added,deleted}){
  if(after.warnings?.some(w=>w.code==='unmatched-connection'))throw Error('Resolve ambiguous connection endpoints in Code before editing relationships.')
  const expected=new Set(before.shapes.map(n=>n.id))
  if(draft){
    expected.add(draft.id)
    const shape=after.shapes.find(n=>n.id===draft.id)
    if(shape?.label!==(draft.label||draft.id)||shape.members?.length!==draft.members.length)
      throw Error('The rendered members differ from the draft. Check names and references in Code.')
    const members=uml?[...draft.members.filter(m=>!m.name.includes('(')),...draft.members.filter(m=>m.name.includes('('))]:draft.members
    const visibility={'+':'public','-':'private','#':'protected','':'public'}
    members.forEach((m,i)=>{
      const actual=shape.members[i]
      if(m.name!==actual.name||m.type!==actual.type||
        (uml?visibility[m.visibility]!==actual.visibility:m.constraint!==actual.constraint))
        throw Error('The renderer changed “'+m.name+'”. Check its name and type.')
    })
  }
  if(expected.size!==after.shapes.length||after.shapes.some(n=>!expected.has(n.id)))throw Error('This edit would change unrelated shapes.')
  const key=(src,dst)=>JSON.stringify([src,dst])
  const paths=e=>['src','dst'].map(s=>e[s]+(e[s+'Member']?'.'+e[s+'Member']:''))
  const target=before.edges.map(paths).filter(pair=>!pair.some(p=>plan?.removed?.has(p)))
    .map(pair=>key(...pair.map(p=>plan?.rename?.get(p)||p)))
  if(added)target.push(key(...added))
  if(deleted){
    const i=target.indexOf(key(...deleted))
    if(i===-1)throw Error('Cannot locate this relationship.')
    target.splice(i,1)
  }
  if(JSON.stringify(target.sort())!==JSON.stringify(after.edges.map(e=>key(...paths(e))).sort()))
    throw Error('This edit would change other relationships. Check ambiguous endpoints in Code.')
}
