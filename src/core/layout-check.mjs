import {collisions,pathPoints} from './collisions.mjs'
import {pins} from './d2-source.mjs'
import {readableWindow,wideDrawing} from './legibility.mjs'
import {d2Icon} from './azure.js'
import {blankIcon} from './blank-icon.mjs'
import {escapeId,decodeXml as decode} from './svg-xml.mjs'
import {textWidth} from './text-width.mjs'

// Node has no DOM, so read geometry from the SVG text D2 just rendered.
// Everything stays in the nested <svg>'s viewBox units, which are the same
// units as runD2's shape positions, so no offset is applied anywhere.
// btoa takes one character per byte, so encode the ID as UTF-8 first.
const encode=id=>btoa(Array.from(new TextEncoder().encode(escapeId(id)),byte=>String.fromCharCode(byte)).join(''))
const tag=/<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g
function attributes(source){
  const out={}
  for(const [,key,a,b] of source.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))out[key]=a??b
  return out
}
const box=(a,id)=>({id,x:+a.x,y:+a.y,width:+a.width,height:+a.height})
const finite=b=>[b.x,b.y,b.width,b.height].every(Number.isFinite)

// Group the drawing's elements under the first class of each top-level <g>:
// D2 names it with the base64 of the shape or connection ID. A <g> with no
// class only wraps others (lines that share a shaft) and is looked through.
function elements(svg){
  const groups=new Map()
  // Read around comments, styles, scripts and embedded HTML; nothing is rewritten.
  const comments=[...svg.matchAll(/<!--[\s\S]*?-->/g)].map(m=>[m.index,m.index+m[0].length])
  const ignored=['marker','mask','defs','svg','style','foreignObject','script']
  const open=[]
  let depth=0,current,skip=0,veil
  for(const match of svg.matchAll(tag)){
    const [,close,name,source,empty]=match
    if(comments.some(([from,to])=>match.index>=from&&match.index<to))continue
    // Marker and mask children are definitions, not drawn geometry. Markdown
    // sits in its own <svg> with local coordinates, inside the shape's box.
    if(name==='svg'&&!current)continue
    if(ignored.includes(name)){
      if(!empty)skip+=close?-1:1
      continue
    }
    if(skip)continue
    if(name==='g'){
      if(close){
        if(open.pop())veil=undefined
        else if(--depth===0)current=null
      }else if(!empty){
        const given=depth?null:attributes(source),key=given?.class?.trim().split(/\s+/)[0]
        open.push(!depth&&!key)
        if(open.at(-1))veil=given.mask
        if(open.at(-1)||depth++)continue
        if(!groups.has(key))groups.set(key,current=[])
      }
      continue
    }
    if(close||!current)continue
    const item={name,depth,...(veil?{mask:veil}:{}),...attributes(source)}
    if(name==='text'&&!empty){
      const end=svg.indexOf('</text>',match.index)
      const inner=svg.slice(match.index+match[0].length,end<0?undefined:end)
      item.lines=(inner.includes('<tspan')?inner.split(/<tspan\b[^>]*>/).slice(1):[inner]).map(s=>decode(s.split(/<[^>]*>/).join('')))
    }
    current.push(item)
  }
  return groups
}

// Without a font to measure with, add up the width of each character in D2's
// Source Sans Pro, with a 0.8 em ascent and 1.15 em between baselines. Titles
// of leaf shapes are bold. D2 marks text in its fixed-width font (style.font:
// mono) with text-mono, text-mono-bold or text-mono-italic.
function textBox(el,id){
  const size=+/font-size:\s*([\d.]+)px/.exec(el.style||'')?.[1]||16
  const anchor=/text-anchor:\s*(\w+)/.exec(el.style||'')?.[1]||'start'
  const lines=el.lines?.length?el.lines:['']
  const heavy=/(^|\s)text-bold(\s|$)/.test(el.class||'')
  const fixed=/(^|\s)text-mono(-\w+)?(\s|$)/.test(el.class||'')
  const width=Math.max(...lines.map(s=>textWidth(s,size,heavy,fixed)))
  const x=+el.x-(anchor==='middle'?width/2:anchor==='end'?width:0)
  return {id,x,y:+el.y-size*.8,width,height:size*(1+(lines.length-1)*1.15)}
}
const within=(a,b,slack=1)=>a.x>=b.x-slack&&a.y>=b.y-slack&&a.x+a.width<=b.x+b.width+slack&&a.y+a.height<=b.y+b.height+slack

export function drawingGeometry({svg,shapes,edges}){
  const nested=/<svg\b[^>]*\bclass="[^"]*\bd2-svg\b[^"]*"[^>]*>/.exec(svg)?.[0]
  const view=(/\bviewBox="([^"]+)"/.exec(nested||svg)?.[1]||'').trim().split(/[\s,]+/).map(Number)
  if(view.length!==4||!view.every(Number.isFinite))throw Error('Unexpected D2 SVG output.')
  const bounds={x:view[0],y:view[1],width:view[2],height:view[3]}
  const groups=elements(svg),paths=[],labels=[],nodes=[],icons=[],skipped=[]
  for(const shape of shapes){
    const own={id:shape.id,x:shape.pos.x,y:shape.pos.y,width:shape.width,height:shape.height}
    if(!shape.group)nodes.push(own)
    for(const el of groups.get(encode(shape.id))||[]){
      if(el.name==='text'){
        // A title inside its own leaf box is already covered by the node check.
        const label=textBox(el,shape.id)
        if(finite(label)&&label.width&&(shape.group||!within(label,own)))labels.push(label)
      }else if(el.name==='image'&&el.depth===1&&!shape.group&&finite(box(el)))icons.push({...box(el,shape.id),node:own})
    }
  }
  for(const {id,src,dst} of edges){
    const items=groups.get(encode(id))||[]
    const path=items.find(el=>el.name==='path'&&/(^|\s)connection(\s|$)/.test(el.class||''))
    const points=path?.d&&!path.transform?pathPoints(path.d):null
    if(!points){
      skipped.push(id)
      continue
    }
    paths.push({id,src,dst,masked:'mask' in path,parts:points.slice(1).map((p,i)=>[points[i],p])})
    for(const [i,el] of items.entries()){
      if(el.name!=='text')continue
      const wash=items[i-1]?.name==='rect'&&/(^|\s)edge-label-wash(\s|$)/.test(items[i-1].class||'')?box(items[i-1],id):null
      const label=wash&&finite(wash)?{...wash,caption:true}:textBox(el,id)
      if(finite(label)&&label.width)labels.push(label)
    }
  }
  return {bounds,paths,labels,nodes,icons,skipped}
}

const kinds={'Line near label':'label-crossed','Line through node':'edge-through-node','Overlapping labels':'overlap',
  'Caption over node':'overlap','Crossing':'edge-crossing','Crossing on bend':'crossing-on-bend','Shared route':'shared-route'}
const lineKinds=new Set(['label-crossed','edge-through-node','crossing-on-bend','shared-route'])
// D2's engines pad a container 30 to 60 units per side, so twice the widest
// automatic padding (240 across one axis) that also leaves the contents under
// half that axis only happens with an explicit size or an overlong title.
const slack=240,occupied=.5
// D2 caps a leaf icon at 64 units. With a short label the icon fills about a
// fifth of its box (41 in 81x96); under a tenth it reads as a speck, as does
// anything below 24 units at fit-to-screen size.
const iconShare=.1,iconSide=24
const limit=100

// board: result is one child board, with its own direction and no manual positions.
export function layoutIssues(result,text='',board=false){
  const {shapes,edges}=result
  if(result.sequence)return {issues:[],total:0,crossings:[],crossingTotal:0,notes:['Sequence diagrams are not checked.']}
  const geometry=drawingGeometry(result)
  const shapeIds=new Set(shapes.map(s=>s.id)),edgeById=new Map(edges.map(e=>[e.id,e])),byId=new Map(shapes.map(s=>[s.id,s]))
  const pinned=board?[]:Object.keys(pins(text)).filter(id=>shapeIds.has(id))
  const vertical=board?!/^(?:right|left)$/.test(result.direction):!/^direction:\s*(?:right|left)\b/m.test(text)
  const at=board?"the board's":'the root'
  const turn=vertical?'right':'down'
  // Advice to add the routing line is for a source that has not chosen yet.
  const chosen=!!result.routing||!!result.unroutable||/^# @routing /m.test(text)
  const issues=[],seen=new Set(),crossed=new Map()
  function add(kind,ids,message,action,fix){
    const key=kind+'\n'+[...ids].sort().join('\n')
    if(seen.has(key))return
    seen.add(key)
    issues.push({kind,shapes:ids.filter(id=>shapeIds.has(id)),edges:ids.filter(id=>edgeById.has(id)),message,action,fix})
  }
  const ends=ids=>[...new Set(ids.flatMap(id=>edgeById.has(id)?[edgeById.get(id).src,edgeById.get(id).dst]:[id]))]
  const quote=ids=>ids.map(id=>`"${id}"`).join(', ')
  // Pinned nodes bypass the layout engine, so releasing them is the first fix to try.
  function unpin(ids){
    const held=ends(ids).filter(id=>pinned.some(p=>p===id||p.startsWith(id+'.')))
    return held.length?`Remove ${quote(held)} from the "# @azweave" positions line, or delete that line, so the layout engine places and routes them again.`:null
  }
  for(const {kind,ids} of collisions(geometry.paths,geometry.labels,geometry.nodes)){
    const [a,b]=ids,mapped=kinds[kind]||kind.toLowerCase().replace(/\s+/g,'-'),free=unpin(ids)
    const fixed=(action,fix)=>free?['unpin',free]:[action,fix]
    if(kind==='Line near label'){
      const title=byId.get(b)?.label||edgeById.get(b)?.label||''
      const owner=a===b?'its own label':shapeIds.has(b)?`the ${byId.get(b).group?'title':'label'} of "${b}"`:`the label of connection "${b}"`
      const side=shapeIds.has(b)&&vertical
      add(mapped,ids,`Connection "${a}" runs through ${owner}${title?` (${JSON.stringify(title)})`:''}.`,...fixed(side?'direction':'shorten-label',
        side?`Set ${at} "direction: ${turn}" so the connection enters from the side, clear of the title. Otherwise move the title with "label.near: top-left".`:
          `Shorten the label${title?` ${JSON.stringify(title)}`:''}, or move a shape title with "label.near". If lines still cross it, try "direction: ${turn}".`))
    }else if(kind==='Line through node')
      add(mapped,ids,`Connection "${a}" passes through "${b}", which it does not connect.`,...fixed('group',
        `Put the endpoints of "${a}" in one container and "${b}" outside it, or declare "${b}" after them. Otherwise try ${at} "direction: ${turn}".`))
    else if(kind==='Overlapping labels'||kind==='Caption over node')
      add(mapped,ids,kind==='Caption over node'?`The label of connection "${a}" covers "${b}".`:`The labels of "${a}" and "${b}" overlap.`,...fixed('shorten-label',
        `Shorten the label${edgeById.get(a)?.label?` ${JSON.stringify(edgeById.get(a).label)}`:''}, or separate the two with "direction: ${turn}" or a "near" placement.`))
    else if(kind==='Crossing'){
      // Two lines crossing on straight runs stay readable: information, no fix.
      const key=[a,b].sort().join('\n')
      if(!crossed.has(key))crossed.set(key,{kind:mapped,shapes:[],edges:[a,b],message:`Connections "${a}" and "${b}" cross.`})
    }else if(kind==='Crossing on bend')
      add(mapped,ids,`Connections "${a}" and "${b}" cross where one of them bends.`,...fixed(chosen?'direction':'routing',
        chosen?`Try "direction: ${turn}", or group the endpoints so the routes separate.`:
          `Add a "# @routing clear" line so lines cross on straight runs, or try "direction: ${turn}".`))
    else if(kind==='Shared route')
      add(mapped,ids,`Connections "${a}" and "${b}" run along the same line and read as one.`,...fixed('direction',
        `Try "direction: ${turn}", or group the endpoints so the routes separate.`))
    else add(mapped,ids,`${kind}: ${quote(ids)}.`,...fixed('direction',`Try "direction: ${turn}" or shorter labels.`))
  }
  // Manual positions can stack leaves that an engine would have kept apart.
  for(const [i,a] of geometry.nodes.entries())for(const b of geometry.nodes.slice(i+1)){
    if(a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y)
      add('overlap',[a.id,b.id],`"${a.id}" and "${b.id}" overlap.`,unpin([a.id,b.id])?'unpin':'near',
        unpin([a.id,b.id])||`Remove the "near" or fixed size that stacks "${a.id}" on "${b.id}".`)
  }
  const parent=id=>{
    let end=id.lastIndexOf('.')
    while(end>0&&!shapeIds.has(id.slice(0,end)))end=id.lastIndexOf('.',end-1)
    return end>0?id.slice(0,end):null
  }
  for(const group of shapes.filter(s=>s.group)){
    const items=shapes.filter(s=>parent(s.id)===group.id)
    const span=(pos,size)=>Math.max(...items.map(s=>s.pos[pos]+s[size]))-Math.min(...items.map(s=>s.pos[pos]))
    const wide=span('x','width'),tall=span('y','height')
    const loose=(inner,outer)=>outer-inner>slack&&inner<outer*occupied
    if(!loose(wide,group.width)&&!loose(tall,group.height))continue
    const long=(group.label||'').length*14>wide+slack
    add('oversized-container',[group.id],`"${group.id}" is ${Math.round(group.width)}x${Math.round(group.height)} but its contents span ${Math.round(wide)}x${Math.round(tall)}.`,
      long?'shorten-label':'resize',long?`Shorten the title ${JSON.stringify(group.label)} so the container fits its contents.`:
        `Remove the explicit width and height (or the "# @canvas" size) from "${group.id}", or move unrelated shapes out of it.`)
  }
  for(const icon of geometry.icons){
    const {node}=icon,side=Math.min(icon.width,icon.height)
    if(side>=iconSide&&icon.width*icon.height>=node.width*node.height*iconShare)continue
    const long=(byId.get(icon.id).label||'').length*8>node.width*.6
    add('tiny-icon',[icon.id],`The ${Math.round(icon.width)}x${Math.round(icon.height)} icon of "${icon.id}" sits in a ${Math.round(node.width)}x${Math.round(node.height)} box.`,
      long?'shorten-label':'resize',long?`Shorten the label ${JSON.stringify(byId.get(icon.id).label)}, or use "shape: image" for a standalone icon with the label beneath.`:
        `Remove the explicit width and height from "${icon.id}", or use "shape: image" for a standalone icon with the label beneath.`)
  }
  const wide=!board&&wideDrawing(result.svg)
  if(wide)add('too-wide',[],`The drawing is ${wide.width}x${wide.height}, so its smallest text is only about ${wide.pixels} px high when fitted across a ${readableWindow[0]} px window.`,
    'reflow','Change the direction, break long labels over two lines, or stack containers. Render it again and look at the picture.')
  if(board&&result.small){
    const {ids,pixels}=result.small
    add('small-text',ids,`Text is only about ${pixels} px high when this board is fitted to a ${readableWindow.join(' × ')} window: ${quote(ids.slice(0,10))}${ids.length>10?` and ${ids.length-10} more`:''}.`,
      'split','Split the board into smaller ones. Move long code to a separate file, or attach it to its component as a snippet.')
  }
  const notes=[],unrouted=(result.routing?.unrouted||[]).filter(id=>edgeById.has(id))
  if(geometry.skipped.length)notes.push(`Not measured: ${quote(geometry.skipped)}.`)
  // What the router could not do on a board, each kind in its own words.
  function told(report,where=''){
    const start=text=>where?where+text[0].toLowerCase()+text.slice(1):text
    const drawn=ids=>`${ids.length>1?'They are':'It is'} drawn as without the router.`
    const why=id=>report.reasons?.[id]||{reason:'path'},of=reason=>(report.unrouted||[]).filter(id=>why(id).reason===reason)
    const path=of('path'),spent=of('budget'),full=new Map()
    for(const id of of('places')){
      const key=JSON.stringify([why(id).box,!!why(id).shape,!!why(id).loop])
      full.set(key,[...(full.get(key)||[]),id])
    }
    if(path.length)notes.push(start(`No clear path for ${quote(path)}. ${drawn(path)}`))
    for(const [key,ids] of full){
      const [box,shape,loop]=JSON.parse(key)
      notes.push(start(loop?`No free corner of "${box}" for the self-connection${ids.length>1?'s':''} ${quote(ids)}. ${drawn(ids)}`:
        shape?`"${box}" has limited attachment points. None were available for ${quote(ids)}. ${drawn(ids)} Try a rectangle or move the label.`:
          `No available attachment point on "${box}" for ${quote(ids)} with 12 units between line ends. ${drawn(ids)}`))
    }
    if(spent.length)notes.push(start(`The routing limit was reached: ${spent.length} connection${spent.length>1?'s':''} kept the original route. Consider splitting the diagram into smaller files.`))
    if(report.hurried?.length)notes.push(start(`To stay within the routing budget, ${report.hurried.length} connection${report.hurried.length>1?'s were':' was'} routed with a quicker search and may bend more than needed.`))
    if(report.close?.length)notes.push(start(`Check ${quote(report.close)} for gaps of less than 6 units from a shape.`))
    if(report.relaxed?.length)notes.push(start(`Check ${quote(report.relaxed)} for shared lines, tight bends or obscured captions.`))
    if(report.missed?.length)notes.push(start(`No room on the line for the caption of ${quote(report.missed)}.`))
    if(report.left?.length)notes.push(start(`Connections to a table, a class or a sequence diagram are left to the layout engine: ${quote(report.left)}.`))
  }
  if(result.routing)told(result.routing)
  if(result.unroutable)notes.push('This board is drawn by the layout engine: the router does not route it.')
  for(const board of result.boards||[])told(board,`On board "${board.title}": `)
  if(!chosen&&issues.some(i=>lineKinds.has(i.kind)))
    notes.push('A "# @routing clear" line reroutes connections around boxes, titles and captions without moving a shape.')
  for(const w of result.warnings||[])if(w.code==='unsupported-link')notes.push(w.message)
  if(result.skippedBoards)notes.push(`Only the base board is checked. Child boards skipped for routing and rendering: ${result.skippedBoards}.`)
  else if(result.boards?.length)notes.push('Only the base board is checked.')
  if(issues.length>limit)notes.push(`Showing the first ${limit} of ${issues.length} issues.`)
  if(crossed.size>limit)notes.push(`Showing the first ${limit} of ${crossed.size} crossings.`)
  return {issues:issues.slice(0,limit),total:issues.length,crossings:[...crossed.values()].slice(0,limit),crossingTotal:crossed.size,
    ...(result.routing?{routing:result.routing.engine,unrouted}:{}),notes}
}

// A standalone image: bundled artwork inlined, nothing fetched when it is opened.
export function portableSvg(svg,scale=1,longest=1600){
  const warnings=[],blank=new Set()
  let out=svg.replace(/(<image\b[^>]*?\bhref=")([^"]*)(")/g,(all,before,code,after)=>{
    const item=d2Icon(decode(code))
    if(item?.src===blankIcon)blank.add(item.code)
    if(item)return before+item.src+after
    if(/^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,/i.test(code))return all
    warnings.push(`Offline icon unavailable: ${code.slice(0,70)}`)
    return before+after
  })
  if(blank.size)warnings.push(`These icons are blank because the Microsoft artwork had not been downloaded when AzWeave started: ${[...blank].join(', ')}. It downloads in the background. Restart the MCP connection in a minute to see them.`)
  const root=/<svg\b[^>]*>/.exec(out)
  const view=(/\bviewBox="([^"]+)"/.exec(root?.[0]||'')?.[1]||'').trim().split(/[\s,]+/).map(Number)
  if(view.length!==4||!view.every(Number.isFinite))throw Error('Unexpected D2 SVG output.')
  const factor=Math.min(scale,longest/Math.max(view[2],view[3]))
  const width=Math.max(1,Math.round(view[2]*factor)),height=Math.max(1,Math.round(view[3]*factor))
  if(!/\swidth="/.test(root[0]))out=out.slice(0,root.index+4)+` width="${width}" height="${height}"`+out.slice(root.index+4)
  return {svg:out,width,height,warnings}
}
