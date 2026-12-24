import {d2Icon} from './azure.js'
import {webLink} from './references.mjs'
import {decodeXml} from './svg-xml.mjs'
import {views,viewEvidence} from './architecture-views.mjs'
import {catalogEntry} from '../intelligence/services.mjs'

export const viewerWarning='Recipients can reveal the entire base diagram, including collapsed groups and filtered content. The file includes reference links and reasons for including components in each view. Use a view SVG or PNG to share only what is visible.'

// Both callers supply D2 output. Remove unresolved file and image references
// before packaging it. The viewer also sanitizes every drawing before display.
function publicDrawing(svg,includeIcon){
  return svg.replace(/<(a|image)\b[^>]*>/gi,(tag,kind)=>tag.replace(/\s+(?:xlink:)?href="([^"]*)"/gi,(attr,value)=>{
    if(kind==='a')return webLink(decodeXml(value))?attr:''
    return /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,/i.test(value)||includeIcon(value)?attr:''
  }))
}

export function offlineViewer(template,name,result){
  if(result.sequence||!result.shapes.length)throw Error('Explore needs a non-empty base architecture diagram.')
  if(!Array.isArray(result.baseRefs)||!Array.isArray(result.markdownEdges))
    throw Error('Restart AzWeave and refresh the preview before exporting an offline viewer.')
  const icons=new Map()
  function includeIcon(code){
    if(icons.has(code))return code
    const item=code&&d2Icon(code)
    if(!item)return
    icons.set(code,{src:item.src,title:item.title})
    return code
  }
  const descriptions=new Map(result.model?.services.map(s=>[s.id,catalogEntry(s.catalogId)?.description]))
  // Allowlist the public graph. Compiler fragments, editor DOM nodes, stories,
  // other boards, decisions, questions and private inputs never travel with it.
  // Markdown source can contain comments and private link destinations.
  // The reader recovers only the caption text drawn in the sanitized SVG.
  const markdown=new Set(result.markdownEdges)
  const shapes=result.shapes.map(({id,label,type,language,group,icon,pos,width,height})=>({
    id,label:language==='markdown'?null:label,type,language,group,icon:includeIcon(icon),description:descriptions.get(id),pos,width,height
  }))
  const edges=result.edges.map(({id,src,dst,label,srcArrow,dstArrow})=>({id,src,dst,label:markdown.has(id)?null:label,srcArrow,dstArrow}))
  const graph={nodes:new Map(shapes.map(s=>[s.id,s])),edges,model:result.model}
  const presets=Object.fromEntries(views.map(view=>[view,viewEvidence(graph,view)]))
  const routing=result.routing&&{unrouted:result.routing.unrouted,reasons:result.routing.reasons}
  const svg=publicDrawing(result.svg,includeIcon)
  const data={name,shapes,edges,icons:[...icons],presets,routing,refs:result.baseRefs,svg}
  // Only IDs already present in the public graph. Never serialize the block inventory.
  const links=result.content?.explanations?.filter(({from,to,broken})=>!broken&&graph.nodes.has(from)&&graph.nodes.has(to))
  if(links?.length)data.explanations=links.map(({from,to})=>({from,to}))
  // Inert JSON in its own script element. A literal '<' would let a label
  // close that element, and a replacement string would interpret '$&', etc.
  const marker='<!--AZWEAVE_GRAPH-->'
  if(!template.includes(marker))throw Error('Invalid offline viewer template. Run npm run build.')
  return template.replace(marker,()=>JSON.stringify(data).replaceAll('<','\\u003c'))
}
