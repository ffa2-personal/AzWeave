import {escapeId} from './svg-xml.mjs'
import {pins} from './d2-source.mjs'
import {readPorts} from './routing.mjs'
import {readStory} from './story-source.mjs'
import {references} from './references.mjs'

// Membership is independent of D2 scopes. A move never changes a node ID,
// incident edge occurrence, reference, pin or source declaration.
export function validateLanes(lanes){
  if(!Array.isArray(lanes))throw Error('Check the swimlane list in Code.')
  const ids=new Set(),names=new Set(['unassigned']),assigned=new Set()
  for(const lane of lanes){
    if(!lane||Object.keys(lane).some(k=>!['id','name','steps'].includes(k))||
       typeof lane.id!=='string'||!/^lane_\d+$/.test(lane.id)||ids.has(lane.id)||!Array.isArray(lane.steps))
      throw Error('Check swimlane IDs and steps in Code.')
    if(typeof lane.name!=='string'||!lane.name.trim()||lane.name.length>48||/[\x00-\x1f]/.test(lane.name))
      throw Error('Enter a lane name of 1–48 characters.')
    const key=lane.name.trim().toLowerCase()
    if(names.has(key))throw Error('Choose a distinct name. Unassigned is reserved.')
    ids.add(lane.id)
    names.add(key)
    for(const id of lane.steps){
      if(typeof id!=='string'||assigned.has(id))throw Error('A step can belong to only one lane.')
      assigned.add(id)
    }
  }
  return lanes
}

export function laneBlocker(nodes,direction){
  if(!['down','right'].includes(direction))return 'Choose top to bottom or left to right for swimlanes.'
  if([...nodes.values()].some(n=>n.group||n.type.startsWith('sequence')||n.id.includes('.')))
    return 'Swimlanes require a flat flowchart. Existing groups stay unchanged.'
}

export function editLanes(lanes,action,{nodes,edges},text){
  const {op,id,lane,target,name}=action
  const index=lanes.findIndex(l=>l.id===lane)
  const current=lanes[index],destination=lanes.find(l=>l.id===target)
  if(op!=='laneAdd'&&op!=='laneMove'&&!current)throw Error('Select a lane.')
  if(target&&!destination)throw Error('Select a destination lane.')
  if(op==='laneAdd'){
    let n=1
    while(lanes.some(l=>l.id==='lane_'+n))n++
    lanes.push({id:'lane_'+n,name:name.trim(),steps:[]})
  }else if(op==='laneRename')current.name=name.trim()
  else if(op==='laneOrder'){
    const next=index+action.delta
    if(!lanes[next]||Math.abs(action.delta)!==1)throw Error('Cannot move the lane farther.')
    lanes.splice(next,0,...lanes.splice(index,1))
  }else if(op==='laneMove'||op==='laneRemove'){
    // Refuse a membership change while dependencies are already dangling.
    // Only the owning source can disambiguate the intended missing targets.
    const check=(kind,key)=>{if(!nodes.has(key))throw Error('Unresolved '+kind+' “'+key+'”. Repair it in Code first.')}
    for(const ref of references(text))if(ref.node)check('reference',ref.node)
    for(const key of Object.keys(pins(text)))check('pin',key)
    for(const scene of readStory(text))for(const key of scene.ids)check('story target',key)
    for(const key of readPorts(text).keys())if(!edges.some(e=>e.id===key))throw Error('Unresolved connector port “'+key+'”. Repair it in Code first.')
    if(op==='laneMove'){
      check('step',id)
      for(const l of lanes)l.steps=l.steps.filter(key=>key!==id)
      destination?.steps.push(id)
    }else{
      if(target===lane||current.steps.length&&target===undefined)throw Error('Choose where to move the steps.')
      destination?.steps.push(...current.steps)
      lanes.splice(index,1)
    }
  }else throw Error('Unknown swimlane edit.')
  validateLanes(lanes)
}

// Keep the diagram's step order independent of lane order. Each graph level
// is a band. Concurrent paths share a band unless they occupy the same lane.
export function layoutLanes(ast,diagram,nodes,direction,children){
  const marker=ast.nodes?.find(n=>n.comment?.value.match(/^@flowchart .*"lanes"/m))
  if(!marker)return
  const data=JSON.parse(marker.comment.value.match(/^@flowchart (.*"lanes".*)$/m)[1])
  if(!data.lanes?.length)return
  if(data.version!==1)throw Error('Unsupported swimlane version. Check the flowchart metadata in Code.')
  const lanes=validateLanes(data.lanes)
  const blocker=laneBlocker(nodes,direction)
  if(blocker)throw Error(blocker)
  if(children.size||['layers','scenarios','steps'].some(k=>diagram[k]?.length))
    throw Error('Use a single flat D2 graph for swimlanes.')
  const owner=new Map()
  for(const lane of lanes)for(const key of lane.steps){
    if(!nodes.has(key))throw Error('Missing swimlane step “'+key+'”. Check the lane list in Code.')
    owner.set(key,lane)
  }
  const unassigned={id:'',name:'Unassigned',steps:[]}
  for(const id of nodes.keys())if(!owner.has(id)){
    unassigned.steps.push(id)
    owner.set(id,unassigned)
  }
  if(unassigned.steps.length)lanes.push(unassigned)
  const right=direction==='right'
  const forward=right?'width':'height',across=right?'height':'width'
  const at=(a,b)=>right?{x:a,y:b}:{x:b,y:a}
  const size=(a,b)=>right?{width:a,height:b}:{width:b,height:a}
  const labelWidth=name=>Math.max(126,32+[...name].reduce((n,c)=>n+(/[^\x20-\x7e]|[WM]/.test(c)?17:10),0))
  let extent=0,header=44
  const frames=new Map()
  for(const lane of lanes){
    const width=labelWidth(lane.name)
    if(right)header=Math.max(header,width)
    const span=lane.steps.reduce((max,key)=>Math.max(max,nodes.get(key)[across]+72),right?112:width)
    frames.set(lane,{offset:extent,span})
    extent+=span+10
  }
  const out=new Map(),incoming=new Set(),rank=new Map(),bands=[]
  for(const e of diagram.connections){
    const [from,to]=e.dstArrow==='none'?[e.dst,e.src]:[e.src,e.dst]
    if(!out.has(from))out.set(from,[])
    out.get(from).push(to)
    incoming.add(to)
  }
  const seeds=[...nodes.keys()].filter(id=>!incoming.has(id)||data.roles?.[id]==='Start')
  const place=(id,level)=>{
    if(rank.has(id))return
    const lane=owner.get(id)
    while(bands[level]?.has(lane))level++
    bands[level]??=new Map()
    bands[level].set(lane,nodes.get(id))
    rank.set(id,level)
  }
  for(const id of seeds)place(id,0)
  for(const [id,level] of rank)for(const to of out.get(id)||[])place(to,level+1)
  for(const id of nodes.keys())if(!rank.has(id))place(id,bands.length)
  let cursor=header+44
  for(const band of bands){
    const depth=Math.max(...[...band.values()].map(n=>n[forward]))
    for(const [lane,node] of band){
      const {offset,span}=frames.get(lane)
      node.pos=at(Math.round(cursor+(depth-node[forward])/2),Math.round(offset+(span-node[across])/2))
    }
    cursor+=depth+80
  }
  const length=Math.max(cursor-36,header+96)
  return lanes.map(lane=>{
    const {offset,span}=frames.get(lane)
    return {...lane,...at(0,offset),...size(length,span),header:size(header,span)}
  })
}

// Add the frames behind the routed D2 paths in the shared exported SVG,
// including empty lanes. The editor and raster exporter use these same bounds.
export function renderLanes(svg,lanes){
  if(!lanes)return svg
  const frames=lanes.map(({id,name,x,y,width,height,header},i)=>{
    const fill=i%2?'#f2f6fc':'#fafdff'
    return '<g data-lane="'+id+'" role="group" aria-label="'+escapeId(name)+'" transform="translate('+x+' '+y+')">'+
      '<rect width="'+width+'" height="'+height+'" rx="8" fill="'+fill+'" stroke="#71839e"/>'+
      '<rect width="'+header.width+'" height="'+header.height+'" rx="8" fill="#dce8f7"/>'+
      '<text x="'+header.width/2+'" y="'+(header.height/2+5)+'" text-anchor="middle" fill="#182e50" font-size="15" font-weight="600" font-family="Arial, sans-serif">'+escapeId(name)+'</text></g>'
  }).join('')
  const root=svg.match(/<svg [^>]*><svg [^>]*viewBox="([^"]+)"[^>]*><rect [^>]*\/>/)
  if(!root)throw Error('Cannot place swimlane frames with this D2 renderer.')
  const [left,top,w,h]=root[1].split(' ').map(Number)
  const x=Math.min(left,-20),y=Math.min(top,-20)
  const width=Math.max(left+w,...lanes.map(l=>l.x+l.width+20))-x
  const height=Math.max(top+h,...lanes.map(l=>l.y+l.height+20))-y
  const box=[x,y,width,height].join(' ')
  const head=root[0].replace(/viewBox="[^"]+"/,'viewBox="0 0 '+width+' '+height+'"')
    .replace('viewBox="'+root[1]+'"','viewBox="'+box+'"')
    .replace(/ width="[^"]+"/g,' width="'+width+'"').replace(/ height="[^"]+"/g,' height="'+height+'"')
    .replace(/<rect [^>]*\/>/,'<rect x="'+x+'" y="'+y+'" width="'+width+'" height="'+height+'" fill="white"/>')
  return svg.replace(root[0],()=>head+frames)
}
