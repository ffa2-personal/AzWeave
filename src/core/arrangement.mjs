// A TALA arrangement is the geometry TALA gave each shape and connector before
// manual positions are applied. TALA is slow and places labels by the whole
// arrangement, so no other engine can stand in for it.
//
// Once every shape has a manual position, TALA's placement is discarded
// anyway, and every connector is routed again between the pinned shapes. An
// edit that moves, adds, resizes, relabels, renames or removes shapes, moves
// them into another group, or adds a connection, can then be drawn on the
// previous arrangement: ELK reads the
// new source quickly, every shape and connector that is unchanged takes back
// its TALA geometry, and a new or changed shape takes the size TALA gives it.
// A changed shape may then overlap its neighbours: nothing moves to make room,
// and Reapply layout arranges the whole diagram again. A move draws exactly
// what a new TALA layout would. Anything else arranges again.
import {personSize} from './person-size.mjs'
import {inferRenames} from './renames.mjs'

const shapeFields=['pos','width','height','labelPosition','iconPosition']
const edgeFields=['route','labelPosition','labelPercentage','isCurve']
const pick=(item,fields)=>Object.fromEntries(fields.filter(f=>item[f]!==undefined).map(f=>[f,structuredClone(item[f])]))

// What a shape is, apart from where the engine put it: its own fields and the
// width or height its source sets. Source ranges move with any edit above them.
// A TALA layout gives a person without a size of its own the usual size.
function identity(shape,object){
  const own=Object.fromEntries(Object.entries(shape).filter(([key])=>!shapeFields.includes(key)))
  const {width,height}=object?.attributes||{},[w,h]=shape.type==='person'?personSize.map(String):[null,null]
  return JSON.stringify([own,width?.value??w,height?.value??h])
}
const objectsOf=({diagram,graph})=>graph?.objects?.length===diagram.shapes.length?graph.objects:null

// Each shape's parent. Dots inside quoted key segments do not introduce an ancestor.
function parents(shapes){
  const ids=new Set(shapes.map(s=>s.id)),parent=new Map()
  for(const {id} of shapes){
    let end=id.lastIndexOf('.')
    while(end>0&&!ids.has(id.slice(0,end)))end=id.lastIndexOf('.',end-1)
    if(end>0)parent.set(id,id.slice(0,end))
  }
  return parent
}
function members(shapes){
  const parent=parents(shapes),inside=new Map()
  for(const {id} of shapes)for(let up=parent.get(id);up;up=parent.get(up)){
    if(!inside.has(up))inside.set(up,[])
    inside.get(up).push(id)
  }
  return inside
}

// The geometry TALA gives a new leaf, from ELK's, or null when only TALA can
// tell. Sizes and labels inside a shape are the same in both engines, as is an
// image with its label below it. TALA puts the label of a shape with an icon
// outside the box, so the box loses the room ELK keeps for the label. ELK may
// also stretch a shape for its connectors, so that holds only for a shape
// without connectors, as a service is when it is added.
const labelGap=5,none=new Set()
function settle(s,linked){
  if(['person','sql_table','class'].includes(s.type))return null
  if(s.type==='image')return s.labelPosition==='OUTSIDE_BOTTOM_CENTER'?{iconPosition:''}:null
  if(!s.icon)return String(s.labelPosition||'').startsWith('OUTSIDE')?null:{}
  if(linked.has(s.id)||s.labelPosition!=='INSIDE_TOP_CENTER'||!s.label)return null
  return {height:s.height-s.labelHeight-labelGap,labelPosition:'OUTSIDE_BOTTOM_CENTER'}
}
const sizeOf=attribute=>{
  const value=Number(attribute?.value)
  return attribute?.value!==undefined&&Number.isFinite(value)?value:null
}
// The box TALA gives a leaf, connected or not, from ELK's. TALA keeps the
// width or height the source sets on a shape with an icon exactly, where ELK
// may stretch it for its connectors.
function talaBox(s,object){
  const box=settle(s,none)
  if(!box||!s.icon||s.type==='image')return box
  const {width,height}=object?.attributes||{}
  if(sizeOf(width)!==null)box.width=sizeOf(width)
  if(sizeOf(height)!==null)box.height=sizeOf(height)
  return box
}
// A check of a pinned TALA diagram reads ELK's quicker layout (visual-edits.mjs):
// every leaf takes the box TALA would give it.
export function talaSizes(compiled){
  const {diagram}=compiled,objects=objectsOf(compiled),inside=members(diagram.shapes)
  diagram.shapes.forEach((s,i)=>{
    if(!inside.has(s.id))Object.assign(s,talaBox(s,objects?.[i]))
  })
}

// D2 styles a shape by how deeply it is nested: its level, the fill it takes
// when its source sets none and, for a group, the size of its title. A move
// into another group changes them. None of them changes the box TALA gives a
// leaf, and a group is fitted to its contents again.
const depthFields=['level','fill','fontSize']
const withoutDepth=own=>Object.fromEntries(Object.entries(own).filter(([key])=>!depthFields.includes(key)))
// What changed in a shape that has an earlier arrangement, apart from its ID:
// null when anything but its label, the size its source sets or its depth did.
function change(before,shape,object){
  const [was,...wasSize]=JSON.parse(before),[now,...nowSize]=JSON.parse(identity(shape,object))
  const moved=was.level!==now.level
  const rest=({id,label,labelWidth,labelHeight,...other})=>JSON.stringify(moved?withoutDepth(other):other)
  if(rest(was)!==rest(now))return null
  const relabelled=was.label!==now.label||was.labelWidth!==now.labelWidth||was.labelHeight!==now.labelHeight
  const sized=JSON.stringify(wasSize)!==JSON.stringify(nowSize)
  return {same:!relabelled&&!sized,sized,lines:was.labelHeight===now.labelHeight}
}
// A relabelled or resized leaf keeps its place. TALA sizes it as a new one,
// except that an icon shape whose label keeps its lines and whose size is
// automatic keeps its height: ELK may have stretched it for its connectors.
// TALA placed its label outside the box, and the label stays on that side.
function resettle(s,old,object,{sized,lines}){
  const box=talaBox(s,object)
  if(!box)return null
  if(s.icon&&s.type!=='image'&&!sized&&lines&&sizeOf(object?.attributes?.height)===null)box.height=old.height
  const outside=position=>String(position||'').startsWith('OUTSIDE')
  if(outside(old.labelPosition)&&outside(box.labelPosition??s.labelPosition))box.labelPosition=old.labelPosition
  return {...pick(old,['pos']),...box}
}

// Nothing records a renamed ID: rename_node, a move into another group or an
// edit in Code changes the key of a shape and its children. It is inferred as
// the source comparison infers one (renames.mjs): one removed and one added
// shape that are the same apart from their key, their depth, and their label
// when that is the key. The earlier arrangement is then read under the current IDs.
function signature(id,identityText){
  const [{id:_,label,labelWidth,labelHeight,...own},...size]=JSON.parse(identityText)
  return JSON.stringify([withoutDepth(own),label===id.slice(id.lastIndexOf('.')+1)?null:label,size])
}
const index=id=>id.match(/\[(\d+)\]$/)?.[1]
function underCurrentIds(candidate,diagram,objects){
  const ids=new Set(diagram.shapes.map(s=>s.id))
  if(Object.keys(candidate.shapes).every(id=>ids.has(id)))return candidate
  const {pairs,rename}=inferRenames(
    Object.entries(candidate.shapes).map(([id,s])=>({id,sign:signature(id,s.identity)})),
    diagram.shapes.map((s,i)=>({id:s.id,sign:signature(s.id,identity(s,objects[i]))})),s=>s.sign)
  if(!pairs.length)return candidate
  const edges={...candidate.edges},earlier=Object.values(candidate.edges)
  for(const e of diagram.connections){
    if(edges[e.id])continue
    const old=earlier.find(o=>rename(o.src)===e.src&&rename(o.dst)===e.dst&&index(o.id??'')===index(e.id))
    if(old)edges[e.id]={...old,src:e.src,dst:e.dst}
  }
  return {
    shapes:Object.fromEntries(Object.entries(candidate.shapes).map(([id,s])=>[rename(id),s])),
    edges,
    groups:Object.fromEntries(Object.entries(candidate.groups).map(([id,list])=>[rename(id),list.map(rename).sort()]))
  }
}

export function captureArrangement(compiled){
  const {diagram}=compiled,objects=objectsOf(compiled)
  return {
    shapes:Object.fromEntries(diagram.shapes.map((s,i)=>[s.id,{...pick(s,shapeFields),identity:identity(s,objects?.[i])}])),
    edges:Object.fromEntries(diagram.connections.map(e=>[e.id,{id:e.id,src:e.src,dst:e.dst,...pick(e,edgeFields)}])),
    groups:Object.fromEntries([...members(diagram.shapes)].map(([id,list])=>[id,list.sort()]))
  }
}

// `compiled` is a fresh ELK compile of the new source. If one of the
// candidates fits, its geometry replaces ELK's in place and the groups whose
// contents changed are returned, to be fitted to their contents again.
export function keepArrangement(compiled,candidates,positions,text){
  const {diagram}=compiled,objects=objectsOf(compiled)
  // Boards, sequences and swimlanes are arranged by rules of their own.
  if(!objects||['layers','scenarios','steps'].some(kind=>diagram[kind]?.length)||
    /^\s*(?:layout:\s*sequence|shape:\s*sequence[-_]diagram)\b/m.test(text)||/^# @flowchart .*"lanes"/m.test(text))return null
  const inside=members(diagram.shapes),up=parents(diagram.shapes),linked=new Set(diagram.connections.flatMap(e=>[e.src,e.dst]))
  for(const candidate of candidates){
    if(!candidate?.shapes)continue
    const earlier=underCurrentIds(candidate,diagram,objects),geometry=new Map(),changed=new Set()
    const fits=diagram.shapes.every((s,i)=>{
      const old=earlier.shapes[s.id],leaf=!inside.has(s.id)
      // TALA's placement shows only where a shape has no manual position.
      if(leaf&&!Object.hasOwn(positions,s.id))return false
      const how=old&&change(old.identity,s,objects[i])
      const box=!old?leaf&&settle(s,linked):!how?null:
        how.same||!leaf&&!how.sized?pick(old,shapeFields):leaf&&resettle(s,old,objects[i],how)
      if(!box)return false
      geometry.set(s.id,box)
      if(old&&!how.same)changed.add(s.id)
      return true
    })&&diagram.connections.every(e=>{
      // A new connector is routed between the pinned shapes like every other.
      const old=earlier.edges[e.id]
      return !old||old.src===e.src&&old.dst===e.dst
    })
    if(!fits)continue
    for(const s of diagram.shapes)Object.assign(s,geometry.get(s.id))
    for(const e of diagram.connections)if(earlier.edges[e.id])Object.assign(e,pick(earlier.edges[e.id],edgeFields))
    // Groups fit their contents again when the contents or a member's size changed.
    const stale=new Set([...inside].filter(([id,list])=>JSON.stringify(list.sort())!==JSON.stringify(earlier.groups[id]||[])).map(([id])=>id))
    for(const id of changed)if(!inside.has(id))for(let group=up.get(id);group;group=up.get(group))stale.add(group)
    return {stale}
  }
  return null
}

// The newest arrangements Studio drew, most recent first. A preview result
// carries its arrangement for the cache; the editor never receives it.
export function arrangementLog(size=3){
  const list=[]
  return {
    note(key,arrangement){
      if(!arrangement)return
      const i=list.findIndex(item=>item.key===key)
      if(i>=0)list.splice(i,1)
      list.unshift({key,arrangement})
      list.length=Math.min(list.length,size)
    },
    get candidates(){return list.map(item=>item.arrangement)}
  }
}
export function withoutArrangement(result){
  if(result&&typeof result==='object')delete result.arrangement
  return result
}
