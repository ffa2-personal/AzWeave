import {hosted,drafts} from './transport.js'
import {setupContent} from './preview-content.js'
import {setupStudioShell} from './studio-shell.js'
import {setupArchitecture} from './architecture.js'
import {setupDesigners} from './designers.js'
import {setupCanvasTools} from './layout-designer.js'
import {setupNamedViews} from './named-views.js'
import {setupBoards} from './visual-boards.js'
import {latestAzWeaveVersion} from '../core/azweave.mjs'
import {previewUpgrade} from './language-upgrade.js'
import {House,PenTool,Compass,ClipboardCheck,ListChecks,PackageCheck,Keyboard,Settings,HardDrive,
  PanelLeftClose,FolderClosed,ChevronRight,Play,PanelRight,LayoutGrid,Columns2,MousePointer2,Hand,Waypoints} from 'lucide'
import {isAzWeave,stem,sourceFormat} from '../core/formats.mjs'
import {omittedRecords,omissionNotice,compiledD2Notice} from '../core/export-omissions.mjs'
import {append,pin,pins} from '../core/d2-source.mjs'
import {parseSequence} from '../core/sequence.mjs'
import {setupSequence} from './sequence.js'
import {setupFlowchart} from './flowchart.js'
import {setupInspector,styleCards} from './studio-inspector.js'
import {setupDocumentation} from './documentation.js'
import {buildD2} from './d2-view.js'
import {pageTitle} from './explorer.js'
import {setupReview} from './studio-review.js'
import {setupWorkshop} from './workshop.js'
import {setupOutline} from './studio-outline.js'
import {d2Icon} from '../core/azure.js'
import {catalogEntry} from '../intelligence/services.mjs'
import {$,add,button,tool,link,icon,connectionLabel} from './studio-controls.js'

export const studioIcons={House,PenTool,Compass,ClipboardCheck,ListChecks,PackageCheck,Keyboard,Settings,HardDrive,
  PanelLeftClose,FolderClosed,ChevronRight,Play,PanelRight,LayoutGrid,Columns2,MousePointer2,Hand,Waypoints}
const all=s=>document.querySelectorAll(s)
const narrow=matchMedia('(max-width:800px)')
const body=document.body

export function setupStudio(app){
  const {current,editor,visual,notify,load,iconize,options,storySlides}=app
  const canvas=$('#canvas'),drawing=$('#drawing')
  const ideas=$('#ideas'),explorer=$('#explorer'),story=$('#story')
  const docked=[ideas,explorer,story]
  let svg,active='design',names=[],toolMode='select',from=null,pendingService,pendingLink
  const previews=new Map()
  const workshop=setupWorkshop(app,()=>mode('code'),dest=>{
    if(dest==='present')navigate('present')
    else if(dest==='decisions')openView('decisions')
    else if(dest==='answered')openView('questions',svg?.d2.model?.questions?.find(q=>q.status==='answered')?.id)
    else if(workshopContext?.file===current())openView(workshopContext.view,workshopContext.id)
    else navigate('review')
  })
  let workshopContext
  const legend=add(canvas,'div','legend')
  const hint=add(canvas,'div','connectionHint')
  hint.hidden=true
  $('#floatBar').append(...all('#floatBar [aria-label=Flowchart]'),$('#undo'),$('#redo'))
  hint.setAttribute('role','status')
  const editStory=button($('#storyTop'),'Edit story',()=>{
    const show=story.classList.toggle('editingStory')
    editStory.setAttribute('aria-pressed',String(show))
    editStory.querySelector('span').textContent=show?'Preview':'Edit story'
    editStory.setAttribute('aria-label',show?'Preview':'Edit story')
  },'Pencil','outline')
  editStory.setAttribute('aria-label','Edit story')
  $('#storyTop b').textContent='Present'
  add($('#storyTop'),'span','storyBadge','Story preview')
  $('#storyPlay').before(editStory)
  $('#storyPlay').className='outline'
  $('#storyPlay').replaceChildren()
  icon($('#storyPlay'),'Play')
  $('#storyPlay').setAttribute('aria-label','Start presentation')
  add($('#storyPlay'),'span','','Start presentation')
  $('#scenePrev').textContent='‹'
  $('#scenePrev').setAttribute('aria-label','Previous scene')
  const caption=add($('#sceneControls'),'div','sceneCaption')
  $('#scenePrev').after(caption)
  caption.append($('#sceneProgress'),$('#sceneHeading'),$('#sceneDetail'))
  storySlides.preparePreview({current,editStory,discuss:()=>{if(design())workshop.discuss()},exportStory:()=>app.exportDiagram('story'),conflicted:app.conflicted})
  const popup=$('#studioDialog')
  popup.querySelector('button').onclick=()=>popup.close()
  iconize()
  const helpers={...app,showPanel,openView,openBoard,dialog,mode,page,graph:()=>svg?.d2}
  const contentTools=setupContent({...helpers,insertService,added:id=>pendingService=id})
  helpers.contentTools=contentTools
  let shell
  const designBar=$('#designTools'),existingTools=[...designBar.children]
  setupDesigners(helpers)
  setupCanvasTools(helpers)
  setupBoards(helpers)
  const designers=[...designBar.children].filter(el=>!existingTools.includes(el))
  $('#upgradeLanguage').onclick=()=>previewUpgrade(helpers)
  const review=setupReview(helpers)
  const documentation=setupDocumentation(helpers)
  const inspector=setupInspector({...helpers,ask:review.ask,reviewContext:review.context,documentation})
  const architecture=setupArchitecture(helpers)
  designBar.prepend(...designers,$('#addBoundary'))
  const flow=setupFlowchart(helpers)
  const sequence=setupSequence(helpers)
  const outline=setupOutline({
    icon:d2Icon,selected:()=>inspector.selected,
    description:(graph,node)=>catalogEntry(graph.model?.services.find(s=>s.id===node.id)?.catalogId)?.description,
    inspect:(detail,target)=>{
      const board=svg?.d2.boardLinks.get(target.node||target.edge)
      if(board)button(detail,'Open board '+pageTitle(svg.d2,board),()=>openBoard(board),'ArrowRight','outline')
      button(detail,'Inspect in Design',()=>app.locate(target),'Pencil','outline')
    }
  })
  const preference=key=>(localStorage.getItem('studio.'+key)??(['flags','wheel'].includes(key)?'off':'on'))==='on'
  setupNamedViews(helpers)
  body.classList.toggle('noGrid',!preference('grid'))
  // The header exports the current perspective first, with all existing
  // formats still available for the full document.
  $('#export').onclick=()=>{
    const panel=dialog('Export')
    const run=el=>()=>{popup.close();el.click()}
    if(explorer.open){
      const title=app.explorer.viewName
      link(panel,'View (.svg)',title,run($('#saveViewSvg')),'Network').disabled=$('#saveViewSvg').disabled
      link(panel,'View (.png)',title,run($('#saveViewPng')),'Download').disabled=$('#saveViewPng').disabled
    }
    const download=format=>()=>{popup.close();app.exportDiagram(format)}
    link(panel,'Diagram (.svg)','Full diagram',download('svg'),'Network').dataset.format='svg'
    const format=sourceFormat(current())
    link(panel,`Source (.${format})`,current()+' · Original with comments and presenter notes',download(format),'FileCode').dataset.format=format
    link(panel,'Design summary (.md)','Preview before download',review.summary,'FileText').dataset.format='md'
    if(current())link(panel,'Documentation (.json)','Choose notes and snippets to share',()=>documentation.open(),'BookOpen')
    const more=add(panel,'div','otherExports')
    const option=(key,label)=>button(more,label,download(key),'Download').dataset.format=key
    option('html','Offline viewer (.html)')
    if(app.hasStory())option('story','Presentation (.html)')
    option('png','PNG image')
    option('mmd','Mermaid (.mmd)')
    if(format==='azweave'){
      option('json','Model (.json)')
      option('d2','Compiled D2 (.d2)')
    }
    option('portable','Portable D2')
    // Mermaid and compiled D2 carry the picture and none of the records.
    // Say so before the download, in the words the MCP tools use.
    if(format==='azweave'){
      const left=omissionNotice(omittedRecords(svg?.d2.model))
      add(panel,'p','fine',['Mermaid and compiled D2 carry the picture only.',left,compiledD2Notice].filter(Boolean).join(' ')).dataset.exportNotice=''
    }
  }
  function dialog(title){
    popup.querySelector('h2').textContent=title
    // Each dialog gets a new body, so listeners a previous dialog put on it,
    // such as submit on Enter, never act on fields that are no longer shown.
    const old=popup.querySelector('.dialogContents'),content=old.cloneNode(false)
    old.replaceWith(content)
    if(!popup.open)popup.showModal()
    return content
  }
  function selectedElement(){
    const item=inspector?.selected
    if(!item||!svg||svg.d2.sequence)return
    return item.src?item.group:[...drawing.querySelectorAll('g[data-id]')].find(g=>g.dataset.id===item.id)
  }
  function showPanel(visible,target=selectedElement()){
    const panel=$('#inspector'),toggle=$('#modebar [data-action=inspector]')
    const opening=visible&&panel.hidden
    const returnFocus=!visible&&panel.contains(document.activeElement)
    app.holdStill(()=>{panel.hidden=!visible},target)
    toggle.setAttribute('aria-pressed',String(visible))
    if(opening&&narrow.matches)panel.querySelector('[data-action=inspector]').focus()
    if(returnFocus)toggle.focus()
  }
  // On narrow screens the inspector covers the canvas controls. Reveal
  // the workspace as soon as keyboard navigation returns to it.
  $('#work').addEventListener('focusin',e=>{
    if(narrow.matches&&!$('#inspector').hidden&&e.target.matches(':focus-visible'))showPanel(false)
  })
  function mode(next){
    body.dataset.mode=next
    if(next!=='canvas'&&!$('#palette').hidden)$('#hidePalette').click()
    if(next==='code'){
      $('#codeTab').click()
      $('#copy').before($('#undo'),$('#redo'))
      $('#source footer').before($('#notice'),$('#syntaxError'))
    }else{
      $('#floatBar').append(...all('#floatBar [aria-label=Flowchart]'),$('#undo'),$('#redo'))
      $('#visualBar').before($('#notice'))
      $('#zoom').before($('#syntaxError'))
    }
    for(const btn of all('[data-mode]'))if(btn.tagName==='BUTTON')btn.setAttribute('aria-pressed',String(btn.dataset.mode===next))
    if(next==='split'&&innerWidth<1100)showPanel(false)
    if(next!=='canvas')editor.requestMeasure()
  }
  function page(next){
    active=next
    body.dataset.page=next
    // The hosted site keeps its descriptive title for a first visitor, which is what a search engine sees.
    document.title=body.dataset.siteTitle&&!localStorage.getItem('draftNotice')?body.dataset.siteTitle:
      `${next[0].toUpperCase()+next.slice(1)} · ${current()?stem(current())+' · ':''}AzWeave`
    $('#designArea').inert=next!=='design'||ideas.open
    if(next==='design')editor.requestMeasure()
    if(next==='home')list(names,current())
    shell?.refresh()
  }
  function leave(){
    if(visual.busy)return false
    if(story.open&&!storySlides.discard())return false
    if(story.classList.contains('playing'))$('#storyStop').click()
    for(const dialog of docked)if(dialog.open)dialog.close()
    return true
  }
  function design(forceCanvas=false){
    if(!leave())return false
    page(current()?'design':'home')
    if(forceCanvas===true||(ideas.dataset.reviewing==='true'&&body.dataset.mode==='code'))mode('canvas')
    return true
  }
  function openView(view,id){
    if(!current())return notify('Open a diagram first.')
    if(!isAzWeave(current())&&['model','requirements','questions','decisions'].includes(view)){
      const panel=dialog('Requirements')
      add(panel,'p','','Structured requirements and baseline approval need an .azweave file. Your D2 diagram supports source, image and design summary exports.')
      link(panel,'Export this diagram','Choose a file format',()=>{popup.close();$('#export').click()},'Download')
      link(panel,'New diagram','Choose an AzWeave template',()=>{popup.close();$('#createDiagram').click()},'Plus')
      return
    }
    if(!ideas.open&&!leave())return
    return review.open(view,id)
  }
  function navigate(next){
    if(next==='home'||next==='design'){
      if(leave())page(current()?next:'home')
      return
    }
    if(!current())return notify('Open a diagram first.')
    if(next==='review')return openView(isAzWeave(current())?'questions':'review')
    if(next==='requirements'||next==='handoff')return openView(next==='handoff'?'baseline':'requirements')
    const el=next==='explore'?explorer:story
    if(el.open)return
    if(!svg||el===explorer&&(!svg.d2.nodes.size||svg.d2.sequence)&&!svg.d2.boards.size)return notify('This view needs a valid architecture preview.')
    if(!leave())return
    page('design')
    if(el===story&&story.classList.contains('editingStory'))editStory.click()
    if(el===story)storySlides.open()
    else app.explorer.open()
    if(el.open)page(next)
  }
  function openBoard(key){
    if(!svg||explorer.open)return app.explorer.openPage(key)
    if(!leave())return
    page('design')
    app.explorer.openPage(key)
    page('explore')
  }
  for(const el of docked)el.addEventListener('close',()=>{
    if(el.open||docked.some(d=>d.open)||active==='home')return
    page('design')
  })
  function tools(show){
    $('#designTools').hidden=!show
    body.classList.toggle('moreTools',show)
    $('[data-action=tools]').setAttribute('aria-expanded',String(show))
  }
  function setTool(value){
    if(value!=='pan'&&(!svg||!visual.canEdit()))return notify('Wait for an editable architecture preview.')
    from=null
    toolMode=value
    canvas.dataset.tool=value
    if(value==='pan'&&visual.active)visual.exit()
    if(value!=='pan'&&!visual.active)visual.enter()
    for(const btn of all('#floatBar [data-tool]'))btn.setAttribute('aria-pressed',String(btn.dataset.tool===value))
    hint.hidden=value!=='connect'
    if(value==='connect')hint.textContent='Select the starting service · Esc to stop'
    if(value==='select'&&inspector.selected&&!inspector.selected.src&&!inspector.selected.group&&!visual.selected)
      visual.select(inspector.selected.id)
    else if(value==='select')inspector.handles()
  }
  function inspect(el){
    inspector.inspect(el)
    showPanel(true,el)
  }
  // Opening the inspector resizes the canvas. Keep the hit target in place
  // for the second click when the inspector starts collapsed.
  let revealEdge
  function selectEdge(id){
    clearTimeout(revealEdge)
    const closed=$('#inspector').hidden
    inspector.edge(id,!closed)
    flow.select(id)
    const edge=inspector.selected
    if(closed)revealEdge=setTimeout(()=>{
      if(active==='design'&&edge?.id===id&&inspector.selected===edge&&!popup.open)showPanel(true)
    },350)
  }
  const edgeAt=target=>svg?.d2.edges.find(edge=>edge.group?.contains(target))
  drawing.addEventListener('dblclick',e=>{
    if(toolMode!=='select'||e.altKey||e.target.closest('a')||svg?.d2.sequence)return
    const edge=edgeAt(e.target)
    if(edge){clearTimeout(revealEdge);e.preventDefault();inspector.editConnection(edge)}
  })
  drawing.addEventListener('pointerdown',e=>{
    if(!svg||e.button||e.target.closest('a,.az-edit-port,.az-resize')||toolMode==='pan')return
    if(inspector.finishInput(e.target)){
      e.stopPropagation()
      return
    }
    if(toolMode==='select'&&!e.altKey&&e.target.closest('.edgeCaption')){
      const edge=edgeAt(e.target)
      if(edge){e.stopPropagation();selectEdge(edge.id);return}
    }
    const el=e.target.closest('g.node,g.cluster')
    if(!el)return
    if(toolMode==='connect'){
      e.preventDefault()
      e.stopPropagation()
      const id=el.dataset.id
      if(el.d2Shape.group)return notify('Choose a service.')
      if(!from){
        from=id;visual.select(id)
        hint.textContent='Select a destination · Esc to stop'
        return
      }
      if(from===id)return notify('Choose a different destination.')
      const start=from
      setTool('select')
      visual.connect(start,id)
    }else if(el.d2Shape.group&&!e.altKey){
      e.stopPropagation()
      inspect(el)
    }else if(!narrow.matches)showPanel(true,el)
  },true)
  function insertService(original,id,declaration){
    if(!svg||!visual.canEdit())return append(original,declaration)
    const next=append(original,isAzWeave(current())?declaration.slice(0,-1)+'; width: 162; height: 78}':declaration)
    const nodes=[...svg.d2.nodes.values()]
    if(!nodes.length||svg.querySelector('[data-lane]'))return next
    // The catalog adds to the root, outside existing containers. Every shape
    // keeps the place it has on screen, so the arrangement is not laid out
    // again; Reapply layout does that when asked.
    const positions={...Object.fromEntries(nodes.filter(n=>!n.group).map(n=>[n.id,[Math.round(n.pos.x),Math.round(n.pos.y)]])),...pins(original)}
    positions[id]=[Math.round(Math.max(0,...nodes.map(n=>n.pos.x+n.width))+48),Math.round(Math.min(0,...nodes.map(n=>n.pos.y)))]
    return pin(next,positions)
  }
  drawing.addEventListener('click',e=>{
    if(e.target.closest('g.cluster')&&!e.altKey&&!e.target.closest('a'))e.stopPropagation()
    if(narrow.matches&&visual.active&&toolMode==='select'&&e.target.closest('g.node'))showPanel(true)
  },true)
  // Home shows a bounded set of local thumbnails. Use the isolated comparison
  // renderer so previews never cancel a pending TALA layout for the open file.
  let galleryVersion=0
  function sequenceCounts(code){
    try{
      const {actors,messages}=parseSequence(code)
      return actors.length+' participant'+(actors.length===1?'':'s')+' · '+messages.length+' message'+(messages.length===1?'':'s')
    }catch{return 'Sequence diagram'}
  }
  function remember(n,graph,xml,code){
    const count=[...graph.nodes.values()].filter(n=>!n.group).length
    const questions=graph.model?.questions?.filter(q=>q.status==='open').length
    const info=graph.sequence?sequenceCounts(code):`${count} nodes`+(questions!=null?' · '+questions+' open questions':'')
    previews.delete(n)
    if(xml.length<2_000_000)previews.set(n,{info,url:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(xml)})
    if(previews.size>12)previews.delete(previews.keys().next().value)
  }
  async function thumbnails(version,rows){
    const visible=()=>version===galleryVersion&&active==='home'
    for(const {n,open,details} of rows.slice(0,6)){
      if(!visible())return
      try{
        const {text}=await app.api('read',{name:n})
        if(!visible()||!text.trim()||text.length>75000)continue
        const result=await app.api('compareLayout',{text,sourceFormat:sourceFormat(n),previewLayout:'elk',baseOnly:true})
        if(!visible())return
        const root=buildD2(result)
        if(preference('cards'))styleCards(root)
        remember(n,root.d2,new XMLSerializer().serializeToString(root),text)
        const preview=previews.get(n)
        if(!preview)continue
        const img=new Image()
        img.alt='';img.src=preview.url
        open.firstChild.replaceWith(img)
        details.textContent+=` · ${preview.info}`
      }catch{/* A file can be renamed, empty or incomplete. Keep its Open button. */}
    }
  }
  function list(files,name){
    names=files
    const version=++galleryVersion,pending=[]
    const gallery=$('#gallery')
    gallery.replaceChildren()
    for(const n of previews.keys())if(!files.includes(n))previews.delete(n)
    const ordered=[...new Set([name,...files])].filter(Boolean)
    if(active!=='home')return
    const query=$('#search').value.toLowerCase()
    for(const n of ordered.filter(n=>n.toLowerCase().includes(query))){
      const card=add(gallery,'div','fileCard'),preview=previews.get(n)
      const open=button(card,'',()=>openFile(n),preview?null:'FileCode')
      open.setAttribute('aria-label','Open '+n)
      if(preview){
        const image=add(open,'img')
        image.alt=''
        image.src=preview.url
      }
      const caption=add(open,'span','caption')
      add(caption,'b','',stem(n))
      const details=add(card,'small','',[isAzWeave(n)?'AzWeave':'D2',preview?.info].filter(Boolean).join(' · '))
      details.id='diagram-details-'+gallery.childElementCount
      open.setAttribute('aria-describedby',details.id)
      if(!preview&&n!==current())pending.push({n,open,details})
      const menu=tool(card,'Diagram options for '+n,()=>options(n,menu),'Ellipsis')
      menu.dataset.options=''
      menu.setAttribute('aria-controls','actions')
      menu.setAttribute('aria-expanded','false')
    }
    if(!gallery.children.length)add(gallery,'p','',query?'No matches.':'Create or import your first diagram.')
    if(pending.length)thumbnails(version,pending)
  }
  function openFile(n){
    if(n!==current())return load(n)
    design()
  }
  function picker(switching,toolsOnly=false){
    const panel=dialog(toolsOnly?'Find a tool':switching?'Switch diagram':'Quick find')
    const search=add(panel,'input')
    search.type='search';search.placeholder='Search…';search.setAttribute('aria-label','Search')
    const results=add(panel,'div','results')
    const row=(label,sub,run,ic)=>link(results,label,sub,()=>{popup.close();run()},ic)
    function refresh(){
      results.replaceChildren()
      const match=text=>text.toLowerCase().includes(search.value.toLowerCase().trim())
      if(!toolsOnly&&!switching&&svg){
        for(const n of svg.d2.nodes.values()){
          if(!match(n.label+' '+n.id+' '+(n.icon||'')))continue
          row(n.label||n.id,n.id,()=>app.locate({node:n.id}),'Box')
        }
        for(const q of svg.d2.model?.questions||[])if(match(q.text+' '+(q.owner||'')))
          row(q.text,'Review · '+q.status,()=>openView('questions',q.id),'CircleHelp')
        for(const d of svg.d2.model?.decisions||[])if(match(d.title+' '+(d.owner||'')))
          row(d.title,'Decision · '+(d.status||'Recorded'),()=>openView('decisions',d.id),'ClipboardCheck')
        for(const edge of svg.d2.edges)if(match([edge.label,edge.id,edge.operation].join(' ')))
          row(edge.label||edge.id,[connectionLabel(edge),edge.operation].filter(Boolean).join(' · '),()=>app.locate({edge:edge.id,operation:edge.operation}),'MoveRight')
      }
      if(!switching&&svg&&!svg.d2.sequence){
        for(const btn of designers)if(match(btn.textContent)&&!shell.commands.has(btn.id))
          row(btn.textContent,'Design tool',()=>{
            if(design()){if(body.dataset.mode==='code')mode('split');tools(true);btn.focus();btn.click()}
          },'Blocks')
      }
      if(!toolsOnly)for(const n of names)if(match(n))row(n,'Diagram',()=>openFile(n),'FileCode')
      if(!switching){
        for(const [key,{name,terms,ic}] of shell.commands){
          if((toolsOnly&&key==='directory')||!shell.available(key))continue
          if(match(name+' '+(terms||'')))row(name,toolsOnly&&terms?terms:'Studio',()=>shell.run(key),ic)
        }
      }
      if(toolsOnly){
        const title=button=>button.querySelector('span').firstChild.textContent
        const rank=button=>title(button).toLowerCase().startsWith(search.value.toLowerCase().trim())?0:1
        results.append(...[...results.children].sort((a,b)=>rank(a)-rank(b)||title(a).localeCompare(title(b))))
        results.scrollTop=0
      }
      if(!results.children.length)add(results,'p','','No matches')
    }
    search.oninput=refresh
    search.onkeydown=e=>{
      if(e.key!=='Enter')return
      e.preventDefault()
      results.querySelector('button')?.click()
    }
    refresh();search.focus()
  }
  function questionFlags(){
    if(!svg)return
    for(const flag of svg.querySelectorAll('.questionFlag'))flag.remove()
    if(!preference('flags'))return
    const ids=new Set()
    for(const q of svg.d2.model?.questions||[]){
      if(q.status!=='open'||!q.on)continue
      if(q.on.node)ids.add(q.on.node)
      else{ids.add(q.on.src);ids.add(q.on.dst)}
    }
    for(const el of svg.querySelectorAll('g.node')){
      if(!ids.has(el.dataset.id))continue
      const {pos,width,height}=el.d2Shape
      if(width<30||height<30)continue
      const mark=document.createElementNS(svg.namespaceURI,'circle')
      mark.setAttribute('class','questionFlag')
      mark.setAttribute('cx',pos.x+10);mark.setAttribute('cy',pos.y+10)
      mark.setAttribute('r',5)
      el.append(mark)
    }
  }
  function settings(){
    const panel=dialog('Settings')
    for(const [key,label] of [['shortcuts','Enable single-key shortcuts'],['wheel','Zoom with the mouse wheel instead of panning'],['grid','Show canvas grid'],['flags','Mark services with open questions'],['cards','Use Studio service cards for AzWeave diagrams']]){
      const row=add(panel,'label','checkRow'),input=add(row,'input')
      input.type='checkbox'
      input.checked=preference(key)
      row.append(label)
      input.onchange=()=>{
        localStorage.setItem('studio.'+key,input.checked?'on':'off')
        if(key==='shortcuts')return flow.shortcuts(input.checked)
        if(key==='wheel')return
        if(key==='grid')body.classList.toggle('noGrid',!input.checked)
        else if(key==='flags')questionFlags()
        else if(current()&&active==='design'&&!ideas.open)app.schedule()
        else notify('Card style will apply on the next render.')
      }
    }
    if(hosted)return link(panel,'Delete all drafts','Every diagram and note in this browser',()=>drafts.clear().catch(e=>notify(e.message)),'Trash2')
    link(panel,'Connect assistant','MCP and plugin setup',()=>{popup.close();app.connectAssistant()},'Plug')
    link(panel,'Open local folder','Diagram library',()=>app.api('folder'),'FolderOpen')
  }
  function shortcuts(){
    const panel=dialog('Keyboard shortcuts')
    add(panel,'small','','In Code, press Escape then Tab to leave the editor. Disable single-key shortcuts in Settings.')
    for(const [label,key] of [['Quick find','Ctrl K'],['Insert','A'],['Text block','T'],['Markdown block','M'],['Select and move','V'],['Pan','H'],['Connect services','C'],['Remove selection','Delete'],['Name a selected connection','F2'],['Fit diagram','F'],['Pan canvas','Scroll'],['Zoom','Ctrl + scroll or pinch'],['Undo / redo','Ctrl Z / Ctrl Y'],['Save now','Ctrl S'],['Save an answer','Ctrl Enter'],['Open connection points','Alt + click line'],['Previous / next scene','← / →'],['Zoom a scene','+ / −'],['Pan a zoomed scene','Shift + arrows'],['Fit a scene','0'],['Close or cancel','Esc']]){
      const row=add(panel,'div','shortcut',label)
      add(row,'kbd','',key)
    }
  }
  const actions={
    inspector(){showPanel($('#inspector').hidden)},
    fit:()=>$('#fit').click(),
    tools:()=>tools($('#designTools').hidden),
    outline:()=>{mode('split');$('#treeTab').click()},
    switch:()=>picker(true),find:()=>picker(false),settings,shortcuts,
    play(){const opened=story.open;navigate('present');if(story.open){if(!opened)storySlides.start();else $('#storyPlay').click()}}
  }
  document.addEventListener('click',e=>{
    const target=e.target.closest('button')
    if(!target)return
    const {page:next,tool,action,mode:layout,viewLink}=target.dataset
    if(next)navigate(next)
    if(tool)setTool(tool)
    if(layout)mode(layout)
    if(action&&Object.hasOwn(actions,action))actions[action]()
    if(viewLink)openView(viewLink)
  })
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented||document.querySelector('dialog:modal')||story.classList.contains('playing'))return
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();picker(false);return}
    if(e.target.closest('input,textarea,select,[contenteditable=true]'))return
    if(e.key==='Escape'){
      if(docked.some(el=>el.open))design()
      else if(narrow.matches&&e.target.closest('#inspector'))showPanel(false)
      else if(toolMode!=='select')setTool('select')
      else if(!$('#designTools').hidden)tools(false)
      else if(narrow.matches)showPanel(false)
    }
    if(e.ctrlKey||e.metaKey||e.altKey||active!=='design'||ideas.open||body.dataset.mode==='code')return
    if(!preference('shortcuts'))return
    if(e.key==='F2'&&inspector.selected?.src&&!svg?.d2.sequence){
      e.preventDefault()
      inspector.editConnection()
      return
    }
    const key=e.key.toLowerCase(),tool={v:'select',h:'pan',c:'connect'}[key]
    if(tool)setTool(tool)
    if(key==='f')$('#fit').click()
  })
  shell=setupStudioShell({...helpers,navigate,actions,contentTools,tools,directory:()=>picker(false,true),beforeWorkshop:()=>{
    workshopContext=ideas.open&&ideas.dataset.reviewing==='true'?{file:current(),...review.snapshot()}:null
  }})
  narrow.addEventListener('change',()=>showPanel(!narrow.matches&&!!svg?.d2.sequence))
  mode('canvas')
  showPanel(false)
  return {
    list,design,inspect,leave,page,outline,openView,openBoard,insertService,added:id=>pendingService=id,dialog,
    copyOf:(...args)=>shell.copyOf(...args),handedOver:text=>shell.handedOver(text),
    showView:review.showView,viewReady:review.viewReady,trace:review.trace,
    flowConnect(from,to,ordinary){
      if(!ordinary&&!/^# @flowchart /m.test(app.source())){
        if(contentTools.block(from))return contentTools.explain(from,to)
        if(contentTools.block(to))return contentTools.explain(to,from,true)
      }
      return flow.connect(from,to)
    },
    flowRemove:ids=>flow.remove(ids),
    connected(src,dst){pendingLink={src,dst}},
    selectNode(id){inspector.node(id);flow.select(id)},
    selectEdge,
    get inspected(){return inspector.selected},
    get cards(){return preference('cards')},
    get wheelZoom(){return preference('wheel')},
    loaded(name){
      body.classList.toggle('noDiagram',!name)
      $('#fileSwitch span').textContent=stem(name)
      $('#fileSwitch').title=name+' · Switch diagram'
      $('[data-view-link=model]').hidden=!isAzWeave(name)
      $('#search').value=''
      page(name?'design':'home')
      tools(false)
      showPanel(false)
    },
    invalidate(reset){
      $('#upgradeLanguage').hidden=true
      workshop.invalidate(reset)
      architecture.render()
      flow.invalidate(reset)
      sequence.invalidate(reset)
      svg=null;inspector.reset(reset)
      $('#presentNow').disabled=true
      shell.refresh()
      if(reset){toolMode='select';from=null;pendingService=pendingLink=null;legend.textContent='';hint.hidden=true}
    },
    invalid(){
      workshop.invalid()
      shell.refresh()
      from=pendingLink=null
      hint.hidden=true
      if(active==='design'&&body.dataset.mode==='canvas')mode('split')
    },
    render(root,code,xml,warningCount){
      $('#upgradeLanguage').hidden=!root.d2.model||root.d2.model.version===latestAzWeaveVersion
      workshop.render(root,code,warningCount)
      svg=root
      const {nodes,edges}=svg.d2
      $('#presentNow').disabled=false
      const count=[...nodes.values()].filter(n=>!n.group).length
      legend.textContent=svg.d2.sequence?sequenceCounts(code):`${count} nodes  ·  ${edges.length} connections`
      remember(current(),svg.d2,xml,code)
      if(active==='home')list(names,current())
      if(visual.canEdit()&&!visual.active&&toolMode!=='pan')setTool('select')
      if(!svg.d2.sequence)for(const {group} of edges)
        group?.querySelectorAll('text').forEach(t=>t.classList.add('edgeCaption'))
      inspector.render(svg,code)
      architecture.render(svg.d2,code)
      flow.render(svg.d2,code)
      sequence.render(svg,code)
      questionFlags()
      shell.refresh()
      shell.workshopReady()
      if(pendingLink){
        const {src,dst}=pendingLink,edge=edges.findLast(e=>e.src===src&&e.dst===dst)
        pendingLink=null
        if(edge){inspector.edge(edge.id,!narrow.matches);$('#canvas').focus({preventScroll:true})}
      }
      if(pendingService){
        setTool('select')
        visual.select(pendingService)
        pendingService=null
        if(!narrow.matches)showPanel(true)
        $('#fit').click()
      }
    }
  }
}
