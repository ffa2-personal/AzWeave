// A TALA arrangement is the geometry TALA gave each shape and connector before
// manual positions are applied. TALA is slow and places labels by the whole
// arrangement, so no other engine can stand in for it.
//
// Once every shape has a manual position, TALA's placement is discarded
// anyway, and every connector is routed again between the pinned shapes. An
// edit that moves shapes, adds a block, a service or a connection, or removes
// something can then be drawn on the previous arrangement: ELK reads the new
// source quickly, every shape and connector that is unchanged takes back its
// TALA geometry, and a new shape takes the size TALA gives it. A move draws
// exactly what a new TALA layout would. Anything else arranges again.
import {personSize} from './person-size.mjs'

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
const labelGap=5
function settle(s,linked){
  if(['person','sql_table','class'].includes(s.type))return null
  if(s.type==='image')return s.labelPosition==='OUTSIDE_BOTTOM_CENTER'?{iconPosition:''}:null
  if(!s.icon)return String(s.labelPosition||'').startsWith('OUTSIDE')?null:{}
  if(linked.has(s.id)||s.labelPosition!=='INSIDE_TOP_CENTER'||!s.label)return null
  return {height:s.height-s.labelHeight-labelGap,labelPosition:'OUTSIDE_BOTTOM_CENTER'}
}

export function captureArrangement(compiled){
  const {diagram}=compiled,objects=objectsOf(compiled)
  return {
    shapes:Object.fromEntries(diagram.shapes.map((s,i)=>[s.id,{...pick(s,shapeFields),identity:identity(s,objects?.[i])}])),
    edges:Object.fromEntries(diagram.connections.map(e=>[e.id,{src:e.src,dst:e.dst,...pick(e,edgeFields)}])),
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
  const inside=members(diagram.shapes),linked=new Set(diagram.connections.flatMap(e=>[e.src,e.dst]))
  for(const candidate of candidates){
    if(!candidate?.shapes)continue
    const fits=diagram.shapes.every((s,i)=>{
      const old=candidate.shapes[s.id],leaf=!inside.has(s.id)
      // TALA's placement shows only where a shape has no manual position.
      if(leaf&&!Object.hasOwn(positions,s.id))return false
      if(old)return old.identity===identity(s,objects[i])
      return leaf&&!!settle(s,linked)
    })&&diagram.connections.every(e=>{
      // A new connector is routed between the pinned shapes like every other.
      const old=candidate.edges[e.id]
      return !old||old.src===e.src&&old.dst===e.dst
    })
    if(!fits)continue
    for(const s of diagram.shapes){
      const old=candidate.shapes[s.id]
      Object.assign(s,old?pick(old,shapeFields):settle(s,linked))
    }
    for(const e of diagram.connections)if(candidate.edges[e.id])Object.assign(e,pick(candidate.edges[e.id],edgeFields))
    const stale=new Set([...inside].filter(([id,list])=>JSON.stringify(list.sort())!==JSON.stringify(candidate.groups[id]||[])).map(([id])=>id))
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
