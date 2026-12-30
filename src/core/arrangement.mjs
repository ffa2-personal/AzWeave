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
//
// Every board of a file keeps its own arrangement. Swimlanes place their steps
// from the sizes kept here. D2 arranges a sequence by its own rules, the same
// in every engine, so ELK's drawing of one is TALA's.
import {personSize} from './person-size.mjs'
import {inferRenames} from './renames.mjs'
import {isSequence} from './d2-source.mjs'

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
// Every board of a file with its graph, the base first. Its path is its key.
const kinds=['layers','scenarios','steps']
function boardsOf(diagram,graph,path=[]){
  const list=[{key:JSON.stringify(path),path,diagram,graph}]
  for(const kind of kinds)for(const child of diagram[kind]||[])
    list.push(...boardsOf(child,graph?.[kind]?.find(b=>b.name===child.name),[...path,kind,child.name]))
  return list
}
const boxOf=s=>s?[s.pos.x,s.pos.y,s.width,s.height]:null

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
// image with its label below it, a table and a class. A TALA layout gives a
// person without a size of its own the usual size. TALA puts the label of a
// shape with an icon outside the box, so the box loses the room ELK keeps for
// the label. ELK may also stretch a shape for its connectors; TALA's height
// for a shape with an icon then follows from its label alone, as measured:
// twice the label's height and 28.
const labelGap=5,none=new Set()
const sizeOf=attribute=>{
  const value=Number(attribute?.value)
  return attribute?.value!==undefined&&Number.isFinite(value)?value:null
}
function settle(s,linked,object){
  if(['sql_table','class'].includes(s.type))return {}
  if(s.type==='person'){
    const {width,height}=object?.attributes||{}
    return {width:sizeOf(width)??personSize[0],height:sizeOf(height)??personSize[1]}
  }
  if(s.type==='image')return s.labelPosition==='OUTSIDE_BOTTOM_CENTER'?{iconPosition:''}:null
  if(!s.icon)return String(s.labelPosition||'').startsWith('OUTSIDE')?null:{}
  // A label the source puts outside stays where the source puts it. ELK keeps
  // the same room for it inside the box, as measured.
  const own=String(s.labelPosition||'').startsWith('OUTSIDE')
  if(!own&&s.labelPosition!=='INSIDE_TOP_CENTER'||!s.label)return null
  const height=linked.has(s.id)?2*s.labelHeight+28:s.height-s.labelHeight-labelGap
  return {height,...(!own&&{labelPosition:'OUTSIDE_BOTTOM_CENTER'})}
}
// The box TALA gives a leaf, connected or not, from ELK's. TALA keeps the
// width or height the source sets on a shape with an icon exactly, where ELK
// may stretch it for its connectors.
function talaBox(s,object,linked=none){
  const box=settle(s,linked,object)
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
  const linked=new Set(diagram.connections.flatMap(e=>[e.src,e.dst]))
  diagram.shapes.forEach((s,i)=>{
    if(!inside.has(s.id))Object.assign(s,talaBox(s,objects?.[i],linked))
  })
}

// D2 styles a shape by how deeply it is nested: its level, the fill it takes
// when its source sets none and, for a group, the size of its title. A move
// into another group changes them. None of them changes the box TALA gives a
// leaf, and a group is fitted to its contents again.
const depthFields=['level','fill','fontSize']
const withoutDepth=own=>Object.fromEntries(Object.entries(own).filter(([key])=>!depthFields.includes(key)))
// Paint, links and tooltips never change the box TALA gives a shape.
const paintFields=['fill','stroke','strokeDash','strokeWidth','opacity','color','animated','shadow','borderRadius','blend','tooltip','link']
const unpainted=own=>Object.fromEntries(Object.entries(own).filter(([key])=>!paintFields.includes(key)))
// What changed in a shape that has an earlier arrangement, apart from its ID,
// its paint and its depth: its label, the size its source sets, or anything
// else, such as its kind or icon, which TALA sizes as a new shape.
function change(before,shape,object){
  const [was,...wasSize]=JSON.parse(before),[now,...nowSize]=JSON.parse(identity(shape,object))
  const moved=was.level!==now.level
  const rest=({id,label,labelWidth,labelHeight,...other})=>JSON.stringify(unpainted(moved?withoutDepth(other):other))
  const reshaped=rest(was)!==rest(now)
  const relabelled=was.label!==now.label||was.labelWidth!==now.labelWidth||was.labelHeight!==now.labelHeight
  const sized=JSON.stringify(wasSize)!==JSON.stringify(nowSize)
  return {same:!reshaped&&!relabelled&&!sized,reshaped,sized,lines:was.labelHeight===now.labelHeight}
}
// A relabelled or resized leaf keeps its place. TALA sizes it as a new one,
// except that an icon shape whose label keeps its lines and whose size is
// automatic keeps its height: ELK may have stretched it for its connectors.
// TALA placed its label outside the box, and the label stays on that side.
function resettle(s,old,object,{sized,lines},linked){
  const box=talaBox(s,object,linked)
  if(!box)return null
  if(s.icon&&s.type!=='image'&&!sized&&lines&&old.labelPosition?.startsWith('OUTSIDE')&&sizeOf(object?.attributes?.height)===null)box.height=old.height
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

// The two boxes each connector's path was drawn between: those an earlier
// arrangement recorded, or the boxes as they are now. Manual positions and
// fitted groups move boxes afterwards, and a path follows from where it was.
export function drawnBetween(diagram,carried){
  const shapes=new Map(diagram.shapes.map(s=>[s.id,s]))
  return new Map(diagram.connections.map(e=>[e.id,carried?.get(e.id)||{src:boxOf(shapes.get(e.src)),dst:boxOf(shapes.get(e.dst))}]))
}
// Connectors whose path no longer fits: an end is not the box the path was drawn to.
export function strayed(diagram,between,inner){
  const shapes=new Map(diagram.shapes.map(s=>[s.id,s])),same=(a,b)=>!a||!b||a.every((value,i)=>value===b[i])
  return new Set(diagram.connections.filter(e=>!inner?.has(e.id)&&
    ['src','dst'].some(side=>!same(between.get(e.id)?.[side],boxOf(shapes.get(e[side]))))).map(e=>e.id))
}

// One board as drawn: shapes where they are, and connectors as the engine or
// an earlier arrangement drew them, before they are routed again.
export function captureBoard({diagram,graph},between){
  const objects=objectsOf({diagram,graph})
  return {
    shapes:Object.fromEntries(diagram.shapes.map((s,i)=>[s.id,{...pick(s,shapeFields),identity:identity(s,objects?.[i])}])),
    edges:Object.fromEntries(diagram.connections.map(e=>[e.id,{id:e.id,src:e.src,dst:e.dst,...pick(e,edgeFields),
      ...between?.has(e.id)?{between:between.get(e.id)}:{}}])),
    groups:Object.fromEntries([...members(diagram.shapes)].map(([id,list])=>[id,list.sort()]))
  }
}
// The base board. The other boards are added under their keys as they are drawn.
export function captureArrangement(compiled,text,between){
  return {...captureBoard(compiled,between),settings:settingsOf(text),boards:{}}
}
export const boardKey=path=>JSON.stringify(path)

// Where a new shape without a position goes, given where every placed shape
// is: below the members of the group it joins, in a row, or to the right of
// the drawing, in a column, as Studio places an inserted block. Each new group
// between the shape and that group leaves room for the group's padding and
// title, which are fitted around it afterwards.
const gap=48,padding=[32,90]
function place(diagram,fresh,added,up,at){
  const shapes=new Map(diagram.shapes.map(s=>[s.id,s])),placed=diagram.shapes.filter(s=>at.has(s.id))
  const extent=list=>list.length?{
    left:Math.min(...list.map(s=>at.get(s.id)[0])),top:Math.min(...list.map(s=>at.get(s.id)[1])),
    right:Math.max(...list.map(s=>at.get(s.id)[0]+s.width)),bottom:Math.max(...list.map(s=>at.get(s.id)[1]+s.height))}:null
  const anchors=new Map()
  for(const id of fresh){
    let anchor=up.get(id),depth=0
    while(anchor&&(added.has(anchor)||!shapes.has(anchor)))anchor=up.get(anchor)
    for(let group=up.get(id);group&&group!==anchor;group=up.get(group))depth++
    if(!anchors.has(anchor))anchors.set(anchor,[])
    anchors.get(anchor).push({id,depth,parent:up.get(id)})
  }
  const all=extent(placed)||{left:0,top:0,right:-gap,bottom:0},result={}
  for(const [anchor,list] of anchors){
    const inside=anchor&&extent(placed.filter(s=>s.id.startsWith(anchor+'.')))
    let x,y,previous
    if(!anchor){x=all.right+64;y=all.top}
    else if(inside){x=inside.left;y=inside.bottom+gap}
    else{const g=shapes.get(anchor);x=g.pos.x+padding[0];y=g.pos.y+padding[1]}
    for(const {id,depth,parent} of list){
      const s=shapes.get(id)
      if(previous&&previous!==parent)anchor?x+=padding[0]*2:y+=padding[1]
      result[id]=[Math.round(x+depth*padding[0]),Math.round(y+depth*padding[1])]
      if(anchor)x+=s.width+gap+depth*padding[0]*2
      else y+=s.height+gap+depth*padding[1]
      previous=parent
    }
  }
  return result
}
// A note placed with a constant `near`, outside whatever the other shapes take.
// The room covers a group's title and padding, a label under a box and a line
// that runs around them.
const beyond=110
function alongEdges(diagram,edged,at,positions){
  const boxes=diagram.shapes.filter(s=>!edged.has(s.id)&&at[s.id]).map(s=>[...at[s.id],s.width,s.height])
  if(!boxes.length)return {}
  const left=Math.min(...boxes.map(b=>b[0])),top=Math.min(...boxes.map(b=>b[1]))
  const right=Math.max(...boxes.map(b=>b[0]+b[2])),bottom=Math.max(...boxes.map(b=>b[1]+b[3])),used={},result={}
  for(const s of diagram.shapes){
    const where=edged.get(s.id)
    if(!where||Object.hasOwn(positions,s.id))continue
    const [row,column]=where.split('-'),sides=row==='center'&&column!=='center'
    const shift=used[where]??0
    used[where]=shift+s.height+24
    const x=column==='left'?sides?left-beyond-s.width:left:column==='right'?sides?right+beyond:right-s.width:(left+right-s.width)/2
    const y=row==='top'?top-beyond-s.height-shift:row==='bottom'?bottom+beyond+shift:(top+bottom-s.height)/2+shift
    result[s.id]=[Math.round(x),Math.round(y)]
  }
  return result
}
// The settings in the source that arrange shapes: directions, grids, `near`
// and whether steps are in swimlanes. A diagram whose settings changed is
// arranged again.
// A note at an edge of the drawing is placed after everything else.
const atEdge=/^(?:top|center|bottom)-(?:left|center|right)$/
const edgeOf=object=>{
  const at=(object?.attributes?.near_key?.path??[]).map(part=>Object.values(part)[0]?.value?.[0]?.string).join('.')
  return atEdge.test(at)?at:null
}
const settingsOf=text=>JSON.stringify([
  ...(String(text).match(/^[ \t]*(?:[\w.\-"]+\.)?(?:direction|grid-rows|grid-columns|grid-gap|vertical-gap|horizontal-gap|near)[ \t]*:.*$/gm)||[]).map(line=>line.trim()).filter(line=>!/(?:^|\.)near\s*:/.test(line)||!atEdge.test(line.slice(line.indexOf(':')+1).trim())),
  ...(/^# @flowchart .*"lanes":\s*\[\s*\{/m.test(text)?['swimlanes']:[])])

// One board of a fresh ELK compile. If one of the candidates fits, returned is
// a function that replaces ELK's geometry with the candidate's in place and
// tells what is left to do: the groups whose contents changed, to be fitted to
// their contents again; a position for every shape that has no manual one,
// where it was drawn or a place for a new shape; the boxes each connector's
// path was drawn between; and the connectors inside a sequence. A board with
// shapes that have no manual position keeps an arrangement only if at least
// half of its shapes are unchanged from it, so another diagram never borrows it.
function planBoard(diagram,objects,candidates,positions,settings){
  const inside=members(diagram.shapes),up=parents(diagram.shapes),linked=new Set(diagram.connections.flatMap(e=>[e.src,e.dst]))
  const ids=new Set(diagram.shapes.map(s=>s.id))
  const edged=new Map(diagram.shapes.map((s,i)=>[s.id,edgeOf(objects[i])]).filter(([,at])=>at))
  // A sequence inside a diagram is one box to the arrangement. D2 arranges
  // its contents, the same in every engine, so they move with the box.
  const sequences=new Set(diagram.shapes.filter((s,i)=>inside.has(s.id)&&(s.sequenceRole==='container'||isSequence(objects[i].attributes))).map(s=>s.id))
  const within=new Map()
  for(const id of sequences)for(const member of inside.get(id))within.set(member,id)
  // Messages and lifelines, which end outside the list of shapes.
  const inner=e=>within.has(e.src)&&(within.get(e.dst)===within.get(e.src)||!ids.has(e.dst))
  for(const candidate of candidates){
    if(!candidate?.shapes)continue
    const earlier=underCurrentIds(candidate,diagram,objects),geometry=new Map(),changed=new Set(),fresh=new Set(),added=new Set(),shift=new Map()
    let leaves=0,unchanged=0,unpinned=false
    const fits=diagram.shapes.every((s,i)=>{
      if(within.has(s.id)||edged.has(s.id))return true
      const old=earlier.shapes[s.id],leaf=!inside.has(s.id)
      const how=old&&change(old.identity,s,objects[i])
      if(sequences.has(s.id)){
        // A new sequence has no place yet. TALA draws the box of a sequence a
        // pixel smaller each way than ELK does, as measured.
        if(!old)return false
        const width=s.width-1,height=s.height-1
        geometry.set(s.id,{pos:structuredClone(old.pos),width,height})
        shift.set(s.id,{x:old.pos.x-s.pos.x,y:old.pos.y-s.pos.y})
        const resized=width!==old.width||height!==old.height
        if(resized||!how.same)changed.add(s.id)
        leaves++
        if(!resized&&how.same)unchanged++
        return true
      }
      // A group is fitted to its members; a new one is fitted from nothing.
      const box=!leaf?old?pick(old,shapeFields):{}:!old?settle(s,linked,objects[i]):
        how.same?pick(old,shapeFields):resettle(s,old,objects[i],how,linked)
      if(!box)return false
      geometry.set(s.id,box)
      if(!old||!how.same)changed.add(s.id)
      if(!old)added.add(s.id)
      if(!leaf)return true
      leaves++
      if(how?.same)unchanged++
      if(!Object.hasOwn(positions,s.id)){
        unpinned=true
        if(!old)fresh.add(s.id)
      }
      return true
    })&&diagram.connections.every(e=>{
      // A new connector is routed between the placed shapes like every other.
      const old=earlier.edges[e.id]
      return inner(e)||!old||old.src===e.src&&old.dst===e.dst
    })
    if(!fits||unpinned&&(candidate.settings!==settings||unchanged*2<leaves||!unchanged))continue
    return ()=>{
      const shapes=new Map(diagram.shapes.map(s=>[s.id,s])),between=new Map(),sequenced=new Set()
      for(const e of diagram.connections){
        if(inner(e))continue
        // ELK drew a new connector between ELK's boxes.
        const old=earlier.edges[e.id],was=side=>old?boxOf(earlier.shapes[e[side]]):boxOf(shapes.get(e[side]))
        between.set(e.id,old?.between||{src:was('src'),dst:was('dst')})
      }
      for(const s of diagram.shapes){
        const by=shift.get(within.get(s.id))
        if(by)s.pos={x:s.pos.x+by.x,y:s.pos.y+by.y}
        else Object.assign(s,geometry.get(s.id))
      }
      for(const e of diagram.connections){
        if(inner(e)){
          const by=shift.get(within.get(e.src))
          e.route=e.route.map(p=>({...p,x:p.x+by.x,y:p.y+by.y}))
          sequenced.add(e.id)
        }else if(earlier.edges[e.id])Object.assign(e,pick(earlier.edges[e.id],edgeFields))
      }
      // Shapes without a manual position stay where they were drawn.
      const at=new Map(),drawn={}
      for(const s of diagram.shapes){
        if(within.has(s.id)||edged.has(s.id)||fresh.has(s.id)||inside.has(s.id)&&!sequences.has(s.id))continue
        const pinned=!sequences.has(s.id)&&positions[s.id]
        at.set(s.id,pinned||[s.pos.x,s.pos.y])
        if(!pinned&&!sequences.has(s.id))drawn[s.id]=[s.pos.x,s.pos.y]
      }
      Object.assign(drawn,place(diagram,fresh,added,up,at))
      if(edged.size)Object.assign(drawn,alongEdges(diagram,edged,{...drawn,...Object.fromEntries(at)},positions))
      // Groups fit their contents again when the contents or a member's size changed.
      const group=id=>inside.has(id)&&!sequences.has(id)&&!within.has(id)
      const stale=new Set([...inside].filter(([id,list])=>group(id)&&JSON.stringify(list.sort())!==JSON.stringify(earlier.groups[id]||[])).map(([id])=>id))
      for(const id of changed)if(!group(id))for(let above=up.get(id);above;above=up.get(above))stale.add(above)
      return {stale,positions:drawn,between,inner:sequenced}
    }
  }
  return null
}

// The board a new scenario or step starts from: a scenario copies its parent,
// and a step the step before it. A layer starts empty.
function sourceOf(boards,{path}){
  const [kind,name]=path.slice(-2),parent=path.slice(0,-2)
  if(kind==='scenarios')return boardKey(parent)
  if(kind!=='steps')return null
  const steps=boards.find(b=>b.key===boardKey(parent)).diagram.steps,i=steps.findIndex(step=>step.name===name)
  return boardKey(i>0?[...parent,'steps',steps[i-1].name]:parent)
}

// `compiled` is a fresh ELK compile of the new source. If every board of it
// can be drawn on a candidate, the candidates' geometry replaces ELK's in
// place. Returned is what the base board still needs (see planBoard), and the
// same for each other board under `boards`. Manual positions are the base's.
export function keepArrangement(compiled,candidates,positions,text){
  const boards=boardsOf(compiled.diagram,compiled.graph),settings=settingsOf(text),plans=[]
  const earlier=key=>candidates.flatMap(candidate=>{
    const board=key==='[]'?candidate:candidate?.boards?.[key]
    return board?.shapes?[{...board,settings:candidate.settings}]:[]
  })
  for(const [i,board] of boards.entries()){
    const objects=objectsOf(board)
    if(!objects)return null
    // D2 arranges a sequence by its own rules: ELK's drawing is TALA's.
    if(isSequence(board.graph.root?.attributes)){
      plans.push(()=>({stale:new Set(),positions:{},between:new Map(),inner:new Set()}))
      continue
    }
    const own=earlier(board.key),from=!own.length&&i?sourceOf(boards,board):null
    const plan=planBoard(board.diagram,objects,from?earlier(from):own,i?{}:positions,settings)
    if(!plan)return null
    plans.push(plan)
  }
  const [base,...others]=plans.map(plan=>plan())
  return {...base,boards:new Map(others.map((result,i)=>[boards[i+1].diagram,result]))}
}

// The newest arrangements Studio drew, most recent first, each with the file
// it was drawn for. Only that file's arrangements are offered for its next
// edit, so a diagram is arranged by TALA the first time it is shown. A preview
// result carries its arrangement for the cache; the editor never receives it,
// only `kept` when the drawing was made on an earlier arrangement.
export function arrangementLog(size=8){
  const list=[]
  return {
    note(key,arrangement,name){
      if(!arrangement)return
      const i=list.findIndex(item=>item.key===key)
      if(i>=0)list.splice(i,1)
      list.unshift({key,arrangement,name})
      list.length=Math.min(list.length,size)
    },
    candidates(name){return list.filter(item=>item.name===name).map(item=>item.arrangement)}
  }
}
export function withoutArrangement(result){
  if(result&&typeof result==='object'){
    if(result.arrangement?.reused)result.kept=true
    delete result.arrangement
  }
  return result
}
