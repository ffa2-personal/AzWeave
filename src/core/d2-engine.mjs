import {D2} from '@d2lang/d2'
import {canvasState,d2Fragments} from './canvas-source.mjs'
import {layoutOf,pins,routingOf} from './d2-source.mjs'
import {route,readPorts} from './routing.mjs'
import {clearance,fileBudget,routeConnectors,routingInput} from './connector-router.mjs'
import {moveD2,remapPorts,groupKey} from './group-source.mjs'
import {compileAzWeave,modelSignature} from './azweave.mjs'
import {mapTarget,targetEdits} from './azweave-records.mjs'
import {connectionPairs} from './traceability.mjs'
import {layoutOptions} from './layout-options.mjs'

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
  const inventory={layout,shapes,edges,sequence,direction,boards}
  if(model)Object.assign(inventory,{model,warnings,compiledD2})
  remember(text,sourceFormat,layout,Promise.resolve(structuredClone(inventory)))
}

export async function inspectD2(text,sourceFormat,architecture){
  const layout=layoutOf(text)
  // An unpinned semantic review only consumes topology. Manual overlap hints
  // and tools returning actual positions require the selected engine.
  const fast=architecture&&layout==='tala'&&!Object.keys(pins(text)).length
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
async function compile(engine,{text,format=false,check=false,move,sourceFormat='d2',includeD2=false,compare=false,previewLayout,baseOnly=false,routingBudget=fileBudget}){
  if(typeof text!=='string')throw Error('D2 source is required.')
  const semantic=sourceFormat==='azweave'
  const compiled=semantic?compileAzWeave(text):null
  const d2=compiled?.text??text
  const extra=semantic?{model:compiled.model,warnings:compiled.warnings}:{}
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
    const layout=previewLayout==='elk'?'elk':layoutOf(text)
    const {diagram,renderOptions,graph}=await engine.compile(d2,{layout,pad:32})
    if(semantic&&(!check||move||compare))remapRanges(graph.ast,compiled.mapOffset)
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
      return {text:remapPorts(code,diagram.connections,updated.connections,to)}
    }
    const positions=pins(text)
    const nodes=new Map(diagram.shapes.map(s=>[s.id,s]))
    if(semantic){
      for(const {id} of [...compiled.model.services,...compiled.model.boundaries]){
        if(!nodes.has(id))extra.warnings.push({code:'unmatched-node',id,
          message:`No base shape matches "${id}". Check the dotted path, scope and D2 overrides.`})
      }
      for(const [key,{matched}] of connectionPairs(diagram.connections,compiled.model.connections)){
        if(matched)continue
        const id=JSON.parse(key).join(' -> ')
        extra.warnings.push({code:'unmatched-connection',id,
          message:`Drawn and declared connections for ${id} differ. Check scopes, wildcards and overrides; declare each base connection explicitly.`})
      }
    }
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
    const moved=new Set(),{sizes}=canvasState(text),original=new Map()
    for(const node of nodes.values()){
      if(!Object.hasOwn(positions,node.id)||children.has(node.id))continue
      const [x,y]=positions[node.id]
      if(x!==node.pos.x||y!==node.pos.y)moved.add(node.id)
      original.set(node.id,node.pos)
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
    // One budget of search steps for the whole file, the base board first.
    // The base board may take half of it when there are others; each of
    // those then takes an equal share of what is left when its turn comes.
    const others=board=>['layers','scenarios','steps'].reduce((sum,kind)=>sum+(board[kind]||[]).reduce((n,child)=>n+1+others(child),0),0)
    // Keep the base drawing identical for the editor and base-only MCP calls.
    const count=clear||baseOnly?others(diagram):0
    const budget={left:Number.isSafeInteger(routingBudget)?Math.max(0,Math.min(fileBudget,routingBudget)):fileBudget,boards:count}
    const base=clear?routeBoard(diagram,ports,budget,null,count?budget.left/2:budget.left):null
    const routing=base?.report
    if(manual||ports.size)applyFallback(diagram,ports,base,nodes,diagram.shapes.filter(s=>!children.has(s.id)),manual,original)
    if(routing)extra.routing={engine:'clear',...routing,boxes:base.input.boxes,walls:base.input.walls,
      edges:base.input.edges.map(e=>{
        const route=base.routes.get(e.id),{x,y,width,height}=route?.caption||{}
        return {...e,route:route?.points,box:route?.caption?{x,y,width,height}:undefined}
      })}
    // Asked for, but this board is one only D2 can draw.
    else if(clear)extra.unroutable=true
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
    const direction=graph.root.attributes?.direction?.value||'down'
    const boardIndex=['layers','scenarios','steps'].flatMap(kind=>(diagram[kind]||[]).map(b=>({kind,name:b.name})))
    if(check)return {...extra,layout,shapes,edges,direction,sequence,boards:boardIndex}
    const boards=[]
    // A scenario or step starts from its parent's shapes and connectors, so
    // a fixed side still names the same connector there. A layer starts
    // empty: the same ID in it is another connector.
    const none=new Map()
    async function collect(parent,path,fixed,above){
      for(const kind of ['layers','scenarios','steps']){
        for(const child of parent[kind]||[]){
          const keys=[...path,kind,child.name],own=kind==='layers'?none:fixed
          // A scenario or step also keeps the lines its parent drew, where nothing near them changed.
          const routed=clear?routeBoard(child,own,budget,kind==='layers'?null:above,budget.left/budget.boards):null
          if(clear)budget.boards--
          if(routed&&own.size&&routed.report.unrouted.some(id=>own.has(id))){
            const nodes=new Map(child.shapes.map(s=>[s.id,s]))
            applyFallback(child,own,routed,nodes,routed.input.boxes.filter(b=>!b.group).map(b=>nodes.get(b.id)),false)
          }
          if(child.shapes.length)boards.push({key:JSON.stringify(keys),title:keys.filter((_,i)=>i%2).join(' / '),
            kind:kind.slice(0,-1),svg:await engine.render(child,renderOptions),...routed?.report})
          await collect(child,keys,own,routed)
        }
      }
    }
    if(!baseOnly)await collect(diagram,[],ports,base)
    else if(count)extra.skippedBoards=count
    const fragments=d2Fragments(text,graph.ast,shapes)
    return {...extra,layout,shapes,edges,boards,boardIndex,direction,sequence,fragments,svg:await engine.render(diagram,renderOptions)}
  }catch(error){
    let message=error.message
    try{message=JSON.parse(message).map(e=>e.errmsg).join('\n')}catch{}
    const scope=compiled?.warnings.find(w=>w.code==='unsupported-scope')
    if(scope)message+=`\n${scope.message}`
    throw Error(message)
  }
}

// D2's automatic routes predate manual positions and fixed sides. Apply the
// same fallback to an inherited connector when its step runs out of room.
function applyFallback(board,ports,routed,nodes,obstacles,manual,original){
  const managed=new Set(routed?.report.left)
  for(const edge of board.connections){
    if(routed?.routes.has(edge.id)||(!manual&&!ports.has(edge.id)))continue
    let a=nodes.get(edge.src),b=nodes.get(edge.dst)
    if(!a||!b)continue
    if(managed.has(edge.id)){
      // Preserve D2's row and member anchors. A common translation keeps
      // every bend; a relative move needs a new path between those anchors.
      const shift=node=>{
        const pos=original?.get(node.id)??node.pos
        return {x:node.pos.x-pos.x,y:node.pos.y-pos.y}
      }
      const u=shift(a),v=shift(b)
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

// D2 centres an UNLOCKED_MIDDLE caption at labelPercentage of the route's
// length, so the router's choice of place is drawn exactly. A connector with
// no clear path keeps the layout engine's route. left: the connectors D2
// draws itself, to a table row or class member.
// budget: the search steps the file has left, of which this board may take
// share. above: the routed parent board of a scenario or step.
function routeBoard(board,ports,budget,above,share){
  const input=routingInput(board)
  // A sequence diagram is D2's to draw.
  if(!input)return null
  const same=(a,b)=>a&&b&&a.x===b.x&&a.y===b.y&&a.width===b.width&&a.height===b.height&&
    a.group===b.group&&a.round===b.round&&a.outline===b.outline&&a.sides===b.sides
  const meets=(p,q,box,pad)=>Math.max(p.x,q.x)>box.x-pad&&Math.min(p.x,q.x)<box.x+box.width+pad&&Math.max(p.y,q.y)>box.y-pad&&Math.min(p.y,q.y)<box.y+box.height+pad
  // A parent's line is kept where it joins the same two boxes in the same
  // places and still keeps its distance from every box and title here.
  const held=new Map()
  if(above){
    const now=new Map(input.boxes.map(b=>[b.id,b])),leaves=input.boxes.filter(b=>!b.group)
    for(const edge of input.edges){
      const was=above.edges.get(edge.id),route=above.routes.get(edge.id)
      if(!was||!route||route.tier||route.caption?.missed||was.src!==edge.src||was.dst!==edge.dst)continue
      if(!same(was.caption||{},edge.caption||{})||!same(above.boxes.get(edge.src),now.get(edge.src))||!same(above.boxes.get(edge.dst),now.get(edge.dst)))continue
      const spans=route.points.slice(1).map((p,i)=>[route.points[i],p]),text=route.caption
      if(spans.some(([p,q])=>leaves.some(l=>l.id!==edge.src&&l.id!==edge.dst&&meets(p,q,l,clearance))||input.walls.some(w=>meets(p,q,w,5))))continue
      if(text&&(leaves.some(l=>meets(text,{x:text.x+text.width,y:text.y+text.height},l,4))||input.walls.some(w=>meets(text,{x:text.x+text.width,y:text.y+text.height},w,4))))continue
      held.set(edge.id,route)
    }
  }
  const todo=input.edges.filter(e=>!held.has(e.id))
  const edges=input.edges.map(e=>held.has(e.id)?{...e,route:held.get(e.id).points,box:held.get(e.id).caption}:e)
  const out=!todo.length?{routes:new Map(),unrouted:[],reasons:new Map()}:
    share>=1?routeConnectors({...input,edges,ports},{budget:Math.floor(share),...(held.size?{only:new Set(todo.map(e=>e.id)),inherited:held}:{})}):
      {routes:new Map(),unrouted:todo.map(e=>e.id),reasons:new Map(todo.map(e=>[e.id,{reason:'budget'}])),spent:true}
  const {unrouted,reasons,work=0,spent=false}=out,routes=new Map([...held,...out.routes])
  budget.left-=work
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
  const ids=test=>input.edges.filter(e=>routes.has(e.id)&&test(routes.get(e.id))).map(e=>e.id)
  // close: nearer a shape than the clearance. relaxed: along another line
  // or under a caption. missed: no room for the caption on the line.
  const report={unrouted,reasons:Object.fromEntries(reasons),left:input.left,
    close:ids(r=>r.tier===1),relaxed:ids(r=>r.tier===2),missed:ids(r=>r.caption?.missed),hurried:ids(r=>r.hurried),work,spent,reused:routes.size-out.routes.size}
  // Manual and fixed-side fallbacks can spend only this board's remaining share.
  function spend(n){
    if(report.spent||report.work+n>share){
      report.spent=true
      return false
    }
    report.work+=n
    budget.left-=n
    return true
  }
  return {report,input,routes,spend,boxes:new Map(input.boxes.map(b=>[b.id,b])),edges:new Map(input.edges.map(e=>[e.id,e]))}
}

// Structural edits slice the author's source, not the transient D2 projection.
function remapRanges(node,mapOffset){
  if(!node||typeof node!=='object')return
  if(typeof node.range==='string')node.range=node.range.replace(/:(\d+)(-\d+:\d+:)(\d+)$/,
    (_,start,mid,end)=>`:${mapOffset(+start)}${mid}${mapOffset(+end)}`)
  for(const child of Object.values(node))remapRanges(child,mapOffset)
}
