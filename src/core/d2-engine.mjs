import {replaceNodeLabel,verifyLabel} from './node-label.mjs'
import {layoutLanes,renderLanes} from './swimlanes.mjs'
import {D2} from '@d2lang/d2'
import {canvasState,d2Fragments} from './canvas-source.mjs'
import {isSequence,layoutOf,pins,routingOf} from './d2-source.mjs'
import {route,readPorts} from './routing.mjs'
import {fileBudget} from './connector-router.mjs'
import {routeBoard,boardInventory} from './board.mjs'
import {moveD2,remapPorts,groupKey} from './group-source.mjs'
import {explainSvg} from './explanation-svg.mjs'
import {blockInventory,blockType,remapExplanations} from './content-blocks.mjs'
import {remapViews} from './named-views.mjs'
import {compileAzWeave,modelSignature} from './azweave.mjs'
import {mapTarget,targetEdits} from './azweave-records.mjs'
import {connectionPairs} from './traceability.mjs'
import {layoutOptions} from './layout-options.mjs'
import {baseReferences} from './references.mjs'
import {linkWarnings} from './links.mjs'
import {smallText} from './legibility.mjs'
import {sizePeople,sizePeopleOnce} from './person-size.mjs'
import {deprecations} from './d2-deprecations.mjs'
import {boardKey,captureArrangement,captureBoard,drawnBetween,keepArrangement,strayed,talaSizes} from './arrangement.mjs'

// Each D2 instance has its own WASM worker. A check (or the two sides of a
// comparison) must never sit in front of the next editor render.
function compiler(){
  let engine,queue=Promise.resolve()
  return {
    run(request){
      const job=queue.then(()=>compile(engine??=new D2(),request))
      queue=job.then(()=>{},()=>{})
      return job
    },
    async dispose(){
      await queue
      await engine?.dispose()
      engine=undefined
    }
  }
}
const drawing=compiler(),checking=compiler()
export const runD2=drawing.run
export async function disposeD2(){
  await Promise.all([drawing.dispose(),checking.dispose()])
  inventories.length=0
}

// Keep just the two sides of a comparison, keyed by exact source and language.
// Only compiler output is shared. Expectations, links, review and evidence are
// evaluated afresh, and each consumer can safely annotate its own copy.
const inventories=[]
function remember(text,sourceFormat,layout,job){
  const entry={text,sourceFormat,layout,job}
  inventories.unshift(entry)
  if(inventories.length>2)inventories.pop()
  job.catch(()=>{
    const i=inventories.indexOf(entry)
    if(i>=0)inventories.splice(i,1)
  })
}

// Called with a freshly rendered preview, before adding transient notices.
// Disk previews and client-provided objects are never inputs to a review.
export function rememberPreview({text,sourceFormat='d2'},result){
  const {layout,shapes,edges,sequence,direction,boardIndex:boards,model,warnings,compiledD2}=result
  const inventory={layout,shapes,edges,sequence,direction,boards,warnings}
  if(model)Object.assign(inventory,{model,compiledD2})
  remember(text,sourceFormat,layout,Promise.resolve(structuredClone(inventory)))
}

export async function inspectD2(text,sourceFormat,architecture){
  const layout=layoutOf(text)
  // An unpinned semantic review only consumes topology, and a topology check
  // reads no positions at all. Manual overlap hints and tools returning
  // actual positions require the selected engine.
  const fast=architecture&&layout==='tala'&&(architecture==='topology'||!Object.keys(pins(text)).length)
  const hit=inventories.find(item=>item.text===text&&item.sourceFormat===sourceFormat&&
    (item.layout===layout||fast&&item.layout==='elk'))
  if(hit)return structuredClone(await hit.job)
  const request={text,sourceFormat,check:true,includeD2:true}
  // Some D2 constructs are layout-specific. Let the selected compiler decide
  // if the fast layout cannot handle them.
  const job=fast?checking.run({...request,previewLayout:'elk'}).catch(()=>checking.run(request)):checking.run(request)
  remember(text,sourceFormat,fast?'elk':layout,job)
  return structuredClone(await job)
}
// baseOnly: the caller shows the base board alone, so no other board is routed or drawn.
// routingBudget: the router's search steps for the whole file.
// arrangement: also return the TALA arrangement the drawing was made from.
// candidates: earlier TALA arrangements to draw a fully pinned edit on.
// keepOnly: with candidates, return positions: null instead of arranging again when none fits.
// talaSizes: with previewLayout 'elk' on a TALA diagram, give each leaf TALA's box.
async function compile(engine,{text,format=false,check=false,move,nodeLabel,sourceFormat='d2',includeD2=false,compare=false,previewLayout,baseOnly=false,routingBudget=fileBudget,includeMembers=false,boardDetails=false,arrangement=false,candidates,keepOnly=false,talaSizes:asTala=false}){
  if(typeof text!=='string')throw Error('D2 source is required.')
  const semantic=sourceFormat==='azweave'
  const compiled=semantic?compileAzWeave(text):null
  const d2=compiled?.text??text
  const extra=semantic?{model:compiled.model,warnings:compiled.warnings}:{warnings:[]}
  if(semantic&&(!check||includeD2))extra.compiledD2=d2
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
    // A move or rename reads keys and connections, never where shapes are.
    const layout=previewLayout==='elk'||move?'elk':layoutOf(text)
    // An edit can keep an earlier TALA arrangement; see arrangement.mjs.
    let kept=null,quick=null,rows=null
    if(layout==='tala'&&candidates?.length&&!check&&!nodeLabel&&!move&&!compare){
      quick=await engine.compile(d2,{layout:'elk',pad:32}).catch(()=>null)
      // Read the rows connectors join before their paths are replaced.
      rows=quick&&memberPathsOf(quick)
      kept=quick&&keepArrangement(quick,candidates,pins(text),text)
    }
    // Drawn on the earlier arrangement or not at all: never start another.
    if(keepOnly&&!kept)return {positions:null}
    if(keepOnly)extra.positions=kept.positions
    // TALA is slow, so it arranges a diagram with people once. Edits work on
    // the author's own text.
    const once=!kept&&layout==='tala'&&!nodeLabel&&!move?await sizePeopleOnce(engine,d2,{layout,pad:32}):null
    const first=kept?quick:once&&once!=='plain'?once:await engine.compile(d2,{layout,pad:32})
    let {diagram,renderOptions,graph}=first
    if(semantic&&(!check||move||compare||nodeLabel))remapRanges(graph.ast,compiled.mapOffset)
    if(nodeLabel){
      const code=replaceNodeLabel(text,graph.ast,diagram.shapes.find(n=>n.id===nodeLabel.id),nodeLabel)
      const revised=semantic?compileAzWeave(code):null
      if(semantic&&modelSignature(revised.model)!==modelSignature(compiled.model))
        throw Error('The label would change the architecture model.')
      const {diagram:updated}=await engine.compile(revised?.text??code,{layout,pad:32})
      return {text:code,label:verifyLabel(diagram,updated,nodeLabel)}
    }
    if(move){
      if(move.target&&!groupKey.test(move.target))throw Error('Invalid target group.')
      const targets=compiled?.declarations.targets
      const {code,to}=moveD2(text,graph.ast,diagram.shapes,move.ids,move.target,move.rename,
        targets?.length?remap=>targetEdits(text,targets,remap):undefined)
      const revised=semantic?compileAzWeave(code):null
      if(targets?.length){
        const expected=targets.map(({on})=>mapTarget(on,to))
        const actual=revised.declarations.targets.map(({on})=>on)
        if(JSON.stringify(expected)!==JSON.stringify(actual))throw Error('Could not preserve decision and question targets. Edit the source in Code.')
      }
      const {diagram:updated}=await engine.compile(revised?.text??code,{layout,pad:32})
      const expected=new Set(diagram.shapes.map(s=>to(s.id)))
      if(updated.shapes.length!==expected.size||updated.shapes.some(s=>!expected.has(s.id))||
        updated.connections.length!==diagram.connections.length)throw Error(`This ${move.rename===undefined?'move':'rename'} would change other nodes. Edit the source in Code.`)
      const nodeMoves=diagram.shapes.map(({id})=>({from:id,to:to(id)})).filter(move=>move.from!==move.to)
      return {text:remapExplanations(remapViews(remapPorts(code,diagram.connections,updated.connections,to),to),to),nodeMoves}
    }
    if(!once&&!kept)({diagram,renderOptions,graph}=await sizePeople(engine,d2,{layout,pad:32},first))
    if(asTala&&layout==='elk'&&layoutOf(text)==='tala')talaSizes({diagram,graph})
    extra.warnings.push(...linkWarnings(diagram,graph.ast),...await deprecations(engine,d2,!semantic))
    // Shapes without a manual position stay where a kept arrangement drew them.
    const positions={...kept?.positions,...pins(text)}
    const nodes=new Map(diagram.shapes.map(s=>[s.id,s]))
    const memberPaths=kept?rows:memberPathsOf({diagram,graph})
    const sequence=isSequence(graph.root.attributes)
    if(semantic){
      for(const {id} of [...compiled.model.services,...compiled.model.boundaries]){
        if(!nodes.has(id))extra.warnings.push({code:'unmatched-node',id,
          message:`No base shape matches "${id}". Check the dotted path, scope and D2 overrides.`})
      }
      // D2 draws each lifeline to a synthetic endpoint outside the participant list.
      const drawn=sequence?diagram.connections.filter(e=>nodes.has(e.dst)):diagram.connections.slice()
      if(!sequence)for(const [i,paths] of memberPaths)drawn[i]={...drawn[i],...paths}
      for(const [key,{matched,found}] of connectionPairs(drawn,compiled.model.connections)){
        if(matched)continue
        const named=found.find(f=>f.connection.operation)
        if(named)throw Error(`Cannot resolve operation "${named.connection.operation}" to a unique rendered connection. Check overrides and wildcards.`)
        const id=JSON.parse(key).join(' -> ')
        extra.warnings.push({code:'unmatched-connection',id,
          message:`Drawn and declared connections for ${id} differ. Check scopes, wildcards and overrides; declare each base connection explicitly.`})
      }
    }
    const children=childrenOf(nodes)
    const direction=graph.root.attributes?.direction?.value||'down'
    const lanes=layoutLanes(graph.ast,diagram,nodes,direction,children)
    // The boxes each connector's path was drawn between, before any box moves.
    const between=drawnBetween(diagram,kept?.between)
    const {sizes}=canvasState(text),original=new Map()
    const moved=lanes?new Set():place(nodes,children,positions,original)
    fitGroups(nodes,children,moved,id=>sizes.has(id)||kept?.stale.has(id),sizes)
    // The arrangement as drawn, before connectors are routed between the shapes.
    if(arrangement&&layout==='tala')extra.arrangement={...captureArrangement({diagram,graph},text,between),...kept?{reused:true}:{}}
    // Every connector is routed again once a shape has a manual position. On
    // a kept arrangement without one, only those whose ends changed are.
    const ports=readPorts(text),manual=!!lanes||Object.keys(pins(text)).length>0
    const stray=kept&&!manual?strayed(diagram,between,kept.inner):null
    // A path follows its shape from where the path was drawn.
    const origin=carried=>(edge,side,node)=>{
      const box=carried?.get(edge.id)?.[side]
      return box&&original.has(node.id)?{x:box[0],y:box[1]}:original.get(node.id)
    }
    // The clear router owns every path and caption; boxes stay where they are.
    const clear=(!!lanes||routingOf(text,semantic)==='clear')&&!check&&!sequence
    // One budget of search steps for the whole file, the base board first.
    // The base board may take half of it when there are others; each of
    // those then takes an equal share of what is left when its turn comes.
    const others=board=>['layers','scenarios','steps'].reduce((sum,kind)=>sum+(board[kind]||[]).reduce((n,child)=>n+1+others(child),0),0)
    // Keep the base drawing identical for the editor and base-only MCP calls.
    const count=clear||baseOnly?others(diagram):0
    const budget={left:Number.isSafeInteger(routingBudget)?Math.max(0,Math.min(fileBudget,routingBudget)):fileBudget,boards:count}
    const base=clear?routeBoard(diagram,ports,budget,null,count?budget.left/2:budget.left):null
    const routing=base?.report
    if(manual||ports.size||stray?.size)applyFallback(diagram,ports,base,nodes,diagram.shapes.filter(s=>!children.has(s.id)),manual,origin(kept?.between),stray)
    if(routing)extra.routing={engine:'clear',...routing,boxes:base.input.boxes,walls:base.input.walls,
      edges:base.input.edges.map(e=>{
        const route=base.routes.get(e.id),{x,y,width,height}=route?.caption||{}
        return {...e,route:route?.points,box:route?.caption?{x,y,width,height}:undefined}
      })}
    // Asked for, but this board is one only D2 can draw.
    else if(clear)extra.unroutable=true
    const {shapes,edges}=boardInventory(diagram,children)
    for(const [i,paths] of memberPaths)Object.assign(edges[i],paths)
    if(includeMembers)for(const shape of shapes){
      const node=nodes.get(shape.id)
      if(node.columns)shape.members=node.columns.map(c=>({name:c.name.label,type:c.type.label,constraint:c.constraint?.join(',')||''}))
      if(node.type==='class')shape.members=[...node.fields||[],...node.methods||[]].map(m=>({
        name:m.name,type:m.type??m.return,visibility:m.visibility
      }))
    }
    if(compare){
      if(sequence||['layers','scenarios','steps'].some(key=>diagram[key]?.length))
        throw Error('Compare layouts on a single architecture diagram without boards or sequences.')
      if(canvasState(text).locks.size)throw Error('Unlock fixed nodes before comparing automatic layouts.')
      extra.comparison=layoutOptions(text,graph.ast,diagram,graph.root.attributes?.direction?.value||'down')
    }
    const boardIndex=['layers','scenarios','steps'].flatMap(kind=>(diagram[kind]||[]).map(b=>({kind,name:b.name})))
    if(check)return {...extra,layout,shapes,edges,direction,sequence,boards:boardIndex}
    const content=sequence?{}:blockInventory(text,shapes,extra.model)
    const boards=[]
    // A scenario or step starts from its parent's shapes and connectors, so
    // a fixed side still names the same connector there. A layer starts
    // empty: the same ID in it is another connector.
    const none=new Map()
    async function collect(parent,path,fixed,above,inherited,source){
      for(const kind of ['layers','scenarios','steps']){
        for(const child of parent[kind]||[]){
          const keys=[...path,kind,child.name],own=kind==='layers'?none:fixed
          const root=source[kind]?.find(b=>b.name===child.name)
          // A board drawn on an earlier arrangement: new shapes take their
          // places, changed groups fit their contents, and the connectors
          // whose ends changed are routed again.
          const plan=kept?.boards.get(child),nodes=new Map(child.shapes.map(s=>[s.id,s])),groups=plan&&childrenOf(nodes)
          const between=drawnBetween(child,plan?.between)
          if(plan)fitGroups(nodes,groups,place(nodes,groups,plan.positions),id=>plan.stale.has(id))
          if(extra.arrangement)extra.arrangement.boards[boardKey(keys)]=captureBoard({diagram:child,graph:root},between)
          const stray=plan?strayed(child,between,plan.inner):null
          // A scenario or step also keeps the lines its parent drew, where nothing near them changed.
          const routed=clear?routeBoard(child,own,budget,kind==='layers'?null:above,budget.left/budget.boards):null
          if(clear)budget.boards--
          const fixedSides=routed&&own.size&&routed.report.unrouted.some(id=>own.has(id))
          if(fixedSides||stray?.size){
            const obstacles=routed?routed.input.boxes.filter(b=>!b.group).map(b=>nodes.get(b.id)):child.shapes.filter(s=>!groups.has(s.id))
            const drawnAt=(edge,side)=>{
              const box=between.get(edge.id)?.[side]
              return box&&{x:box[0],y:box[1]}
            }
            applyFallback(child,fixedSides?own:new Map([...own].filter(([id])=>stray.has(id))),routed,nodes,obstacles,false,drawnAt,stray)
          }
          let links=[]
          if(kind!=='layers'&&inherited?.length){
            const nodes=new Map(boardInventory(child).shapes.map(s=>[s.id,s]))
            links=inherited.filter(({from,to,broken})=>!broken&&blockType(nodes.get(from))&&nodes.has(to))
          }
          if(child.shapes.length){
            const svg=explainSvg(await engine.render(child,renderOptions),child.shapes,links),small=smallText(svg,child)
            boards.push({key:JSON.stringify(keys),title:keys.filter((_,i)=>i%2).join(' / '),
            ...(boardDetails?{nodes:child.shapes.map(({id,label})=>({id,label})),links:child.connections.map(e=>e.id),
              ...(boardDetails==='inventory'?{...boardInventory(child),direction:root?.root?.attributes?.direction?.value||'down',
                sequence:isSequence(root?.root?.attributes)}:{})}:{}),
              kind:kind.slice(0,-1),svg,...(small?{small}:{}),...routed?.report})
          }
          await collect(child,keys,own,routed,links,root||{})
        }
      }
    }
    if(!baseOnly)await collect(diagram,[],ports,base,content.explanations,graph)
    else if(count)extra.skippedBoards=count
    const fragments=d2Fragments(text,graph.ast,shapes)
    extra.baseRefs=baseReferences(graph.ast,nodes)
    // Layout engines also move names out of a box. Only the author's own
    // label.near and icon.near leave an attribute on the graph object.
    const objects=graph.objects||[],aligned=objects.length===diagram.shapes.length
    extra.placedLabels=diagram.shapes.filter((s,i)=>!aligned||
      objects[i].attributes?.labelPosition||objects[i].attributes?.iconPosition).map(s=>s.id)
    extra.markdownEdges=diagram.connections.filter(e=>e.language==='markdown').map(e=>e.id)
    const svg=explainSvg(renderLanes(await engine.render(diagram,renderOptions),lanes),shapes,content.explanations)
    return {...extra,layout,shapes,edges,boards,boardIndex,direction,sequence,fragments,svg,content}
  }catch(error){
    let message=error.message
    try{message=JSON.parse(message).map(e=>e.errmsg).join('\n')}catch{}
    const scope=compiled?.warnings.find(w=>w.code==='unsupported-scope')
    if(scope)message+=`\n${scope.message}`
    throw Error(message)
  }
}

// The renderer collapses column endpoints to the parent table. Retain the
// actual row selected by the compiler without changing shape IDs.
function memberPathsOf({diagram,graph}){
  const memberPaths=new Map()
  if(!diagram.shapes.some(node=>node.columns?.length))return memberPaths
  const nodes=new Map(diagram.shapes.map(s=>[s.id,s]))
  for(const [i,edge] of diagram.connections.entries()){
    const raw=graph.edges?.[i]
    if(!raw?.route?.length||raw.index!==Number(edge.id.match(/\[(\d+)\]$/)?.[1])||
      raw.route[0].x!==edge.route?.[0]?.x||raw.route[0].y!==edge.route?.[0]?.y)continue
    const paths={}
    for(const side of ['src','dst']){
      const column=nodes.get(edge[side])?.columns?.[raw[side+'TableColumnIndex']]
      if(column)paths[side+'Member']=column.name.label
    }
    if(paths.srcMember||paths.dstMember)memberPaths.set(i,paths)
  }
  return memberPaths
}

// Each group's members. Dots inside quoted key segments do not introduce an ancestor.
function childrenOf(nodes){
  const children=new Map()
  for(const node of nodes.values()){
    let end=node.id.lastIndexOf('.')
    while(end>0&&!nodes.has(node.id.slice(0,end)))end=node.id.lastIndexOf('.',end-1)
    if(end>0){
      const parent=node.id.slice(0,end)
      if(!children.has(parent))children.set(parent,[])
      children.get(parent).push(node)
    }
  }
  return children
}
// Put each shape that is not a group at its position. Returns those that moved.
function place(nodes,children,positions,original){
  const moved=new Set()
  for(const node of nodes.values()){
    if(!Object.hasOwn(positions,node.id)||children.has(node.id))continue
    const [x,y]=positions[node.id]
    if(x!==node.pos.x||y!==node.pos.y)moved.add(node.id)
    original?.set(node.id,node.pos)
    node.pos={x,y}
  }
  return moved
}
// Fit a group to its members again when one of them moved or `stale` says so.
function fitGroups(nodes,children,moved,stale,sizes=new Map()){
  for(const [id,items] of [...children].sort(([a],[b])=>b.length-a.length)){
    if(!items.some(s=>moved.has(s.id))&&!stale(id))continue
    const group=nodes.get(id)
    const x=Math.min(...items.map(s=>s.pos.x))-32
    const y=Math.min(...items.map(s=>s.pos.y))-(group.icon?90:60)
    const [width,height]=sizes.get(id)||[0,0]
    group.width=Math.max(width,group.labelWidth+52,...items.map(s=>s.pos.x+s.width+32-x))
    group.height=Math.max(height,...items.map(s=>s.pos.y+s.height+32-y))
    group.pos={x,y}
    moved.add(id)
  }
}

// D2's automatic routes predate manual positions and fixed sides. Apply the
// same fallback to an inherited connector when its step runs out of room, and
// to the connectors in `stray`, whose ends changed on a kept arrangement.
// `origin` tells where a shape was when a connector's path was drawn.
function applyFallback(board,ports,routed,nodes,obstacles,manual,origin,stray){
  const managed=new Set(routed?.report.left)
  for(const edge of board.connections){
    if(routed?.routes.has(edge.id)||(!manual&&!ports.has(edge.id)&&!stray?.has(edge.id)))continue
    let a=nodes.get(edge.src),b=nodes.get(edge.dst)
    if(!a||!b)continue
    if(managed.has(edge.id)){
      // Preserve D2's row and member anchors. A common translation keeps
      // every bend; a relative move needs a new path between those anchors.
      const shift=(node,side)=>{
        const pos=origin?.(edge,side,node)??node.pos
        return {x:node.pos.x-pos.x,y:node.pos.y-pos.y}
      }
      const u=shift(a,'src'),v=shift(b,'dst')
      const plus=(p,d)=>({x:p.x+d.x,y:p.y+d.y})
      if(u.x===v.x&&u.y===v.y){
        if(u.x||u.y)edge.route=edge.route.map(p=>plus(p,u))
        continue
      }
      a={...a,anchor:plus(edge.route[0],u)}
      b={...b,anchor:plus(edge.route.at(-1),v)}
    }
    edge.borderRadius=Math.min(edge.borderRadius||0,4)
    // Dagre's cubic flag is invalid for an orthogonal polyline.
    edge.isCurve=false
    if(a===b){
      const x=a.pos.x+a.width,y=a.pos.y+a.height/2
      edge.route=[{x,y},{x:x+32,y},{x:x+32,y:y-16},{x,y:y-16}]
    }else edge.route=route(a,b,obstacles,ports.get(edge.id),routed?.spend)
  }
}

// Structural edits slice the author's source, not the transient D2 projection.
function remapRanges(node,mapOffset){
  if(!node||typeof node!=='object')return
  if(typeof node.range==='string')node.range=node.range.replace(/:(\d+)(-\d+:\d+:)(\d+)$/,
    (_,start,mid,end)=>`:${mapOffset(+start)}${mid}${mapOffset(+end)}`)
  for(const child of Object.values(node))remapRanges(child,mapOffset)
}
