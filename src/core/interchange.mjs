import flowchart from '@mermaid-js/diagram-flowchart'
import {blockInventory} from './content-blocks.mjs'
import {blockLiteral} from './block-literal.mjs'
import {runD2} from './d2-engine.mjs'
import {references,refLine,reference} from './references.mjs'
import {parseSequence,timeline,verifySequence} from './sequence.mjs'
import {pin,sequenceHeader} from './d2-source.mjs'
import {hierarchy} from './visibility.mjs'
import {readStory,writeStory} from './story-source.mjs'

const quote=s=>JSON.stringify(String(s)).replaceAll('${','\\${')
const keywords=/^(?:_|shape|layout|label|icon|style|link|direction|class|classes|layers|steps|scenarios|tooltip|vars|near|width|height|top|left|constraint|grid-.*|animated|opacity|stroke|fill|font|bold|italic|underline|shadow|multiple|filled|source-arrowhead|target-arrowhead|end|graph|flowchart|subgraph|click|default|style|classDef|participant|actor|null|true|false)$/i
function identifiers(){
  const used=new Set()
  return raw=>{
    let base=raw.replace(/[^\w]/g,'_')
    if(!/^[a-z_]/i.test(base)||keywords.test(base))base='n_'+base
    let key=base
    for(let i=2;used.has(key.toLowerCase());i++)key=base+'_'+i
    used.add(key.toLowerCase())
    return key
  }
}
const directions={LR:'right',RL:'left',TB:'down',TD:'down',BT:'up'}
const shapes={circle:'circle',doublecircle:'circle',stadium:'oval',diamond:'diamond',cylinder:'cylinder',hexagon:'hexagon',square:'rectangle',round:'rectangle',rect:'rectangle'}
// The Mermaid parser turns its #quot; and #35; codes into HTML entities, while
// sequence text arrives as written. One pass reads both, so nothing is decoded twice.
const entities={quot:'"',amp:'&',lt:'<',gt:'>',apos:"'",nbsp:'\u00a0'}
const decode=s=>s.replace(/<br\s*\/?>/gi,'\n').replace(/&(?:#(\d{1,7})|#[xX]([\da-fA-F]{1,6})|([a-zA-Z]+));|#(?:([a-zA-Z]+)|(\d{1,6}));/g,(all,decimal,hex,entity,plain,raw)=>{
  const name=entity||plain
  if(name)return Object.hasOwn(entities,name)?entities[name]:all
  const code=hex?parseInt(hex,16):+(decimal??raw)
  return code<=0x10ffff?String.fromCodePoint(code):all
})
function flow(text,warnings){
  const {model:m,diagnostics}=flowchart.parse(text,{config:{}})
  for(const d of diagnostics){
    if(d.severity==='error')throw Error(`Mermaid line ${text.slice(0,d.range.start).split('\n').length}: ${d.message}`)
    warnings.add(d.message)
  }
  if(!m.vertices.length)throw Error('No flowchart nodes found.')
  const key=identifiers(),ids=new Map(),parents=new Map(),groups=new Set(m.subgraphs.map(g=>g.id))
  const items=[...m.subgraphs,...m.vertices.filter(v=>!groups.has(v.id))]
  for(const g of m.subgraphs)for(const id of g.nodes)if(!parents.has(id))parents.set(id,g.id)
  const keys=new Map(items.map(v=>[v.id,key(v.id)]))
  for(const {id} of items){
    const path=[keys.get(id)],seen=new Set([id])
    for(let p=parents.get(id);p;p=parents.get(p)){
      if(seen.has(p))throw Error('Circular Mermaid group membership.')
      seen.add(p)
      path.unshift(keys.get(p))
    }
    ids.set(id,path.join('.'))
  }
  const lines=[`direction: ${directions[m.direction]||'down'}`]
  const classes=new Map(m.classes.map(c=>[c.id,c.styles]))
  const icons=new Map([...text.matchAll(/^%% @group-icon ([\w-]+) ([\w:-]+)/gm)].map(([,id,icon])=>[id,icon]))
  for(const [,id,icon] of text.matchAll(/^%% @icon ([\w-]+) ([\w:-]+)/gm))icons.set(id,icon)
  for(const v of items){
    const id=ids.get(v.id),icon=v.icon||icons.get(v.id),shape=Object.hasOwn(shapes,v.type)?shapes[v.type]:null
    lines.push(`${id}: ${quote(decode(v.title||v.text||v.id))}`)
    if(icon&&/^[\w-]+:[\w-]+$/.test(icon))lines.push(`${id}.icon: ${quote(icon)}`)
    else if(icon||v.img)warnings.add('External images and unsupported icons were omitted.')
    if(shape&&shape!=='rectangle')lines.push(`${id}.shape: ${shape}`)
    if(v.type&&!shape)warnings.add(`Shape ${v.type} simplified to a rectangle.`)
    for(const style of [...(v.classes||[]).flatMap(c=>classes.get(c)||[]),...v.styles||[]]){
      const match=/^(fill|stroke)\s*:\s*(#[\da-f]{3,8})$/i.exec(style.trim())
      if(match)lines.push(`${id}.style.${match[1]}: "${match[2]}"`)
      else warnings.add('Some Mermaid styles were simplified.')
    }
  }
  for(const edge of m.edges){
    const arrow=edge.type==='arrow_open'?'--':edge.type.startsWith('double_')?'<->':'->'
    if(!ids.has(edge.start)||!ids.has(edge.end))throw Error('Missing Mermaid edge endpoint.')
    const style=edge.stroke==='dotted'?' {style.stroke-dash: 4}':''
    if(!['arrow_open','arrow_point','double_arrow_point'].includes(edge.type)||!['normal','dotted'].includes(edge.stroke))warnings.add('Nonstandard connectors were simplified.')
    lines.push(`${ids.get(edge.start)} ${arrow} ${ids.get(edge.end)}${edge.text||style?':':''}${edge.text?' '+quote(decode(edge.text)):''}${style}`)
  }
  if(m.callbacks.length||/^\s*(?:linkStyle|%%\{)/m.test(text))warnings.add('Callbacks, directives and link styling are not imported.')
  for(const link of m.links){
    try{lines.push(refLine(reference({title:link.id,node:ids.get(link.id),url:link.url}),true))}
    catch{warnings.add('Skipped an invalid or non-HTTP link.')}
  }
  return {ids,lines}
}

function sequence(text,warnings){
  const ids=new Map(),key=identifiers(),messages=[],labels=new Map()
  // Preserve single-level guarded paths as distinct edge groups. Unsupported
  // blocks retain their original markers as comments with a visible warning.
  const lines=text.split('\n').slice(1)
  let family=0,branch=0,nested=false,empty=false,count=0
  for(const raw of lines){
    const line=raw.trim()
    if(/^(?:loop|opt|par|and|critical|break|rect)\b/i.test(line))nested=true
    if(/^alt\b/i.test(line)){if(branch)nested=true;branch=1;count=0}
    else if(/^(?:else|end)\b/i.test(line)){
      if(!branch||!count)empty=true
      if(/^end\b/i.test(line))branch=0
      count=0
    }else if(/^([\w-]+?)\s*--?[>x)]/.test(line))count++
    if(/^(?:alt|else)(?:$|.* · )/i.test(line))nested=true
  }
  const flatten=nested||empty||!!branch
  branch=0
  function actor(id){
    if(!ids.has(id))ids.set(id,key(id))
    return ids.get(id)
  }
  for(const raw of lines){
    const line=raw.trim()
    if(!line||line.startsWith('%%'))continue
    const person=/^(?:actor|participant)\s+([\w-]+)(?:\s+as\s+(.+))?$/i.exec(line)
    if(person){actor(person[1]);labels.set(person[1],decode(person[2]||person[1]));continue}
    const guard=/^(alt|else)\s+(.+)$/i.exec(line)
    if(guard&&!flatten){
      if(branch)messages.push('}')
      else family++
      const name='az_alt_'+family+'_'+(++branch)
      messages.push(name+': '+quote('Alternative · '+decode(guard[2]))+' {','  shape: edge-group')
      continue
    }
    if(/^end$/i.test(line)&&branch&&!flatten){messages.push('}');branch=0;continue}
    const msg=/^([\w-]+?)\s*(--?>>?|--?[x)])[-+]?\s*([\w-]+)\s*:\s*(.*)$/.exec(line)
    if(msg){
      messages.push((branch?'  ':'')+`${actor(msg[1])} -> ${actor(msg[3])}: ${quote(decode(msg[4]))}${msg[2].startsWith('--')?' {style.stroke-dash: 4}':''}`)
      continue
    }
    if(/^(?:alt|else|loop|opt|par|and|end|activate|deactivate|autonumber|note|title|critical|break|rect)\b/i.test(line)){
      warnings.add('Sequence control blocks, notes and activation details are flattened into ordered messages.')
      messages.push('# '+line)
    }else throw Error('Unsupported sequence statement: '+line.slice(0,90))
  }
  if(!ids.size)throw Error('No sequence participants found.')
  return {ids,lines:[sequenceHeader,...[...ids].map(([id,k])=>`${k}: ${quote(labels.get(id)||id)}`),...messages]}
}

function architecture(text,warnings){
  const nodes=new Map(),edges=[]
  for(const raw of text.split('\n').slice(1)){
    const line=raw.trim()
    if(!line||line.startsWith('%%'))continue
    const n=/^(group|service|junction)\s+([\w-]+)(?:\(([\w:-]+)\))?(?:\[([^\]]*)\])?(?:\s+in\s+([\w-]+))?$/.exec(line)
    if(n){nodes.set(n[2],{id:n[2],group:n[1]==='group',icon:n[3],label:n[4]||n[2],parent:n[5]});continue}
    const e=/^([\w-]+)(?:\{group\})?:[LRTB]\s*(<?-->?)\s*[LRTB]:([\w-]+)(?:\{group\})?$/.exec(line)
    if(!e)throw Error('Unsupported architecture statement: '+line.slice(0,90))
    edges.push(e)
  }
  const lines=['flowchart LR']
  const emit=parent=>{
    for(const n of nodes.values())if(n.parent===parent){
      const title=n.label.replaceAll('"','#quot;')
      if(n.group){lines.push(`subgraph ${n.id}["${title}"]`);emit(n.id);lines.push('end')}
      else lines.push(`${n.id}["${title}"]`)
      if(n.icon?.includes(':'))lines.push(`%% @icon ${n.id} ${n.icon}`)
    }
  }
  emit()
  for(const [,a,arrow,b] of edges)lines.push(arrow==='<--'?`${b} --> ${a}`:`${a} ${arrow==='--'?'---':arrow} ${b}`)
  warnings.add('Architecture ports and built-in Mermaid symbols use automatic D2 layout and labeled boxes.')
  const result=flow(lines.join('\n'),warnings)
  if([...nodes.keys()].some(id=>!result.ids.has(id)))throw Error('Missing or circular architecture group.')
  return result
}

export async function convertMermaid(input){
  const raw=input.trim().replace(/\r\n?/g,'\n')
  const text=(raw.match(/^```mermaid\s+([\s\S]*?)\s*```$/i)?.[1]||raw).replace(/^---\n[\s\S]*?\n---\s*\n/,'').trim()
  const body=text.replace(/^(?:\s*%%[^\n]*\n)*/,'').trim()
  const warnings=new Set()
  let result
  if(/^(?:flowchart(?:-elk)?|graph)\b/i.test(body))result=flow(text,warnings)
  else if(/^sequenceDiagram\b/i.test(body))result=sequence(body,warnings)
  else if(/^architecture-beta\b/.test(body))result=architecture(body,warnings)
  else if(/^gantt\b/.test(body)){
    const schedule=body.split('\n').slice(1).join('\n')
    if(!schedule.trim())throw Error('The Gantt schedule is empty. Add its title or tasks below the gantt line.')
    warnings.add('Gantt schedule imported as an editable text block, not a timeline.')
    result={ids:new Map(),lines:['schedule: '+blockLiteral('text',schedule)]}
  }else throw Error('Expected a Mermaid flowchart, graph, architecture-beta, sequenceDiagram or Gantt schedule.')
  const {ids,lines}=result
  lines.push(...linkLines(text,ids,warnings,true))
  let code=lines.join('\n')+'\n'
  const scenes=readStory(text)
  if(scenes.length)code=writeStory(code,true,scenes.map(s=>({...s,ids:s.ids.map(id=>ids.get(id)||id)})))
  if(/^%% @ports|^%% @canvas/m.test(text))warnings.add('Custom port settings, locks and group dimensions are not transferred.')
  if(/^---/.test(raw)||/%%\{/.test(text))warnings.add('Mermaid configuration is replaced by D2 layout defaults.')
  const compiled=await runD2({text:code,check:true})
  const saved=text.match(/^%% @azweave (.+)$/m)
  if(saved){
    const positions=JSON.parse(saved[1]).positions||{},pins={}
    for(const n of compiled.shapes){
      const old=[...ids].find(([,value])=>value===n.id)?.[0],p=positions[old]
      if(!n.group&&Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))pins[n.id]=[Math.round(p[0]-n.width/2),Math.round(p[1]-n.height/2)]
    }
    if(Object.keys(pins).length)code=pin(code,pins)
    warnings.add('Manual positions are approximate; check spacing after conversion.')
  }
  return {text:code,warnings:[...warnings],idMap:Object.fromEntries(ids)}
}

// A link to a shape that is not in the diagram is left out. Dropping only its
// target would turn it into a link for the whole diagram.
function linkLines(text,ids,warnings,d2){
  const lines=[]
  for(const ref of references(text)){
    if(!ref.node||ids.has(ref.node))lines.push(refLine({...ref,node:ids.get(ref.node)},d2))
    else warnings.add(`The link "${ref.title}" points to a shape that is not in the diagram, so it was left out.`)
  }
  return lines
}
export {omittedRecords,omissionNotice,compiledD2Notice} from './export-omissions.mjs'
const escape=s=>s.replace(/\s+/g,' ').replace(/["<>|#;&`]/g,c=>`#${c.charCodeAt(0)};`)
export async function exportMermaid(text){
  const {shapes:nodes,edges,direction,sequence,boards}=await runD2({text,check:true})
  const key=identifiers(),ids=new Map(nodes.map(n=>[n.id,key(n.id)])),warnings=new Set()
  if(text.includes('# @explain ')&&blockInventory(text,nodes).explanations.length)
    warnings.add('Mermaid omits explanatory links. Keep the original source to preserve them.')
  if(/^# @flowchart /m.test(text))warnings.add('Mermaid omits explicit Start and End roles and swimlane ownership. Keep the D2 file to preserve them.')
  const lines=[sequence?'sequenceDiagram':`flowchart ${{right:'LR',left:'RL',up:'BT',down:'TD'}[direction]||'TD'}`]
  // A dot inside a quoted ID is not a path. Only a real group is a parent.
  const parents=hierarchy(new Map(nodes.map(n=>[n.id,n])))
  const parent=n=>parents.get(n.id).at(-1)||''
  const emit=(group='',indent='  ')=>{
    for(const n of nodes.filter(n=>parent(n)===group)){
      const id=ids.get(n.id),label=escape(n.label||n.id)
      if(sequence)lines.push(`${indent}participant ${id} as ${label}`)
      else if(n.group){
        lines.push(`${indent}subgraph ${id}["${label}"]`)
        emit(n.id,indent+'  ')
        lines.push(indent+'end')
      }else{
        const [a,b]=({circle:['((','))'],oval:['([','])'],diamond:['{','}'],cylinder:['[(',')]'],hexagon:['{{','}}']})[n.type]||['[',']']
        lines.push(`${indent}${id}${a}"${label}"${b}`)
      }
      if(n.icon){
        if(/^[\w-]+:[\w-]+$/.test(n.icon))lines.push(`%% @icon ${id} ${n.icon}`)
        warnings.add('Icons use portable text labels and local icon comments.')
      }
      if(n.language||/^sql[_-]table$/.test(n.type))warnings.add('Rich text, tables and code become plain labels.')
    }
  }
  let ordered
  if(sequence){
    try{
      ordered=parseSequence(text)
      verifySequence(ordered,{shapes:nodes,edges,sequence})
    }catch{
      ordered=null
      warnings.add('Unsupported sequence groups and styles are flattened. Keep the original D2 for editing.')
    }
  }
  if(ordered){
    for(const a of ordered.actors)lines.push('  participant '+ids.get(a.id)+' as '+escape(a.name))
    // Defer the closing marker until the next event identifies a sibling or an exit.
    let closed
    const finish=()=>{
      if(closed)lines.push('  end')
      closed=null
    }
    timeline(ordered,g=>{
      const sibling=closed?.family===g.family
      if(!sibling)finish()
      closed=null
      lines.push((sibling?'  else ':'  alt ')+escape(g.guard))
    },m=>{
      finish()
      for(const note of m.annotations)lines.push('  Note over '+ids.get(note.actor)+': '+escape(note.text))
      lines.push((m.group?'    ':'  ')+ids.get(m.src)+(m.reply?'-->>':'->>')+ids.get(m.dst)+': '+escape(m.label))
    },g=>{finish();closed=g})
    finish()
    if(ordered.spans.length)warnings.add('Activation spans are omitted. Keep the source diagram for these details.')
    if(ordered.groups.length)warnings.add('Mermaid preserves branch guards and chronology but omits the alternative title.')
  }else emit()
  for(const e of ordered?[]:edges){
    let a=ids.get(e.src),b=ids.get(e.dst)
    if(!a||!b){if(!sequence)warnings.add('Some generated connectors were omitted.');continue}
    const from=e.srcArrow!=='none',to=e.dstArrow!=='none'
    if(from&&!to)[a,b]=[b,a]
    const label=escape(e.label||'')
    if(sequence)lines.push(`  ${a}->>${b}: ${label}`)
    else lines.push(`  ${a} ${from&&to?'<-->':from||to?'-->':'---'}${label?`|"${label}"|`:''} ${b}`)
  }
  lines.push(...linkLines(text,ids,warnings))
  if(boards.length||/^# @story/m.test(text))warnings.add('Only the base diagram is exported. Boards, scenes and presenter notes are omitted.')
  warnings.add('Mermaid uses automatic layout and simplified styling.')
  const output=lines.join('\n')+'\n'
  if(!sequence)flow(output,new Set())
  return {text:output,warnings:[...warnings],idMap:Object.fromEntries(ids)}
}
