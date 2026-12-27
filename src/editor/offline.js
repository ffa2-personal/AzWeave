import {D2} from '@d2lang/d2'
import worker from '@d2lang/d2/worker' with {type:'text'}
import {resolveView} from '../core/visibility.mjs'
import {routeBoard,boardInventory} from '../core/board.mjs'
import {fileBudget} from '../core/connector-router.mjs'
import {sizePeople} from '../core/person-size.mjs'
import {webLink} from '../core/references.mjs'
import {buildDrawing} from './drawing.js'
import {setupExplorer} from './explorer.js'
import {setupOutline} from './studio-outline.js'

// Full is the exact exported drawing. Only changed projections need the
// embedded ELK worker; it receives generated, opaque item keys and captions.
let engine
async function project(text,byKey,clear){
  // Chromium blocks D2's default blob module worker on an opaque file://
  // origin. The package's standalone worker can run directly from data:.
  engine??=new D2({workerURL:'data:text/javascript;charset=utf-8,'+encodeURIComponent(worker)})
  const {diagram,renderOptions}=await sizePeople(engine,text,{layout:'elk',pad:32},await engine.compile(text,{layout:'elk',pad:32}))
  const groups=new Set()
  for(const key of byKey.keys()){
    const dot=key.lastIndexOf('.')
    if(dot>=0)groups.add(key.slice(0,dot))
  }
  const routing=clear?routeBoard(diagram,new Map(),{left:fileBudget},null,fileBudget)?.report:null
  return {...boardInventory(diagram,groups),routing,svg:await engine.render(diagram,renderOptions)}
}

function start({name,shapes,edges,icons,presets,routing,refs,svg,explanations}){
  const artwork=new Map(icons)
  const icon=code=>artwork.get(code)
  if(shapes.some(s=>s.label===null)||edges.some(e=>e.label===null)){
    const drawing=buildDrawing({svg,shapes,edges,warnings:[]},icon)
    const caption=g=>[...g.querySelectorAll('text.md-text')].map(t=>t.textContent).join(' ').replace(/\s+/g,' ').trim()
    for(const g of drawing.querySelectorAll('g[data-id]')){
      if(g.d2Shape?.label===null){
        // Only the sanitized, already visible graphic travels with an offline
        // viewer. Keep Markdown comments and link destinations out of its data.
        g.d2Shape.label=caption(g)
        g.d2Shape.publicMarkdown=g.querySelector('svg:has(.md-native)')
      }
    }
    for(const [i,{group}] of drawing.d2.edges.entries())if(edges[i].label===null)edges[i].label=group?caption(group):''
  }
  const explorer=setupExplorer({
    project,
    outline:setupOutline({icon,description:(_,node)=>node.description}),
    selectView:({nodes},view,extra)=>resolveView(nodes,presets[view],extra),
    buildD2(result,byKey){
      const drawing=buildDrawing(result,icon)
      // ELK sized and positioned a placeholder. Put the original sanitized
      // block at that position, including headings, lists and table cells.
      if(byKey)for(const group of drawing.querySelectorAll('g.node[data-id]')){
        const block=byKey.get(group.dataset.id)?.publicMarkdown
        if(!block)continue
        const copy=block.cloneNode(true),{x,y}=group.d2Shape.pos
        copy.setAttribute('x',x)
        copy.setAttribute('y',y)
        group.replaceChildren(copy)
      }
      return drawing
    }
  })
  document.title=name+' · AzWeave'
  document.querySelector('#exploreTitle').textContent=name.replace(/\.(d2|azweave)$/i,'')
  const dialog=document.querySelector('#explorer')
  dialog.oncancel=event=>event.preventDefault()
  const links=document.querySelector('#viewerLinks')
  for(const {title,url,node} of refs){
    const href=webLink(url)
    if(!href)continue
    const link=document.createElement('a')
    link.href=href
    link.rel='noopener noreferrer'
    link.target='_blank'
    link.textContent=title+' ↗'
    link.title=node?`${node} · ${href}`:href
    links.append(link)
  }
  links.hidden=!links.querySelector('a')
  explorer.update(name,{d2:{nodes:new Map(shapes.map(s=>[s.id,s])),edges,routing,content:{explanations},boards:new Map()}},svg)
  explorer.open()
}
const data=document.querySelector('#viewerGraph').textContent
if(data.startsWith('{'))start(JSON.parse(data))
