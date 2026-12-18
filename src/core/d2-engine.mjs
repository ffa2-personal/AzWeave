import {D2} from '@d2lang/d2'
import {canvasState,d2Fragments} from './canvas-source.mjs'
import {layoutOf,pins,routingOf} from './d2-source.mjs'
import {route,readPorts} from './routing.mjs'
import {routeConnectors,routingInput} from './connector-router.mjs'
import {moveD2,remapPorts,groupKey} from './group-source.mjs'
import {compileAzWeave,modelSignature} from './azweave.mjs'
import {layoutOptions} from './layout-options.mjs'

let engine,queue=Promise.resolve()
export async function disposeD2(){
  await queue
  await engine?.dispose()
  engine=undefined
}
export function runD2(request){
  const job=queue.then(()=>compile(request))
  queue=job.catch(()=>{})
  return job
}
async function compile({text,format=false,check=false,move,sourceFormat='d2',includeD2=false,compare=false,previewLayout}){
  if(typeof text!=='string')throw Error('D2 source is required.')
  const semantic=sourceFormat==='azweave'
  const compiled=semantic?compileAzWeave(text):null
  const d2=compiled?.text??text
  const extra=semantic?{model:compiled.model,warnings:compiled.warnings}:{}
  if(semantic&&(!check||includeD2))extra.compiledD2=d2
  engine??=new D2()
  try{
    if(format){
      const result=await engine.format(text)
      if(semantic){
        const formatted=compileAzWeave(result)
        if(modelSignature(formatted.model)!==modelSignature(compiled.model))
          throw Error('Formatting would change semantic properties. Format manually in Code.')
        await engine.compile(formatted.text,{layout:layoutOf(text)})
      }
      return {text:result}
    }
    const layout=previewLayout==='elk'?'elk':layoutOf(text)
    const {diagram,renderOptions,graph}=await engine.compile(d2,{layout,pad:32})
    if(semantic&&(!check||move||compare))remapRanges(graph.ast,compiled.mapOffset)
    if(move){
      if(move.target&&!groupKey.test(move.target))throw Error('Invalid target group.')
      const {code,to}=moveD2(text,graph.ast,diagram.shapes,move.ids,move.target,move.rename)
      const {diagram:updated}=await engine.compile(semantic?compileAzWeave(code).text:code,{layout,pad:32})
      const expected=new Set(diagram.shapes.map(s=>to(s.id)))
      if(updated.shapes.length!==expected.size||updated.shapes.some(s=>!expected.has(s.id))||
        updated.connections.length!==diagram.connections.length)throw Error(`This ${move.rename===undefined?'move':'rename'} would change other nodes. Edit the source in Code.`)
      return {text:remapPorts(code,diagram.connections,updated.connections,to)}
    }
    const positions=pins(text)
    const nodes=new Map(diagram.shapes.map(s=>[s.id,s]))
    const children=new Map()
    for(const node of nodes.values()){
      // Dots inside quoted key segments do not introduce an ancestor.
      let end=node.id.lastIndexOf('.')
      while(end>0&&!nodes.has(node.id.slice(0,end)))end=node.id.lastIndexOf('.',end-1)
      if(end>0){
        const parent=node.id.slice(0,end)
        if(!children.has(parent))children.set(parent,[])
        children.get(parent).push(node)
      }
    }
    const moved=new Set(),{sizes}=canvasState(text)
    for(const node of nodes.values()){
      if(!Object.hasOwn(positions,node.id)||children.has(node.id))continue
      const [x,y]=positions[node.id]
      if(x!==node.pos.x||y!==node.pos.y)moved.add(node.id)
      node.pos={x,y}
    }
    for(const [id,items] of [...children].sort(([a],[b])=>b.length-a.length)){
      if(!items.some(s=>moved.has(s.id))&&!sizes.has(id))continue
      const group=nodes.get(id)
      const x=Math.min(...items.map(s=>s.pos.x))-32
      const y=Math.min(...items.map(s=>s.pos.y))-(group.icon?90:60)
      const [width,height]=sizes.get(id)||[0,0]
      group.width=Math.max(width,group.labelWidth+52,...items.map(s=>s.pos.x+s.width+32-x))
      group.height=Math.max(height,...items.map(s=>s.pos.y+s.height+32-y))
      group.pos={x,y}
      moved.add(id)
    }
    const ports=readPorts(text),manual=Object.keys(positions).length>0
    const sequence=graph.root.attributes?.shape?.value?.startsWith('sequence')
    // The clear router owns every path and caption; boxes stay where they are.
    const clear=routingOf(text,semantic)==='clear'&&!check&&!sequence
    const routing=clear?routeBoard(diagram,ports):null
    if(routing)extra.routing=routing
    // Asked for, but this board is one only D2 can draw.
    else if(clear)extra.unroutable=true
    const stay=new Set(routing?[...routing.unrouted,...routing.left]:[])
    const obstacles=diagram.shapes.filter(s=>!children.has(s.id))
    for(const edge of diagram.connections){
      const a=nodes.get(edge.src),b=nodes.get(edge.dst)
      // With no clear path, a moved box still needs a line that reaches it.
      if(!a||!b||(routing?!manual||!stay.has(edge.id):!manual&&!ports.has(edge.id)))continue
      edge.borderRadius=Math.min(edge.borderRadius||0,4)
      if(a===b){
        const x=a.pos.x+a.width,y=a.pos.y+a.height/2
        edge.route=[{x,y},{x:x+32,y},{x:x+32,y:y-16},{x,y:y-16}]
      }else edge.route=route(a,b,obstacles,ports.get(edge.id))
    }
    const shapes=diagram.shapes.map(({id,pos,width,height,type,label,language,icon})=>({
      id,pos,width,height,type,label,language,group:children.has(id),
      icon:icon?(icon.Scheme==='data'?'embedded':`${icon.Scheme}:${icon.Opaque}`):undefined
    }))
    const edges=diagram.connections.map(({id,src,dst,label,srcArrow,dstArrow})=>({id,src,dst,label,srcArrow,dstArrow}))
    if(compare){
      if(sequence||['layers','scenarios','steps'].some(key=>diagram[key]?.length))
        throw Error('Compare layouts on a single architecture diagram without boards or sequences.')
      if(canvasState(text).locks.size)throw Error('Unlock fixed nodes before comparing automatic layouts.')
      extra.comparison=layoutOptions(text,graph.ast,diagram,graph.root.attributes?.direction?.value||'down')
    }
    if(check)return {...extra,layout,shapes,edges,direction:graph.root.attributes?.direction?.value||'down',sequence,
      boards:['layers','scenarios','steps'].flatMap(kind=>(diagram[kind]||[]).map(b=>({kind,name:b.name})))}
    const boards=[]
    // A scenario or step starts from its parent's shapes and connectors, so
    // a fixed side still names the same connector there. A layer starts
    // empty: the same ID in it is another connector.
    const none=new Map()
    async function collect(parent,path,fixed){
      for(const kind of ['layers','scenarios','steps']){
        for(const child of parent[kind]||[]){
          const keys=[...path,kind,child.name],own=kind==='layers'?none:fixed
          const routed=clear?routeBoard(child,own):null
          if(child.shapes.length)boards.push({key:JSON.stringify(keys),title:keys.filter((_,i)=>i%2).join(' / '),
            kind:kind.slice(0,-1),svg:await engine.render(child,renderOptions),
            ...(routed?{unrouted:routed.unrouted,left:routed.left}:{})})
          await collect(child,keys,own)
        }
      }
    }
    await collect(diagram,[],ports)
    const fragments=d2Fragments(text,graph.ast,shapes)
    return {...extra,layout,shapes,edges,boards,sequence,fragments,svg:await engine.render(diagram,renderOptions)}
  }catch(error){
    let message=error.message
    try{message=JSON.parse(message).map(e=>e.errmsg).join('\n')}catch{}
    throw Error(message)
  }
}

// D2 centres an UNLOCKED_MIDDLE caption at labelPercentage of the route's
// length, so the router's choice of place is drawn exactly. A connector with
// no clear path keeps the layout engine's route. left: the connectors D2
// draws itself, to a table row or class member.
function routeBoard(board,ports){
  const input=routingInput(board)
  // A sequence diagram is D2's to draw.
  if(!input)return null
  const {routes,unrouted,work=0,spent=false}=routeConnectors({...input,ports})
  for(const edge of board.connections){
    const route=routes.get(edge.id)
    if(!route)continue
    edge.route=route.points
    edge.isCurve=false
    // Tracks are at least 12 apart, so a crossing stays clear of a rounded bend.
    edge.borderRadius=Math.min(edge.borderRadius||0,6)
    if(!route.caption)continue
    edge.labelPosition='UNLOCKED_MIDDLE'
    edge.labelPercentage=route.caption.percentage
  }
  return {engine:'clear',unrouted,left:input.left,work,spent,boxes:input.boxes,walls:input.walls,edges:input.edges.map(e=>{
    const route=routes.get(e.id),{x,y,width,height}=route?.caption||{}
    return {...e,route:route?.points,box:route?.caption?{x,y,width,height}:undefined}
  })}
}

// Structural edits slice the author's source, not the transient D2 projection.
function remapRanges(node,mapOffset){
  if(!node||typeof node!=='object')return
  if(typeof node.range==='string')node.range=node.range.replace(/:(\d+)(-\d+:\d+:)(\d+)$/,
    (_,start,mid,end)=>`:${mapOffset(+start)}${mid}${mapOffset(+end)}`)
  for(const child of Object.values(node))remapRanges(child,mapOffset)
}
