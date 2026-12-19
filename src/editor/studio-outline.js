import {d2Icon} from '../core/azure.js'
import {catalogEntry} from '../intelligence/services.mjs'
import {$,add,button,tool,link,nodeNames,connectionLabel} from './studio-controls.js'

// Keep the original Explorer's folding, search, perspective and export state.
// The detail panel addresses the base diagram, even in a filtered projection.
export function setupOutline({locate,selected}){
  const side=$('#exploreSide'),head=$('#explorer .panelHead')
  const fit=()=>$('#exploreFit').click()
  const fitHeader=tool(head,'Fit view to canvas',fit,'Scan')
  const toggle=tool(head,'Toggle outline',()=>show(side.hidden),'PanelRight')
  function show(visible){
    side.hidden=!visible
    toggle.setAttribute('aria-pressed',String(visible))
    if($('#explorer').open)fit()
  }
  const narrow=matchMedia('(max-width:800px)')
  narrow.addEventListener('change',()=>show(!narrow.matches))
  show(!narrow.matches)
  $('#closeExplore').before(fitHeader,toggle)
  const title=add(side,'div','inspectorTop','Outline')
  tool(title,'Hide outline',()=>toggle.click(),'PanelRight')
  side.prepend(title)
  $('#findComponent').after($('#exploreInfo'))
  const detail=add(side,'div','piece')
  $('#exploreList').after(detail)
  const actions=add(side,'div','outlineActions')
  actions.append($('#foldAll'),$('#unfoldAll'),$('#resetView'),$('#exploreTools'))
  const zoom=add($('#exploreMain'),'div','outlineZoom')
  zoom.append($('#exploreMinus'),$('#exploreFit'),$('#explorePlus'))
  $('#exploreFit').setAttribute('aria-label','Fit view')
  tool(zoom,'Fit view to canvas',fit,'Scan')
  const legend=add($('#exploreMain'),'div','legend')
  return ({graph,projection,selected:active,nodeElements:elements,edgeElements,action})=>{
    const id=active??selected()?.id
    const node=graph.nodes.get(id)
    const name=nodeNames(graph.nodes)
    const path=edge=>connectionLabel(edge,name)
    const count=[...projection.visible.values()].filter(n=>!n.group||n.folded).length
    legend.textContent=`${count} nodes  ·  ${projection.links.length} connections`
    function revealDetail(){
      if(side.hidden)show(true)
      detail.scrollIntoView({block:'nearest'})
    }
    function inspectEdges(edges){
      for(const el of elements.values())el.classList.remove('outlineSelected','located')
      for(const item of $('#exploreList').querySelectorAll('[aria-pressed]'))item.setAttribute('aria-pressed','false')
      for(const el of edgeElements.values())el?.classList.remove('outlineSelected')
      detail.replaceChildren()
      detail.hidden=false
      for(const edge of edges){
        edgeElements.get(edge.id)?.classList.add('outlineSelected')
        add(detail,'b','',edge.label||'Connection')
        add(detail,'p','',path(edge))
        button(detail,'Inspect in Design',()=>locate({edge:edge.id}),'Pencil','outline')
      }
      revealDetail()
    }
    if(action==='render')for(const {originals} of projection.links){
      const el=edgeElements.get(originals[0].id)
      if(!el)continue
      el.setAttribute('role','button')
      el.setAttribute('tabindex','0')
      el.setAttribute('aria-label',originals.map(e=>`${path(e)} · ${e.label||e.id}`).join(', '))
      el.onclick=e=>{if(!e.target.closest('a'))inspectEdges(originals)}
      el.onkeydown=e=>{
        if(!e.target.closest('a')&&['Enter',' '].includes(e.key)){e.preventDefault();inspectEdges(originals)}
      }
    }
    for(const el of edgeElements.values())el?.classList.remove('outlineSelected')
    for(const item of $('#exploreList').querySelectorAll('[data-component]')){
      const key=item.dataset.component
      item.setAttribute('aria-pressed',String(key===id))
      if(item.querySelector('img'))continue
      const logo=d2Icon(graph.nodes.get(key)?.icon)
      if(!logo)continue
      const img=new Image()
      img.src=logo.src;img.alt=''
      item.prepend(img)
    }
    for(const [key,el] of elements)el.classList.toggle('outlineSelected',key===id)
    detail.replaceChildren()
    detail.hidden=!node||!projection.visible.has(id)
    if(!projection.visible.size&&side.hidden)show(true)
    if(action==='render'&&!active&&selected()?.src&&edgeElements.has(id))return inspectEdges([selected()])
    if(detail.hidden)return
    add(detail,'b','',node.label||id)
    const service=graph.model?.services.find(item=>item.id===id)
    add(detail,'p','',catalogEntry(service?.catalogId)?.description||id)
    for(const edge of graph.edges){
      if(edge.src!==id&&edge.dst!==id)continue
      if(!projection.visible.has(edge.src)||!projection.visible.has(edge.dst))continue
      link(detail,edge.label||'Connection',path(edge),()=>inspectEdges([edge]),'MoveRight')
    }
    button(detail,'Inspect in Design',()=>locate({node:id}),'Pencil','outline')
    if(action==='select')revealDetail()
  }
}
