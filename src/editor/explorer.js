import {withExplanations} from '../core/explanation-svg.mjs'
import {visibleGraph,projectionSource,hierarchy} from '../core/visibility.mjs'
import {checkDrawing,copyGeometry} from './diagram-checks.js'
import {isConflict} from '../core/collisions.mjs'
import {readableWindow} from '../core/legibility.mjs'
import {svgToPng} from './png.js'
import {basePage} from '../core/links.mjs'

const $=selector=>document.querySelector(selector)
function add(parent,tag,text){
  const el=document.createElement(tag)
  el.textContent=text
  parent.append(el)
  return el
}
function button(parent,text,onclick){
  const el=add(parent,'button',text)
  el.onclick=onclick
  return el
}
const title=node=>node.viewTitle||node.label?.replace(/\s+/g,' ')||node.id
const accessibleName=node=>title(node)===node.id?node.id:`${title(node)} (${node.id})`

// Only the editor imports these actions. The standalone viewer keeps the
// factual checks but has no preview to mutate or recommendations to apply.
export function routeActions(checks,{clean,applied,apply,restore,improve}){
  if(clean.adjusted){
    if(clean.original)button(checks,'Apply to preview',()=>apply(clean.xml))
    button(checks,'Restore routes',restore)
  }else if(clean.original&&applied)button(checks,'Restore original preview',()=>apply(null))
  else if(improve)button(checks,'Improve connectors',improve)
}

// Make an element open a page with the mouse or keyboard.
function openable(el,label,open){
  el.classList.add('boardLink')
  el.setAttribute('role','link')
  el.setAttribute('tabindex','0')
  el.setAttribute('aria-label',label)
  el.addEventListener('pointerdown',event=>event.stopPropagation())
  el.onclick=event=>{event.preventDefault();event.stopPropagation();open()}
  el.onkeydown=event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();event.stopPropagation();open()}}
}
export const pageTitle=(graph,key)=>key===basePage?'Base drawing':graph.boards.get(key).title
// D2 draws a link icon on the corner of each linked shape. Shapes themselves
// stay selectable, so only the icon opens the board.
export function linkIcons(svg,graph,open){
  const icons=new Map([...svg.querySelectorAll('g.appendix-icon')].map(el=>[(el.getAttribute('transform')||'').match(/-?[\d.]+/g)?.map(Number).join(),el]))
  for(const [id,key] of graph.boardLinks||[]){
    const shape=graph.nodes.get(id),el=shape&&icons.get([shape.pos.x+shape.width-16,shape.pos.y-16].join())
    if(el)openable(el,'Open board '+pageTitle(graph,key),()=>open(key))
  }
}

export function setupExplorer({project,selectView,buildD2,notify,applyGeometry,actions,outline:studioOutline}){
  const dialog=$('#explorer'),canvas=$('#exploreCanvas'),info=$('#exploreInfo'),view=$('#perspective')
  const list=$('#exploreList'),search=$('#findComponent'),flows=$('#flowDetails div'),checks=$('#geometryDetails div')
  let graph,original,ancestors,selection,projection,svg,token=0,scale=1,file,clean,fullCamera,selected
  const collapsed=new Set(),extra=new Set(),cache=new Map()
  const nodeElements=new Map(),edgeElements=new Map()
  let savedViews,page=basePage,trail=[]
  const pages=$('#boardPage'),back=$('#pageBack')
  const selectionFor=(extra=[])=>savedViews?.resolve(graph,view.value,extra)??selectView(graph,view.value,extra)
  function updateOutline(action){
    studioOutline?.({graph,projection,selected,nodeElements,edgeElements,action})
  }
  // Follow changes in the available drawing area until a person zooms or
  // locates an item. A return to Full should also respect this choice.
  let autoFit=true
  new ResizeObserver(()=>{
    if(autoFit&&dialog.open&&canvas.clientWidth&&canvas.clientHeight)fit()
  }).observe(canvas)
  function setScale(value){
    if(!svg)return
    const {width,height}=svg.viewBox.baseVal
    scale=Math.min(6,Math.max(.005,value))
    svg.setAttribute('width',width*scale)
    svg.setAttribute('height',height*scale)
    if(studioOutline){
      const percentage=Math.round(scale*100)+'%'
      $('#exploreFit').textContent=percentage
      $('#exploreFit').setAttribute('aria-label',percentage+' · Fit view')
    }
  }
  function fit(){
    if(!svg)return
    const {width,height}=svg.viewBox.baseVal
    autoFit=true
    setScale(Math.min(1.4,(canvas.clientWidth-10)/width,(canvas.clientHeight-10)/height))
  }
  function zoom(factor){
    if(!svg)return
    autoFit=false
    const x=canvas.scrollLeft+canvas.clientWidth/2,y=canvas.scrollTop+canvas.clientHeight/2
    setScale(scale*factor)
    canvas.scrollTo(x*factor-canvas.clientWidth/2,y*factor-canvas.clientHeight/2)
  }
  canvas.addEventListener('wheel',event=>{
    if(!svg||!event.ctrlKey&&!event.metaKey)return
    event.preventDefault()
    autoFit=false
    const before=svg.getBoundingClientRect(),unit=event.deltaMode===1?16:event.deltaMode===2?canvas.clientHeight:1
    const across=(event.clientX-before.left)/before.width,down=(event.clientY-before.top)/before.height
    setScale(scale*Math.exp(-Math.max(-20,Math.min(20,event.deltaY*unit))*.01))
    const after=svg.getBoundingClientRect()
    canvas.scrollLeft+=after.left+across*after.width-event.clientX
    canvas.scrollTop+=after.top+down*after.height-event.clientY
  },{passive:false})
  // Drag to pan. A short press still reaches the shape below it.
  canvas.addEventListener('pointerdown',event=>{
    const box=canvas.getBoundingClientRect()
    if(event.button||event.pointerType!=='mouse'||event.clientX>box.left+canvas.clientWidth||event.clientY>box.top+canvas.clientHeight)return
    let last=event,moving=false
    const move=next=>{
      if(!next.buttons)return stop()
      if(!moving&&Math.hypot(next.clientX-event.clientX,next.clientY-event.clientY)<4)return
      if(!moving){moving=true;autoFit=false;canvas.setPointerCapture(event.pointerId);canvas.classList.add('panning')}
      canvas.scrollLeft-=next.clientX-last.clientX
      canvas.scrollTop-=next.clientY-last.clientY
      last=next
    }
    const stop=()=>{
      canvas.classList.remove('panning')
      removeEventListener('pointermove',move)
      removeEventListener('pointerup',stop)
      removeEventListener('pointercancel',stop)
    }
    addEventListener('pointermove',move)
    addEventListener('pointerup',stop)
    addEventListener('pointercancel',stop)
  })
  canvas.onkeydown=event=>{
    if(event.ctrlKey||event.metaKey||event.altKey)return
    const run={'+':()=>zoom(1.4),'=':()=>zoom(1.4),'-':()=>zoom(1/1.4),'0':fit}[event.key]
    if(run){event.preventDefault();run()}
  }
  function focus(el){
    if(!svg||!el)return
    autoFit=false
    svg.querySelectorAll('.located').forEach(group=>group.classList.remove('located'))
    el.classList.add('located')
    const r=el.getBoundingClientRect()
    setScale(Math.min(1.5,scale*(canvas.clientWidth-64)/r.width,scale*(canvas.clientHeight-64)/r.height))
    el.scrollIntoView({block:'center',inline:'center'})
  }
  function locate(id,origin){
    selected=projection.representative.get(id)
    const el=nodeElements.get(selected)
    if(!el)return
    focus(el)
    updateOutline('select')
    const fold=origin==='outline'&&[...list.querySelectorAll('[data-group]')].find(b=>b.dataset.group===selected)
    if(fold)fold.focus()
    else el.focus({preventScroll:true})
  }
  function toggle(id,origin){
    if(collapsed.has(id))collapsed.delete(id)
    else collapsed.add(id)
    render(id,origin)
  }
  function reveal(id){
    if(nodeElements.has(id)){
      locate(id)
      return
    }
    if(!selection.included.has(id))extra.add(id)
    for(const parent of ancestors.get(id))collapsed.delete(parent)
    render(id)
  }
  function outline(){
    list.replaceChildren()
    const query=search.value.trim().toLowerCase()
    for(const node of graph.nodes.values()){
      const {id,group}=node
      if(query?!`${title(node)} ${id} ${node.label||''} ${node.icon||''}`.toLowerCase().includes(query):!projection.visible.has(id))continue
      const row=add(list,'div','')
      row.style.paddingLeft=(query?0:Math.min(4,ancestors.get(id).length)*10)+'px'
      if(group&&projection.visible.has(id)){
        const closed=collapsed.has(id)
        const fold=button(row,closed?'+':'−',()=>toggle(id,'outline'))
        fold.setAttribute('aria-label',`${closed?'Expand':'Collapse'} ${id}`)
        fold.setAttribute('aria-expanded',String(!closed))
        fold.dataset.group=id
      }
      const reason=selection.reasons.get(id)
      const item=button(row,(reason?'':'+ ')+title(node),()=>reveal(id))
      item.dataset.component=id
      item.setAttribute('aria-label',accessibleName(node))
      item.title=reason?.join('; ')||`${id} · Include in this view`
      if(group)item.style.fontWeight='650'
      if(!group&&!query)item.style.paddingLeft='29px'
    }
    if(!list.children.length)add(list,'p','No matching components.')
    updateOutline('list')
  }
  function connectionList(){
    flows.replaceChildren()
    const groups=[...projection.links]
    for(const node of projection.visible.values())if(node.internal.length)
      groups.push({src:node.id,originals:node.internal})
    for(const {src,dst,arrow,originals} of groups){
      const name=dst?`${src} ${arrow} ${dst}`:`${src} · internal`
      const details=add(flows,'details','')
      add(details,'summary',`${name} (${originals.length})`)
      for(const edge of originals){
        button(details,edge.label||edge.id,()=>focus(edgeElements.get(edge.id)||nodeElements.get(src)))
        if(edge.label)add(details,'p',edge.id)
      }
    }
    if(!groups.length)add(flows,'p','No connections in this view.')
  }
  let applied
  async function diagnose(improve=false){
    if(!svg||pictureOnly()||!$('#geometryDetails').open)return
    const current=svg
    await document.fonts.ready
    if(current!==svg||!dialog.open||!$('#geometryDetails').open)return
    checks.replaceChildren()
    const found=checkDrawing(svg),before=found.filter(isConflict)
    const after=improve?checkDrawing(svg,true):found,issues=after.filter(isConflict)
    // Lines crossing on straight runs are counted apart: they need no fix.
    const crossings=after.length-issues.length
    add(checks,'p',`${improve?before.length+' → ':''}${issues.length} potential conflicts · ${crossings} crossing${crossings===1?'':'s'} · curves are sampled.`)
    // A fallback can be perfectly readable. List it separately from conflicts.
    const routing=svg.d2.routing
    if(routing?.unrouted.length){
      const groups=new Map(svg.d2.edges.map(e=>[e.id,e.group]))
      add(checks,'p','These connections kept their original routes:')
      for(const id of routing.unrouted){
        const reason=routing.reasons?.[id]?.reason
        const why=reason==='budget'?'Routing limit reached':reason==='places'?'No free attachment point':'No clear path'
        button(checks,`${why}: ${id}`,()=>focus(groups.get(id)))
      }
    }
    if(clean.original)for(const {title,unrouted,small} of graph.boards.values()){
      if(small)add(checks,'p',`Text on board “${title}” is only about ${small.pixels} px high when fitted to a ${readableWindow.join(' × ')} window: ${small.ids.join(', ')}. Split the board or move long code to a file or attached snippet.`)
      if(unrouted?.length)add(checks,'p',`Original routes on board “${title}”: ${unrouted.join(', ')}`)
    }
    if(improve){
      // Copy geometry only. Keep interaction state and hidden data out of exports.
      const xml=new DOMParser().parseFromString(clean.xml,'image/svg+xml')
      copyGeometry(svg,xml)
      clean.xml=new XMLSerializer().serializeToString(xml)
      clean.adjusted=true
    }
    actions?.(checks,{clean,applied,restore:()=>render(),
      apply(xml){
        applyGeometry(xml||original)
        applied=xml
        if(!xml)return render()
        dialog.close()
        notify('Preview and visual exports updated until the next edit.')
      },
      improve:issues.length&&!graph.routing?()=>diagnose(true):null
    })
    for(const issue of issues){
      const label=issue.ids.map(id=>svg.d2.nodes.get(id)?.label||svg.d2.edges.find(e=>e.id===id)?.label||id)
      button(checks,`${issue.kind}: ${label.join(' / ')}`,()=>{
        const id=issue.ids[0]
        focus(svg.d2.edges.find(e=>e.id===id)?.group||[...svg.querySelectorAll('g[data-id]')].find(g=>g.dataset.id===id))
      })
    }
  }
  function rememberCamera(){
    if(svg&&clean?.original)fullCamera={autoFit,scale,x:canvas.scrollLeft,y:canvas.scrollTop}
  }
  // The marker and mask IDs of the main preview stay unique in the document.
  function privateIds(svg){
    for(const def of svg.querySelectorAll('mask[id],marker[id]'))def.id='explore-'+def.id
    for(const attr of ['mask','marker-start','marker-end']){
      for(const el of svg.querySelectorAll(`[${attr}]`)){
        const value=el.getAttribute(attr)
        if(value.startsWith('url(#'))el.setAttribute(attr,value.replace('url(#','url(#explore-'))
      }
    }
  }
  // A board, or a base drawing without an outline, is one read-only picture.
  const pictureOnly=()=>page!==basePage||graph.sequence||!graph.nodes.size
  function listPages(){
    if(!graph.boards.has(page))page=basePage
    pages.replaceChildren(new Option('Base drawing',basePage),...[...graph.boards].map(([key,{kind,title}])=>
      new Option(`${kind[0].toUpperCase()+kind.slice(1)} · ${title}`,key)))
    pages.hidden=!graph.boards.size
  }
  function openPage(key,linked){
    if(linked)trail.push(page)
    else trail=[]
    page=key
    render()
    if(linked)back.focus({preventScroll:true})
  }
  function renderPage(){
    const root=page===basePage?new DOMParser().parseFromString(original,'image/svg+xml').documentElement:graph.boards.get(page).root
    svg=document.importNode(root,true)
    const {width,height}=svg.viewBox.baseVal
    svg.setAttribute('width',width)
    svg.setAttribute('height',height)
    svg.style.maxWidth='none'
    const label=document.createElementNS(svg.namespaceURI,'title')
    label.textContent=viewLabel()
    svg.prepend(label)
    clean={xml:new XMLSerializer().serializeToString(svg),width,height,original:false}
    // A copy loses the link properties; both trees have the same order.
    const from=root.querySelectorAll('*'),to=[...svg.querySelectorAll('*')].filter(el=>el!==label)
    from.forEach((el,i)=>{
      if(el.boardLink)openable(to[i],'Open '+(el.boardLink===basePage?'':'board ')+pageTitle(graph,el.boardLink)+' · '+[...el.querySelectorAll('text'),el].find(t=>t.localName==='text')?.textContent,()=>openPage(el.boardLink,true))
    })
    privateIds(svg)
    canvas.append(svg)
    fit()
    info.textContent=pageTitle(graph,page)
    $('#saveViewSvg').disabled=$('#saveViewPng').disabled=false
  }
  async function render(target,origin){
    const request=++token
    rememberCamera()
    svg=null
    clean=null
    nodeElements.clear()
    edgeElements.clear()
    canvas.replaceChildren()
    checks.replaceChildren()
    $('#saveViewSvg').disabled=$('#saveViewPng').disabled=true
    const picture=!!pictureOnly()
    dialog.classList.toggle('boardPage',picture)
    pages.value=page
    back.hidden=!trail.length
    if(trail.length)back.querySelector('span').textContent='Back to '+pageTitle(graph,trail.at(-1))
    canvas.tabIndex=0
    canvas.setAttribute('role','region')
    canvas.setAttribute('aria-label',viewLabel())
    if(picture)return renderPage()
    selection=selectionFor(extra)
    projection=visibleGraph(graph,collapsed,selection.included)
    outline()
    connectionList()
    const active=document.activeElement
    const note=selection.notice&&' '+selection.notice
    if(!projection.visible.size){
      info.textContent='No matching evidence. Search to include components or return to Full.'+note
      button(info,'Show full diagram',()=>{view.value='full';reset()})
      return
    }
    info.textContent='Arranging visible components…'
    try{
      const originalView=view.value==='full'&&!collapsed.size
      let result,byKey
      if(originalView){
        result={svg:applied||original,shapes:[...graph.nodes.values()],edges:graph.edges,routing:graph.routing,warnings:[]}
        byKey=graph.nodes
      }else{
        const source=projectionSource(projection)
        // A folded view is drawn the way the full one is.
        if(graph.routing)source.text+='\n# @routing clear'
        byKey=source.byKey
        result=cache.get(source.text)
        if(!result){
          result=await project(source.text,byKey,!!graph.routing)
          if(!dialog.open||request!==token)return
          if(cache.size>=8)cache.delete(cache.keys().next().value)
          cache.set(source.text,result)
        }
        // Cache layout only. Two views may have identical text but different links.
        result=withExplanations(result,source.explanations)
      }
      const drawing=buildD2({...result,warnings:[]},originalView?null:byKey)
      if(drawing.d2.nodes.size!==byKey.size||drawing.d2.edges.length!==projection.links.length)
        throw Error('The layout changed the visible graph. Return to Full.')
      const pending=projection.links.slice()
      for(const edge of drawing.d2.edges){
        const left=edge.srcArrow!=='none',right=edge.dstArrow!=='none'
        let from=byKey.get(edge.src)?.id,to=byKey.get(edge.dst)?.id
        if((left&&!right)||(left===right&&from>to))[from,to]=[to,from]
        const arrow=left&&right?'<->':left||right?'->':'--'
        const index=pending.findIndex(link=>link.src===from&&link.dst===to&&link.arrow===arrow)
        if(index<0)throw Error('A flow changed direction. Return to Full.')
        for(const source of pending.splice(index,1)[0].originals)edgeElements.set(source.id,edge.group)
      }
      svg=drawing
      const {width,height}=svg.viewBox.baseVal
      svg.setAttribute('width',width)
      svg.setAttribute('height',height)
      svg.style.maxWidth='none'
      const label=document.createElementNS(svg.namespaceURI,'title')
      label.textContent=viewLabel()
      svg.prepend(label)
      clean={xml:new XMLSerializer().serializeToString(svg),width,height,original:originalView}
      // The main preview remains in the same document. Give its copy private
      // mask IDs so moving a caption only changes this preview's cutout.
      privateIds(svg)
      if(originalView)linkIcons(svg,graph,key=>openPage(key,true))
      for(const el of svg.querySelectorAll('g[data-id]')){
        const node=byKey.get(el.dataset.id)
        if(!node)continue
        nodeElements.set(node.id,el)
        el.setAttribute('tabindex',node.group?'0':'-1')
        // Studio service cards show both the name and a service subtitle.
        const subtitle=el.matches('.serviceCard')&&el.querySelector(':scope > text + text')
        if(subtitle)subtitle.before(' ')
        el.setAttribute('aria-label',subtitle?title(node)+' '+subtitle.textContent+' ('+node.id+')':accessibleName(node))
        if(!node.group&&!studioOutline)continue
        el.setAttribute('tabindex','0')
        el.setAttribute('role','button')
        if(node.group)el.setAttribute('aria-expanded',String(!collapsed.has(node.id)))
        const activate=()=>node.group?toggle(node.id):locate(node.id)
        el.onclick=event=>{
          if(event.target.closest('a'))return
          event.preventDefault()
          activate()
        }
        el.onkeydown=event=>{
          if(!event.target.closest('a')&&['Enter',' '].includes(event.key)){event.preventDefault();activate()}
        }
      }
      canvas.append(svg)
      updateOutline('render')
      if(originalView&&fullCamera&&!fullCamera.autoFit){
        autoFit=false
        setScale(fullCamera.scale)
        canvas.scrollTo(fullCamera.x,fullCamera.y)
      }else fit()
      if(target&&document.activeElement===active)locate(target,origin)
      const folded=selection.included.size-projection.visible.size
      info.textContent=`${projection.visible.size} shapes · ${projection.links.length} connectors · ${selection.omitted} omitted shapes · ${projection.omitted} omitted flows${folded?` · ${folded} folded into groups`:''}.${note}`
      $('#saveViewSvg').disabled=$('#saveViewPng').disabled=false
      diagnose()
    }catch(e){if(request===token)info.textContent=e.message}
  }
  function reset(){
    selected=null
    extra.clear()
    collapsed.clear()
    search.value=''
    for(const id of selectionFor().collapsed)collapsed.add(id)
    render()
  }
  const viewName=()=>pictureOnly()?pageTitle(graph,page):view.selectedOptions[0].textContent+' view'
  const viewLabel=()=>'AzWeave · '+viewName()
  // An image has no title bar. Draw the view name below the diagram.
  function labelled(){
    const xml=new DOMParser().parseFromString(clean.xml,'image/svg+xml'),root=xml.documentElement
    const box=root.getAttribute('viewBox').split(/[\s,]+/).map(Number),[x,y]=box
    const size=Math.max(14,Math.round(Math.max(box[2],box[3])/70))
    // Leave room for the whole label beside a narrow diagram.
    const width=Math.max(box[2],Math.ceil(viewLabel().length*size*.62+size*2)),height=box[3]+size*2.4
    const page=xml.createElementNS(root.namespaceURI,'rect'),text=xml.createElementNS(root.namespaceURI,'text')
    for(const [key,value] of Object.entries({x,y,width,height,fill:'white'}))page.setAttribute(key,value)
    for(const [key,value] of Object.entries({x:x+size,y:y+box[3]+size*1.5,fill:'#425b71','font-size':size,
      'font-family':'Inter,Segoe UI,sans-serif',class:'view-label'}))text.setAttribute(key,value)
    text.textContent=viewLabel()
    root.querySelector('title').after(page)
    root.append(text)
    root.setAttribute('viewBox',[x,y,width,height].join(' '))
    root.setAttribute('width',width)
    root.setAttribute('height',height)
    return {xml:new XMLSerializer().serializeToString(xml),width,height}
  }
  async function save(format){
    if(!clean)return
    const {xml,width,height}=labelled()
    const name=`${file.replace(/\.(d2|azweave)$/i,'')} - ${pictureOnly()?viewName().replace(/[<>:"/\\|?*\u0000-\u001f]+/g,'-'):view.value}.${format}`
    let blob=new Blob([xml],{type:'image/svg+xml'})
    if(format==='png')blob=await svgToPng(xml,width,height)
    const link=document.createElement('a')
    link.href=URL.createObjectURL(blob)
    link.download=name
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  }
  $('#saveViewSvg').onclick=()=>save('svg').catch(e=>info.textContent=e.message)
  $('#saveViewPng').onclick=()=>save('png').catch(e=>info.textContent=e.message)
  $('#geometryDetails').ontoggle=()=>diagnose(false)
  $('#explorePlus').onclick=()=>zoom(1.4)
  $('#exploreMinus').onclick=()=>zoom(1/1.4)
  $('#exploreFit').onclick=fit
  view.onchange=$('#resetView').onclick=reset
  pages.onchange=()=>openPage(pages.value)
  back.onclick=()=>{
    page=trail.pop()
    render()
    ;(back.hidden?pages:back).focus({preventScroll:true})
  }
  search.oninput=outline
  search.onkeydown=event=>{
    if(event.key!=='Enter'||event.isComposing)return
    const matches=[...list.querySelectorAll('[data-component]')]
    const match=matches.find(b=>b.dataset.component===search.value.trim())||matches[0]
    if(match){event.preventDefault();match.click()}
  }
  $('#foldAll').onclick=()=>{
    for(const node of graph.nodes.values())if(node.group)collapsed.add(node.id)
    render(selected)
  }
  $('#unfoldAll').onclick=()=>{collapsed.clear();selected=null;render()}
  dialog.addEventListener('close',()=>{
    if(dialog.open)return
    token++;rememberCamera();svg=null;canvas.replaceChildren()
  })
  return {
    configureViews(views){
      savedViews=views
      return ()=>({graph,selection,collapsed})
    },
    update(name,root,xml){
      token++
      cache.clear()
      if(name!==file){
        file=name
        page=basePage
        selected=null
        collapsed.clear()
        extra.clear()
        view.value='full'
        search.value=''
      }
      graph=root?.d2
      original=xml
      applied=null
      if(!graph){
        if(dialog.open)dialog.close()
        nodeElements.clear()
        edgeElements.clear()
        list.replaceChildren()
        flows.replaceChildren()
        checks.replaceChildren()
        svg=clean=projection=selection=ancestors=null
        return
      }
      ancestors=hierarchy(graph.nodes)
      trail=[]
      listPages()
      savedViews?.update()
      fullCamera=null
      if(!graph.nodes.has(selected))selected=null
      for(const id of collapsed)if(!graph.nodes.get(id)?.group)collapsed.delete(id)
      for(const id of extra)if(!graph.nodes.has(id))extra.delete(id)
    },
    get viewName(){return viewName()},
    openPage(key){
      if(!graph)return
      if(!dialog.open){
        if(actions)dialog.show()
        else dialog.showModal()
      }
      openPage(key)
      pages.focus({preventScroll:true})
    },
    open(group,restore=false){
      if(!graph||graph.sequence&&!graph.boards.size)return notify('Wait for an architecture preview.')
      trail=[]
      if(group||restore)page=basePage
      else if(page===basePage&&!graph.nodes.size&&graph.boards.size)page=graph.boards.keys().next().value
      if(group){
        view.value='full'
        extra.clear()
        search.value=''
        for(const parent of ancestors.get(group)||[])collapsed.delete(parent)
        collapsed.add(group)
      }
      if(actions)dialog.show()
      else dialog.showModal()
      if(restore)reset()
      else render(group||selected)
    }
  }
}
