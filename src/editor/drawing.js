import DOMPurify from 'dompurify'
import {webLink} from '../core/references.mjs'
import {escapeId} from '../core/svg-xml.mjs'

const safeId=/^[A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)*$/
const encode=id=>btoa(String.fromCharCode(...new TextEncoder().encode(escapeId(id))))

// The editor supplies its icon catalog; the viewer has only the artwork used
// by this particular graph. Both sanitize before adopting any SVG into HTML.
export function buildDrawing(result,icon){
  const xml=new DOMParser().parseFromString(result.svg,'image/svg+xml')
  const root=xml.documentElement
  if(root.localName!=='svg')throw Error('Invalid D2 SVG output.')
  for(const image of root.querySelectorAll('image')){
    const code=image.getAttribute('href')
    const item=icon(code)
    if(item){
      image.setAttribute('href',item.src)
      image.setAttribute('aria-label',item.title)
    }else if(!/^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,/i.test(code)){
      result.warnings.push(`Offline icon unavailable: ${code?.slice(0,70)}`)
      image.remove()
    }
  }
  DOMPurify.sanitize(root,{IN_PLACE:true,USE_PROFILES:{svg:true,svgFilters:true},FORBID_TAGS:['foreignObject','animate','set']})
  for(const link of root.querySelectorAll('a')){
    const url=webLink(link.getAttribute('href')||link.getAttribute('xlink:href'))
    link.removeAttribute('xlink:href')
    if(url){
      link.setAttribute('href',url)
      link.setAttribute('target','_blank')
      link.setAttribute('rel','noopener noreferrer')
    }else link.removeAttribute('href')
  }
  const svg=document.adoptNode(root)
  const groups=new Map([...svg.querySelectorAll('g[class]')].map(g=>[g.classList[0],g]))
  const nodes=new Map()
  for(const shape of result.shapes){
    const g=groups.get(encode(shape.id))
    if(!g)continue
    g.dataset.id=shape.id
    g.dataset.editable=String(safeId.test(shape.id)&&!shape.language&&shape.type!=='sql-table')
    g.classList.add(shape.group?'cluster':'node')
    if(shape.group)g.querySelector('text')?.classList.add('cluster-label')
    g.d2Shape=shape
    nodes.set(shape.id,shape)
  }
  svg.d2={nodes,edges:result.edges.map(e=>({...e,group:groups.get(encode(e.id))})),world:svg.querySelector('.d2-svg')||svg}
  svg.d2.routing=result.routing
  return svg
}
