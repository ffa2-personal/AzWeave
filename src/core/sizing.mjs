import {parseAzWeave,modelSignature} from './azweave.mjs'
import {removeEntry,setInMap,splice,valueEdit} from './azweave-edit.mjs'
import {canvasState,setCanvasState} from './canvas-source.mjs'
import {blockType} from './content-blocks.mjs'
import {pin} from './d2-source.mjs'
import {groupKey} from './group-source.mjs'
import {layoutSignature} from './layout-options.mjs'
import {fitTitle} from './title-fit.mjs'

const largest=10000,pad=32
const members=(nodes,id)=>nodes.filter(n=>n.id.startsWith(id+'.')&&!n.id.slice(id.length+1).includes('.'))
const quoted=n=>JSON.stringify((n.label||n.id).split('\n')[0].slice(0,80))

// A shape keeps room for its label and icon, but a size it already has is never
// refused. Studio wraps the title of a service card, so a card can be narrower
// than its label. The compiler has the last word on tables, code and Markdown.
export function smallestSize(node,nodes,{height=0,card=false}={}){
  const {width,height:tall}=roomFor(node,nodes,height,card)
  return {width:Math.min(width,Math.ceil(node.width)),height:Math.min(tall,Math.ceil(node.height))}
}
function roomFor(node,nodes,height,card){
  if(node.group){
    const items=members(nodes,node.id)
    if(!items.length)return {width:40,height:40}
    const span=(pos,size)=>Math.max(...items.map(n=>n.pos[pos]+n[size]))-Math.min(...items.map(n=>n.pos[pos]))
    return {width:Math.ceil(span('x','width')+2*pad),height:Math.ceil(span('y','height')+pad+(node.icon?90:60))}
  }
  if(['image','person'].includes(node.type))return {width:32,height:32}
  if(['code','class','sql_table','sql-table','text'].includes(node.type))return {width:40,height:20}
  const lines=(node.label||'').split('\n'),wide=Math.max(...lines.map(s=>s.length))*9,tall=lines.length*21
  if(node.icon&&node.type==='rectangle'){
    // D2 centres an icon of half the height, and the label sits above it.
    const least={width:Math.max(56,wide+16),height:card?60:4*(tall+3)}
    if(!card||lines.length>1)return {...least,height:4*(tall+3)}
    const h=Math.max(least.height,height),compact=h<95
    for(let w=80;w<least.width;w+=2)
      if(fitTitle(node.label,w-(compact?60:16),compact?Math.min(3,Math.floor((h-12)/16)):2)?.size>=.9)return {...least,width:w}
    return least
  }
  // Labels sit in the middle, so slanted and round outlines need more room.
  const room=node.type==='diamond'?2:node.type==='rectangle'?1:1.42
  return {width:Math.max(24,Math.ceil(wide*room)+16),height:Math.max(24,Math.ceil(tall*room)+(node.icon?40:8))}
}

function sizeEntries(text,id){
  const found={maps:[],width:[],height:[],shape:[]}
  const visit=(items,scope)=>{
    for(const e of items){
      if(e.arrows.length||e.wildcard)continue
      const path=scope+e.key
      if(path.toLowerCase()===id.toLowerCase()&&e.children)found.maps.push(e)
      for(const key of ['width','height','shape'])
        if(path.toLowerCase()===(id+'.'+key).toLowerCase()&&!e.children)found[key].push(e)
      if(e.children&&(id+'.').toLowerCase().startsWith(path.toLowerCase()+'.'))visit(e.children,path+'.')
    }
  }
  visit(parseAzWeave(text).root,'')
  return found
}
export function sizeSet(text,node){
  if(node.group)return canvasState(text).sizes.has(node.id)
  const {width,height}=sizeEntries(text,node.id)
  return width.length+height.length>0
}
function declareSize(text,id,size){
  const eol=text.includes('\r\n')?'\r\n':'\n'
  for(const key of ['width','height']){
    if(size[key]===undefined)continue
    const value=String(size[key]),found=sizeEntries(text,id),last=found[key].at(-1)
    if(last){
      const edit=valueEdit(text,last,value)
      text=splice(text,edit.from,edit.to,edit.value)
    }else if(found.maps.length)text=setInMap(text,found.maps.at(-1),key,value,eol)
    else text+=(text&&!text.endsWith('\n')?eol:'')+`${id}.${key}: ${value}`+eol
  }
  return text
}
function clearSize(text,id){
  const {width,height}=sizeEntries(text,id)
  return [...width,...height].sort((a,b)=>b.start-a.start).reduce(removeEntry,text)
}

// Set or clear the size of one component or group. Every box keeps its place:
// positions are pinned, as they are after a drag on the canvas.
export function planSize(text,before,{id,action:a}){
  const node=before.shapes.find(n=>n.id===id)
  if(!node)throw Error('Unknown component: '+id)
  if(!groupKey.test(id))throw Error('Resize this quoted component in Code.')
  if(/^# @flowchart .*"lanes":\s*\[\s*\{/m.test(text))throw Error('Swimlanes arrange steps automatically. Remove all lanes before resizing.')
  if(blockType(node)&&!before.model?.services.some(s=>s.id===id))throw Error('Set the width of this content block instead. Its height follows the content.')
  const state=canvasState(text),reset=a.op==='reset'
  if(state.locks.has(id))throw Error(`Unlock ${quoted(node)} before resizing it.`)
  if(reset&&!sizeSet(text,node))throw Error(`${quoted(node)} already has an automatic size.`)
  if(!reset&&a.width===undefined&&a.height===undefined)throw Error('Supply a width, a height or both.')
  if(node.group&&a.position)throw Error('A group starts at its first member. Move the members instead.')
  const size={...(a.width!==undefined&&{width:a.width}),...(a.height!==undefined&&{height:a.height})}
  // D2 needs equal sides here.
  let shape
  try{shape=sizeEntries(text,id).shape.at(-1)?.value?.trim()}catch{/* Compiled already. */}
  if(!reset&&['circle','square'].includes(shape))size.width=size.height=Math.max(size.width??0,size.height??0)
  const small=({width,height})=>Error(`The smallest size for ${quoted(node)} is ${Math.ceil(width)} × ${Math.ceil(height)}.`)
  if(!reset){
    const least=smallestSize(node,before.shapes,{height:size.height??node.height,card:!!before.model?.services.some(s=>s.id===id)})
    if(size.width<least.width||size.height<least.height)throw small(least)
  }

  const leaves=before.shapes.filter(n=>!n.group)
  const positions=Object.fromEntries(leaves.map(n=>[n.id,[n.pos.x,n.pos.y]]))
  if(a.position)positions[id]=a.position
  // Judge line endings before the metadata helpers append their own.
  const crlf=text.includes('\r\n')&&!/(^|[^\r])\n/.test(text)
  const write=next=>{
    let code=text
    if(node.group){
      if(reset)state.sizes.delete(id)
      else state.sizes.set(id,[next.width??state.sizes.get(id)?.[0]??0,next.height??state.sizes.get(id)?.[1]??0])
      code=setCanvasState(code,true,state)
    }else code=reset?clearSize(code,id):declareSize(code,id,next)
    code=pin(code,positions)
    return crlf?code.replace(/\r?\n/g,'\r\n'):code
  }
  const found=after=>after.shapes.find(n=>n.id===id)
  const off=after=>['width','height'].filter(key=>size[key]!==undefined&&Math.abs(found(after)[key]-size[key])>=1)
  return {code:write(size),affected:[id],
    // ELK makes a box with an icon taller than its source says. Allow for it.
    adjust(after){
      if(reset||node.group||!found(after))return
      const keys=off(after)
      if(!keys.length)return
      const next={...size}
      for(const key of keys)next[key]=Math.max(1,Math.round(2*size[key]-found(after)[key]))
      return write(next)
    },
    verify(after){
      if(layoutSignature(before)!==layoutSignature(after)||(before.model&&modelSignature(before.model)!==modelSignature(after.model)))
        throw Error('Resizing this would change other parts of the diagram. Resize it in Code.')
      const box=found(after)
      if(!reset&&off(after).length){
        if(off(after).every(key=>box[key]>size[key]))throw small(box)
        throw Error('This size could not be applied. Check the component in Code.')
      }
      if(leaves.some(n=>after.shapes.find(s=>s.id===n.id).pos.x!==positions[n.id][0]||after.shapes.find(s=>s.id===n.id).pos.y!==positions[n.id][1]))
        throw Error('Resizing this would move other components. Resize it in Code.')
      return {size:{width:Math.round(box.width),height:Math.round(box.height)}}
    }}
}
export {largest as largestSize}
