import createDOMPurify from 'dompurify'
import {webLink} from '../core/references.mjs'
import {linkedPage} from '../core/links.mjs'
import {escapeId} from '../core/svg-xml.mjs'

const safeId=/^[A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)*$/
const encode=id=>btoa(String.fromCharCode(...new TextEncoder().encode(escapeId(id))))
const svgNamespace='http://www.w3.org/2000/svg'
const embeddedImage=/^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,/i

// The text elements of a drawn Markdown label. D2 0.5 styles the runs of a line
// as <tspan> inside one <text>. D2 0.4 gave each run a <text> of its own.
export const markdownText=g=>[...g.querySelectorAll('text')].filter(t=>t.matches('.md-text')||t.querySelector('.md-text'))

// The editor supplies its icon catalog; the viewer has only the artwork used
// by this particular graph. Both sanitize before adopting any SVG into HTML.
export function buildDrawing(result,icon){
  // Parse directly into a sanitized SVG fragment. Resolve catalog IDs before
  // the URI check, so only embedded images ever reach the live document.
  const purifier=createDOMPurify(window)
  purifier.addHook('beforeSanitizeAttributes',image=>{
    if(image.localName!=='image')return
    const code=image.getAttribute('href')
    image.removeAttribute('xlink:href')
    const item=icon(code)
    if(item&&embeddedImage.test(item.src)){
      image.setAttribute('href',item.src)
      image.setAttribute('aria-label',item.title)
    }else if(!embeddedImage.test(code)){
      result.warnings.push(`Offline icon unavailable: ${code?.slice(0,70)}`)
      image.removeAttribute('href')
    }
  })
  const fragment=purifier.sanitize(result.svg.replace(/^\s*<\?xml\s[^?]*\?>/,''),{
    NAMESPACE:svgNamespace,RETURN_DOM_FRAGMENT:true,USE_PROFILES:{svg:true,svgFilters:true},
    FORBID_TAGS:['foreignObject','animate','set']
  })
  const root=fragment?.firstElementChild
  if(root?.localName!=='svg'||root.namespaceURI!==svgNamespace||root.nextElementSibling)throw Error('Invalid D2 SVG output.')
  for(const image of root.querySelectorAll('image:not([href])'))image.remove()
  for(const image of root.querySelectorAll('image[aria-label]'))image.setAttribute('role','img')
  // Links to boards become a property, so exported images never carry them.
  const pages=result.boardKeys||result.boards?.map(b=>b.key)||[]
  for(const link of root.querySelectorAll('a')){
    const address=link.getAttribute('href')||link.getAttribute('xlink:href'),url=webLink(address)
    const page=!url&&pages.length&&linkedPage(address,pages)
    if(page)for(const el of link.children)el.boardLink=page
    link.removeAttribute('xlink:href')
    if(url){
      link.setAttribute('href',url)
      link.setAttribute('target','_blank')
      link.setAttribute('rel','noopener noreferrer')
    }else link.replaceWith(...link.childNodes) // An empty <a> would still block selection.
  }
  const svg=document.adoptNode(root)
  const groups=new Map([...svg.querySelectorAll('g[class]')].map(g=>[g.classList[0],g]))
  const nodes=new Map(),boardLinks=new Map()
  for(const shape of result.shapes){
    const g=groups.get(encode(shape.id))
    if(!g)continue
    g.dataset.id=shape.id
    g.dataset.editable=String(safeId.test(shape.id)&&!shape.language&&shape.type!=='sql-table')
    g.classList.add(shape.group?'cluster':'node')
    if(shape.group)g.querySelector('text')?.classList.add('cluster-label')
    // A view's outline uses visible text rather than the Markdown source.
    if(shape.language==='markdown'){
      // Inline emphasis and links can split one line across several SVG text runs.
      const runs=markdownText(g)
      const first=runs.filter(t=>t.getAttribute('y')===runs[0].getAttribute('y'))
      shape.viewTitle=first.map(t=>t.textContent).join('').trim()||shape.id
    }
    g.d2Shape=shape
    if(g.boardLink)boardLinks.set(shape.id,g.boardLink)
    nodes.set(shape.id,shape)
  }
  svg.d2={nodes,edges:result.edges.map(e=>({...e,group:groups.get(encode(e.id))})),world:svg.querySelector('.d2-svg')||svg}
  for(const {id,group} of svg.d2.edges)for(const el of group?.children||[])if(el.boardLink)boardLinks.set(id,el.boardLink)
  svg.d2.boardLinks=boardLinks
  svg.d2.routing=result.routing
  svg.d2.placedLabels=new Set(result.placedLabels)
  return svg
}
