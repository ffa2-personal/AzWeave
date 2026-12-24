import {route} from './routing.mjs'
import {parseAzWeave} from './azweave.mjs'
import {labelLiteral,nodeLabel} from './node-label.mjs'

const prefix='# @explain '
const validId=id=>typeof id==='string'&&/^[A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)*$/.test(id)
export function blockType(n){
  if(!n||n.group||n.icon)return ''
  if(n.type==='code')return 'code'
  if(n.type==='text')return n.language==='markdown'?'markdown':'text'
  if(n.type==='page'&&/(^|\.)sticky_note(?:_\w+)?$/.test(n.id))return 'note'
  return ''
}
function metadata(text){
  const empty={version:1,links:[]}
  if(!text.includes(prefix))return {data:empty}
  const notice='Unsupported or invalid @explain metadata. Preserved without drawing links. Check Code.'
  let comments
  try{comments=parseAzWeave(text).comments}catch{return {data:empty,notice}}
  const lines=comments.filter(([i])=>(!i||text[i-1]==='\n')&&text.startsWith(prefix,i))
  if(!lines.length)return {data:empty}
  try{
    const [start,finish]=lines[0],end=text[finish-1]==='\r'?finish-1:finish
    const data=JSON.parse(text.slice(start+prefix.length,end))
    if(lines.length===1&&data.version===1&&Array.isArray(data.links)&&data.links.every(pair=>
      Array.isArray(pair)&&pair.length===2&&pair.every(validId)&&pair[0]!==pair[1])&&
      new Set(data.links.map(x=>JSON.stringify(x))).size===data.links.length)return {data,start,end}
  }catch{}
  return {data:empty,notice}
}
function rewrite(text,meta){
  const {start,end,data}=meta
  const value=data.links.length?prefix+JSON.stringify(data):''
  if(start==null)return addLine(text,value)
  return text.slice(0,start)+value+text.slice(end)
}
function addLine(text,line){
  const eol=text.includes('\r\n')?'\r\n':'\n'
  return text+(text&&!text.endsWith('\n')?eol:'')+line+eol
}
// A pin is a document comment. Never match text inside an authored code sample.
function positionsIn(text){
  const entries=parseAzWeave(text).comments.filter(([start])=>
    (!start||text[start-1]==='\n')&&text.startsWith('# @azweave ',start))
  if(!entries.length)return {data:{version:1,positions:{}}}
  const [start,end]=entries[0]
  const data=JSON.parse(text.slice(start+11,end))
  if(entries.length!==1||data?.version!==1||!data.positions||typeof data.positions!=='object'||Array.isArray(data.positions))
    throw Error('Check the manual positions in Code before changing a block.')
  return {start,end,data}
}
function setPosition(text,id,position){
  const {start,end,data}=positionsIn(text)
  if(position)data.positions={...data.positions,[id]:position}
  else{
    if(!Object.hasOwn(data.positions,id))return text
    delete data.positions[id]
  }
  const record='# @azweave '+JSON.stringify(data)
  if(start==null)return addLine(text,record)
  return text.slice(0,start)+record+text.slice(text[end-1]==='\r'?end-1:end)
}
function removeBlock(text,id){
  if(!validId(id)||id.includes('.'))throw Error('Remove nested or quoted blocks in Code.')
  const {root}=parseAzWeave(text)
  const parts=root.filter(entry=>!entry.arrows.length&&[id,id+'.width',id+'.label'].includes(entry.key))
  if(!parts.some(entry=>entry.key===id))throw Error('Check this declaration in Code.')
  let code=text
  for(const {start,end} of parts.reverse()){
    if(start&&text[start-1]!=='\n'||!/^ *\r?$/.test(text.slice(end).split('\n')[0]))
      throw Error('Remove inline declarations in Code.')
    const next=code.indexOf('\n',end)
    code=code.slice(0,start)+(next===-1?'':code.slice(next+1))
  }
  code=setPosition(code,id,null)
  // Keep relationships, views, stories, pins and comments that may refer to this ID.
  if(new RegExp('(?<![\\w-])'+id+'(?![\\w-])','i').test(code))
    throw Error('The block may still be referenced. Check its links and remove references in Code first.')
  return code
}
export function remapExplanations(text,to){
  const meta=metadata(text)
  if(meta.notice||!meta.data.links.length)return text
  const next=meta.data.links.map(pair=>pair.map(id=>to(id)))
  if(JSON.stringify(next)===JSON.stringify(meta.data.links))return text
  if(next.some(pair=>!pair.every(validId)))throw Error('Cannot preserve the explanatory links for this ID.')
  meta.data.links=next
  return rewrite(text,meta)
}
export function blockInventory(text,shapes,model){
  const service=new Set(model?.services?.map(n=>n.id))
  const nodes=new Map(shapes.map(n=>[n.id,n]))
  const blocks=shapes.filter(n=>blockType(n)&&!service.has(n.id)).map(n=>({...nodeLabel(n),format:blockType(n),width:n.width}))
  const keys=new Set(blocks.map(n=>n.id))
  const {data,notice}=metadata(text)
  const explanations=data.links.map(([from,to])=>({from,to,broken:!keys.has(from)||!nodes.has(to)}))
  return {blocks,explanations,notice}
}
export function explainSvg(svg,shapes,links){
  if(!links?.length)return svg
  const nodes=new Map(shapes.map(n=>[n.id,n]))
  let budget=250000
  const spend=n=>(budget-=n)>0
  const paths=links.filter(x=>!x.broken).map(({from,to})=>{
    const a=nodes.get(from),b=nodes.get(to)
    const points=route(a,b,shapes,[],spend).map(p=>p.x+','+p.y).join(' L')
    return '<path class="explanatory" pointer-events="none" fill="none" stroke="#7359ba" stroke-dasharray="2 6" stroke-linecap="round" stroke-width="2.3" d="M'+points+'"/>'
  }).join('')
  return svg.replace(/<\/svg><\/svg>\s*$/,paths+'</svg></svg>')
}

export function planBlock(text,before,edit){
  const {action:a}=edit
  const inventory=blockInventory(text,before.shapes,before.model)
  const ids=before.shapes.map(n=>n.id)
  const existing=id=>inventory.blocks.find(x=>x.id===id)
  let code=text
  if(edit.kind==='explanation'){
    const meta=metadata(text)
    if(meta.notice)throw Error(meta.notice)
    const {from,to}=a
    const index=meta.data.links.findIndex(pair=>pair[0]===from&&pair[1]===to)
    if(a.op==='add'){
      if(!validId(from)||!validId(to)||from===to||!existing(from)||!ids.includes(to))throw Error('Choose a content block and a different existing target with a simple ID.')
      if(index!==-1)throw Error('This explanation is already linked.')
      meta.data.links.push([from,to])
    }else{
      if(index===-1)throw Error('Unknown explanatory link.')
      meta.data.links.splice(index,1)
    }
    code=rewrite(text,meta)
  }else if(a.op==='remove'){
    if(!existing(a.id))throw Error('Choose an existing content block.')
    if(inventory.explanations.some(p=>p.from===a.id||p.to===a.id)||before.edges.some(e=>e.src===a.id||e.dst===a.id))
      throw Error('Remove the links or arrows first. This action preserves all connections.')
    code=removeBlock(text,a.id)
    ids.splice(ids.indexOf(a.id),1)
  }else if(a.op==='resize'){
    if(!existing(a.id)||!validId(a.id))throw Error('Choose an existing content block with a simple ID.')
    const previous=parseAzWeave(text).root.findLast(v=>v.key===a.id+'.width'&&!v.children&&/^\d+$/.test(v.value))
    code=previous?text.slice(0,previous.start)+text.slice(previous.start,previous.end).replace(/\d+(\s*)$/,a.width+'$1')+text.slice(previous.end)
      :addLine(text,a.id+'.width: '+a.width)
  }else{
    if(!validId(a.id)||a.id.includes('.')||ids.some(id=>id.toLowerCase()===a.id.toLowerCase()))throw Error('Choose an unused top-level ID.')
    const note=a.format==='note'
    if(note&&!/^sticky_note(?:_\w+)?$/.test(a.id))throw Error('Use sticky_note or sticky_note_… for a sticky note ID.')
    if(!a.content.trim()||(a.format==='code')!==!!a.language)throw Error('Enter content and choose a language only for code.')
    const form=note?'text':a.format
    const literal=labelLiteral({...a,format:form},text.includes('\r\n')?'\r\n':'\n')
    const decoration=note?' {shape: page; style.fill: "#FFF1B7"; style.stroke: "#CEA33C"}':form==='text'?' {shape: text}':''
    code=addLine(text,a.id+': '+literal+decoration)
    if(a.width)code=addLine(code,a.id+'.width: '+a.width)
    const {positions}=positionsIn(text).data
    if(Object.keys(positions).length||a.position){
      const x=Math.max(0,...before.shapes.map(n=>n.pos.x+n.width))+64
      const point=a.position||[Math.round(x),Math.round(Math.min(0,...before.shapes.map(n=>n.pos.y)))]
      code=setPosition(code,a.id,point)
    }
    ids.push(a.id)
  }
  const edgeIds=r=>r.edges.map(e=>[e.id,e.src,e.dst,e.label,e.srcArrow,e.dstArrow,e.srcMember,e.dstMember]).sort()
  return {code,affected:edit.kind==='explanation'?[a.from,a.to]:[a.id],verify:after=>{
    if(JSON.stringify(after.shapes.map(n=>n.id).sort())!==JSON.stringify(ids.sort())||
       JSON.stringify(edgeIds(before))!==JSON.stringify(edgeIds(after)))throw Error('This would change unrelated components or arrows.')
    const unchanged=r=>r.shapes.filter(n=>n.id!==a.id).map(n=>[n.id,n.label,n.language,n.type,n.icon]).sort()
    if(JSON.stringify(unchanged(before))!==JSON.stringify(unchanged(after)))throw Error('This edit would change other labels or icons.')
    if(a.op==='create'){
      const created=blockInventory(code,after.shapes,after.model).blocks.find(b=>b.id===a.id)
      if(!created||created.format!==a.format||created.content.replaceAll('\r\n','\n')!==a.content.replaceAll('\r\n','\n'))throw Error('The compiler could not preserve the block. Check whitespace and ID.')
    }
    if(a.op==='resize'&&after.shapes.find(n=>n.id===a.id).width!==a.width)throw Error('Width could not be applied. Check the block in Code.')
  }}
}
