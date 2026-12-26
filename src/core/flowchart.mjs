import {validateLanes,editLanes} from './swimlanes.mjs'
import {append,pins,pin,unique,eolOf,metadataJson} from './d2-source.mjs'

export const kinds={Start:'oval',Process:'rectangle',Decision:'diamond',Document:'document',End:'oval'}
const header=/^# @flowchart (.*)$/m
export const blankFlow='# @flowchart {"version":1,"roles":{}}\ndirection: down\n'
export const mortgageFlow=blankFlow.replace('"roles":{}','"roles":{"begin":"Start","finish":"End"}')+
  'begin: "Start" {shape: oval}\nsubmit: "Submit"\ncomplete: "Complete?" {shape: diamond}\n'+
  'request: "Request documents" {shape: document}\nreview: "Review"\nfinish: "End" {shape: oval}\n'+
  'begin -> submit\nsubmit -> complete\ncomplete -> review: "Yes"\ncomplete -> request: "No"\nrequest -> submit\nreview -> finish\n'

function flowMeta(text){
  const match=text.match(header)
  return match&&metadataJson(text,match.index,match[1],'@flowchart')
}
export function flowLanes(text){
  const data=flowMeta(text)
  return data?validateLanes(data.lanes??[]):[]
}
export function flowRoles(text){
  const data=flowMeta(text)
  if(!data)return null
  const {version,roles,lanes=[],...unknown}=data
  if(version!==1||Object.keys(unknown).length||!roles||Array.isArray(roles)||typeof roles!=='object'||
    Object.values(roles).some(v=>v!=='Start'&&v!=='End')||text.match(/^# @flowchart /gm).length!==1)
    throw Error('Check the flowchart metadata in Code.')
  validateLanes(lanes)
  return new Map(Object.entries(roles))
}
export function role(node,roles){
  if(node.type==='oval')return roles?.get(node.id)
  return {rectangle:'Process',diamond:'Decision',document:'Document'}[node.type]
}
export function flowChecks(nodes,edges,roles){
  const findings=[],starts=[],ends=[],incoming=new Set(),out=new Map(),add=(id,message)=>findings.push({id,message})
  function arc(e){
    incoming.add(e.dst)
    if(!out.has(e.src))out.set(e.src,[])
    out.get(e.src).push(e)
  }
  for(const e of edges){
    if(e.dstArrow!=='none')arc(e)
    if(e.srcArrow&&e.srcArrow!=='none')arc({...e,src:e.dst,dst:e.src})
  }
  for(const n of nodes.values()){
    if(n.group)continue
    const list=out.get(n.id)||[],labels=new Set()
    switch(role(n,roles)){
      case 'Start':
        starts.push(n.id)
        if(incoming.has(n.id))add(n.id,'Start has an incoming connection')
        break
      case 'End':
        ends.push(n.id)
        if(list.length)add(n.id,'End has an outgoing connection')
        break
      case 'Decision':
        if(list.length<2)add(n.id,'Decision needs at least two exits')
        for(const e of list){
          const key=e.label.trim().toLowerCase()
          if(!key)add(e.id,'Name this outcome')
          else if(labels.has(key))add(e.id,'Repeated outcome: '+e.label)
          labels.add(key)
        }
    }
  }
  if(!starts.length)add(null,'Add or assign a Start')
  if(!ends.length)add(null,'Add or assign an End')
  const seen=new Set(starts)
  for(const id of seen)for(const e of out.get(id)||[])seen.add(e.dst)
  if(starts.length)for(const n of nodes.values())if(!n.group&&!seen.has(n.id))add(n.id,'Unreachable from Start')
  return findings
}

const quote=s=>JSON.stringify(s).replaceAll('$'+'{','\\$'+'{')
const safe=id=>/^[a-z_][\w-]*$/i.test(id)
function unsupported(){throw Error('This edit could change a reference or formatting. Edit this item in Code.')}
const signature=({src,dst,label,srcArrow,dstArrow})=>JSON.stringify([src,dst,label,srcArrow,dstArrow])
// Use compiler spans only from the exact buffer that produced the displayed graph.
// Restrict rewrites to simple statements. An edge chain is never a single editable link.
export function planFlow(text,{nodes,edges,fragments},action){
  const marker=text.match(header)
  if(marker&&fragments.statements.some(([start,end])=>start<=marker.index&&marker.index<end))unsupported()
  const roles=flowRoles(text)||new Map(),expected=new Map(nodes),links=edges.slice()
  const parts=fragments.statements.map(([start,end])=>{
    const raw=text.slice(start,end).trimEnd()
    return {start,end:start+raw.length,raw}
  })
  const edits=[],extra=[]
  function patch(part,value){
    if(!part||text.slice(0,part.start).split('\n').at(-1).trim()||
      !/^[ \t]*(?:#.*)?$/.test(text.slice(part.end).split(/\r?\n/)[0]))unsupported()
    edits.push({...part,value})
  }
  function node(id){
    if(!safe(id)||!expected.has(id)||expected.get(id).group)unsupported()
    return expected.get(id)
  }
  function edgePart(e){
    node(e.src);node(e.dst)
    const parallel=edges.filter(x=>x.src===e.src&&x.dst===e.dst&&x.srcArrow==='none'&&x.dstArrow!=='none')
    const pattern=new RegExp('^'+e.src+'\\s*->\\s*'+e.dst+'(?:\\s*:\\s*(?:"(?:[^"\\\\]|\\\\.)*"|[^{}|\\n]*))?$')
    const matches=parts.filter(p=>pattern.test(p.raw))
    if(matches.length!==parallel.length||e.srcArrow!=='none'||e.dstArrow==='none'||
      /^(?:# @ports? |# @story |.*\)\s*\[\d+\])/m.test(text))unsupported()
    return matches[parallel.indexOf(e)]
  }
  function connect(src,dst,label=''){
    node(src);node(dst)
    links.push({src,dst,label,srcArrow:'none',dstArrow:'triangle'})
    return src+' -> '+dst+(label?': '+quote(label):'')
  }
  const {op,id,kind,label='',src,dst}=action
  const lanes=flowLanes(text)
  let select=id,removePins=false
  if(op.startsWith('lane'))editLanes(lanes,action,{nodes,edges},text)
  if(op==='direction'){
    if(!['down','right'].includes(action.value))unsupported()
    const directions=parts.filter(p=>/^direction\s*:/.test(p.raw))
    const line='direction: '+action.value
    if(directions.length>1)unsupported()
    if(directions.length)patch(directions[0],line)
    else extra.push(line)
  }else if(op==='add'||op==='update'||op==='split'){
    if(!Object.hasOwn(kinds,kind)||!label.trim())throw Error('Choose a shape and enter a label.')
    select=op==='update'?id:unique(text.toLowerCase(),'flow_'+kind.toLowerCase())
    const type=kinds[kind],line=select+': '+quote(label)
    if(op==='update'){
      if(node(id).language)unsupported()
      const decl=parts.filter(p=>new RegExp('^'+id+'(?:\\s*:|$)').test(p.raw))
      const shapes=parts.filter(p=>p.raw.startsWith(id+'.shape:'))
      if(decl.length>1||shapes.length>1)unsupported()
      const part=decl[0]
      if(part&&!/^[\w-]+(?:\s*:\s*(?:"(?:[^"\\]|\\.)*"|[^{}|\n]*?)(?:\s*\{\s*shape:\s*[\w-]+\s*\})?)?$/.test(part.raw))unsupported()
      if(part)patch(part,line)
      else extra.push(line)
      if(shapes.length)patch(shapes[0],id+'.shape: '+type)
      else if(type!=='rectangle')extra.push(id+'.shape: '+type)
    }else extra.push(line+(type==='rectangle'?'':' {shape: '+type+'}'))
    expected.set(select,{id:select,type,label})
    if(type==='oval')roles.set(select,kind)
    else roles.delete(select)
    if(op==='add'&&src)extra.push(connect(src,select,action.outcome))
  }
  if(op==='delete'){
    node(id)
    const declarations=parts.filter(p=>new RegExp('^'+id+'(?:\\s*:|$|\\.shape:)').test(p.raw))
    if(declarations.some(p=>/[{}]/.test(p.raw)&&!/\{shape: [\w-]+\}$/.test(p.raw))||
       text.split('\n').some(l=>/^# @(?!flowchart |azweave )/.test(l)&&l.includes(id)))unsupported()
    for(const part of declarations)patch(part,'')
    for(const e of edges)if(e.src===id||e.dst===id){
      patch(edgePart(e),'')
      links.splice(links.indexOf(e),1)
    }
    for(const l of lanes)l.steps=l.steps.filter(key=>key!==id)
    roles.delete(id);expected.delete(id);select=null;removePins=true
  }else if(op==='connect'){
    extra.push(connect(src,dst,label));select=dst
  }else if(['edge','split','unlink'].includes(op)){
    const e=edges.find(x=>x.id===id)
    if(!e)unsupported()
    const part=edgePart(e)
    links.splice(links.indexOf(e),1)
    if(op==='split'){
      patch(part,connect(e.src,select,e.label))
      extra.push(connect(select,e.dst))
    }else{
      patch(part,op==='unlink'?'':connect(src,dst,label))
      select=op==='unlink'?e.src:src
    }
  }
  // A D2 connector can be the only declaration of either endpoint. Keep
  // isolated steps when their last incident connector is edited away.
  const connected=new Set(links.flatMap(e=>[e.src,e.dst]))
  for(const key of new Set(edges.flatMap(e=>[e.src,e.dst]))){
    if(expected.has(key)&&!connected.has(key)&&!fragments.declarations[key]?.length){
      node(key)
      extra.push(key)
    }
  }
  for(const key of roles.keys()){
    if(expected.get(key)?.type!=='oval')throw Error('Check the Start or End role for '+key+' in Code.')
  }
  let code=text
  for(const {start,end,value} of edits.sort((a,b)=>b.start-a.start))code=code.slice(0,start)+value+code.slice(end)
  for(const line of extra)code=append(code,line)
  if(removePins&&Object.hasOwn(pins(code),id)){
    const positions=pins(code);delete positions[id];code=pin(code,positions)
  }
  if((op==='add'||op==='split')&&action.target)editLanes(lanes,{op:'laneMove',id:select,target:action.target},{nodes:expected,edges:links},text)
  if(op==='add'&&action.point&&!lanes.length){
    const positions=Object.fromEntries([...nodes].filter(([,n])=>!n.group).map(([id,n])=>[id,[n.pos.x,n.pos.y]]))
    positions[select]=action.point.map(Math.round)
    code=pin(code,positions)
  }
  const meta='# @flowchart '+JSON.stringify({version:1,roles:Object.fromEntries(roles),...(lanes.length&&{lanes})})
  code=header.test(code)?code.replace(header,()=>meta):meta+eolOf(text)+code
  return {code,select,verify({shapes,edges:actual,sequence}){
    const match=shapes.every(n=>{
      const old=expected.get(n.id)
      return old&&old.type===n.type&&old.label===n.label
    })
    if(sequence||new Set(shapes.map(n=>n.id)).size!==expected.size||shapes.length!==expected.size||!match||
      JSON.stringify(actual.map(signature).sort())!==JSON.stringify(links.map(signature).sort()))
      throw Error('The compiled diagram differs from this edit. Check the source in Code.')
  }}
}
