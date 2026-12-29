import {hosted,words,drafts,incoming,viewerTemplate,request as send} from './transport.js'
import {undoNodeMove,nodeMove,composeMoves} from './documentation-moves.js'
import {createIcons,Plus,Search,FolderOpen,ArrowUpRight,PanelLeft,Pencil,CircleCheck,Upload,Download,ChevronDown,CodeXml,Undo2,Redo2,Copy,Eye,Maximize,Minus,Scan,FileCode,Ellipsis} from 'lucide'
import {EditorView,lineNumbers,keymap,Decoration} from '@codemirror/view'
import {EditorState} from '@codemirror/state'
import {search,searchKeymap} from '@codemirror/search'
import {foldService,foldGutter,foldKeymap} from '@codemirror/language'
import {Blocks,X,Sparkles} from 'lucide'
import {setupIntelligence} from './intelligence.js'
import {setupExplorer,routeActions,linkIcons} from './explorer.js'
import {withExplanations} from '../core/explanation-svg.mjs'
import {selectView} from '../core/architecture-views.mjs'
import {offlineViewer,viewerWarning} from '../core/offline-viewer.mjs'
import {copyGeometry} from './diagram-checks.js'
import {Plug,Link,Trash2,LayoutTemplate,Map as MapIcon} from 'lucide'
import {setupMinimap} from './canvas-tools.js'
import {attachLinks,setupPanels} from './panels.js'
import {references} from '../core/references.mjs'
import {setupAzure} from '../core/azure.js'
import {setupVisual} from './visual.js'
import {setupD2,portableD2,buildD2} from './d2-view.js'
import {viewer} from './viewer.js'
import {svgToPng} from './png.js'
import {readStory} from '../core/story-source.mjs'
import {setupStory} from './story.js'
import {Presentation} from 'lucide'
import {parseSequence,verifySequence} from '../core/sequence.mjs'
import {blankAzWeave,latestAzWeaveVersion,since} from '../core/azweave.mjs'
import {drawings,drawingSource} from '../core/diagram-templates.mjs'
import {layoutOf,routingOf} from '../core/d2-source.mjs'
import {isAzWeave,nativeName,stem,sourceFormat} from '../core/formats.mjs'
import {stampCopy} from '../core/studio-origin.mjs'
import previewStarter from '../../examples/Orders API.azweave'
import platformStarter from '../../examples/Orders platform.azweave'
import commerceStarter from '../../examples/Commerce landing zone.azweave'
import azure from '../../examples/Azure application.azweave'
import fabric from '../../examples/Fabric analytics.azweave'
import sales from '../../examples/Fabric sales intelligence.azweave'
import {setupStudio,studioIcons} from './studio.js'
import {styleCards} from './studio-inspector.js'
import {referenceStarters,previewProposal} from './reference-starters.js'
import {readPorts} from '../core/routing.mjs'
import {joins} from '../core/records.mjs'
import {defaultKeymap,history,historyKeymap,undo,redo,undoDepth,redoDepth,indentWithTab,isolateHistory} from '@codemirror/commands'

const $=s=>document.querySelector(s)
const icons={Plus,Search,FolderOpen,ArrowUpRight,PanelLeft,Pencil,CircleCheck,Upload,Download,ChevronDown,CodeXml,Undo2,Redo2,Copy,Eye,Maximize,Minus,Scan,FileCode,Ellipsis}
const iconize=()=>createIcons({icons:{...icons,...studioIcons,Blocks,X,Sparkles,Plug,Link,Trash2,LayoutTemplate,Map:MapIcon,Presentation}})
iconize()
let toastTimer
function notify(message,action){
  const toast=$('output')
  toast.textContent=message
  toast.hidden=false
  if(action){
    const run=document.createElement('button')
    run.textContent=action.label
    run.onclick=()=>{toast.hidden=true;action.run()}
    toast.append(' ',run)
  }
  clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>toast.hidden=true,action?10000:4500)
}
let serverVersion
async function api(action,data={}){
  if(['d2','compareLayout','review','checkDraft','summary'].includes(action))data={sourceFormat:sourceFormat(name),...data}
  try{
    const {result,version}=await send(action,data)
    serverVersion=version
    return result
  }catch(e){
    serverVersion=e.version??serverVersion
    const version=data.sourceFormat==='azweave'&&data.text?.match(/^#\s*azweave:\s*(\S+)\s*$/im)?.[1]
    if(!hosted&&version&&since(latestAzWeaveVersion,version)&&e.message.includes('Unsupported AzWeave version'))
      e.message=`Studio supports AzWeave ${version}, but the running server rejected it. Restart the AzWeave server and reload Studio. ${e.message}`
    throw e
  }
}
const highlight=EditorView.decorations.compute(['doc'],state=>{
  const marks=[]
  const regex=/#[\da-f]{3,8}\b|#.*|\b(?:shape|icon|label|direction|style|layout|width|height|link|tooltip|constraint|class|top|left|layers|scenarios|steps)\b|\|+\w+|<?-+>|[A-Za-z_][\w-]*(?=:)/gim
  for(const match of state.doc.toString().matchAll(regex)){
    const word=match[0]
    const type=word.startsWith('%')||word.startsWith('# ')?'comment':word.startsWith('#')?'color':word.endsWith('>')?'arrow':/^[A-Z]$/.test(word)?'node':'keyword'
    marks.push(Decoration.mark({class:type}).range(match.index,match.index+word.length))
  }
  return Decoration.set(marks)
})
const moves=[]
let names=[],name='',revision,saved='',saveTimer,pending,renderTimer,sequence=0
// A save refused because the file changed on disk (an MCP write, another
// tab) stops autosave until the user loads the disk version or keeps theirs.
let conflict=false
// Edits save within a moment, so Changes compares with the text the file had when it was opened.
let opened=''
const source=()=>editor.state.doc.toString()
function position(state){
  const pos=state.selection.main.head,line=state.doc.lineAt(pos)
  $('#position').textContent=`Ln ${line.number}, Col ${pos-line.from+1}`
}
const groups=foldService.of((state,start,end)=>{
  if(!/\{\s*$/.test(state.sliceDoc(start,end)))return
  let depth=1
  for(let i=state.doc.lineAt(start).number+1;i<=state.doc.lines;i++){
    const line=state.doc.line(i)
    if(/\{\s*$/.test(line.text))depth++
    if(/^\s*\}/.test(line.text)&&!--depth)return {from:end,to:line.to}
  }
})
// Undo and redo are disabled when there is nothing to apply.
function historyButtons(state){
  $('#undo').disabled=!undoDepth(state)
  $('#redo').disabled=!redoDepth(state)
}
const searchWords={next:'Next',previous:'Previous',all:'Select all','match case':'Match case',regexp:'Regular expression','by word':'Whole word',
  replace:'Replace','replace all':'Replace all',close:'Close search','Go to line':'Go to line',go:'Go'}
function state(doc){
  return EditorState.create({doc,extensions:[history(),undoNodeMove,lineNumbers(),highlight,EditorView.lineWrapping,
    EditorView.contentAttributes.of({'aria-label':'Diagram source','aria-description':'Press Escape then Tab to leave the editor.',tabindex:'0'}),
    groups,foldGutter(),search({top:true}),EditorState.phrases.of(searchWords),keymap.of([...searchKeymap,indentWithTab,...defaultKeymap,...historyKeymap,...foldKeymap]),
    // Chromium can split one multiline insertText into several DOM mutations
    // across CodeMirror's viewport gap. Apply the original input as one edit.
    EditorView.domEventHandlers({beforeinput(event,view){
      if(event.inputType!=='insertText'||!event.cancelable||event.isComposing||!/[\r\n]/.test(event.data))return false
      // Leave replacements to CodeMirror: a browser selection may have
      // changed since the last editor transaction.
      if(!view.state.selection.main.empty||!document.getSelection()?.isCollapsed)return false
      view.dispatch(view.state.replaceSelection(event.data),{scrollIntoView:true,userEvent:'input.type'})
      return true
    }}),
    EditorView.updateListener.of(u=>{
      position(u.state)
      historyButtons(u.state)
      if(!u.docChanged)return
      for(const tr of u.transactions)for(const effect of tr.effects)if(effect.is(nodeMove))moves.push(effect.value)
      if(!pending&&source()===saved)moves.length=0
      schedule()
      // Keep edits local until the user resolves a save conflict.
      if(conflict)return status(`Not saved · ${words.changed}`)
      status('Saving…')
      clearTimeout(saveTimer)
      saveTimer=setTimeout(()=>flush().catch(e=>conflict||notify(e.message)),350)
    })]})
}
const editor=new EditorView({parent:$('#editor'),state:state('')})
historyButtons(editor.state)
const d2=setupD2(editor,api,notify,()=>{auto=true;focused=null},()=>isAzWeave(name),()=>name)
const explorer=setupExplorer({
  project:text=>api('d2',{text,sourceFormat:'d2'}),selectView,buildD2,actions:routeActions,notify,
  outline:(...args)=>studio.outline(...args),applyGeometry(xml){
  const from=new DOMParser().parseFromString(xml,'image/svg+xml')
  const clean=new DOMParser().parseFromString(rendered,'image/svg+xml')
  copyGeometry(from,clean)
  copyGeometry(from,drawing.firstElementChild)
  rendered=new XMLSerializer().serializeToString(clean)
  minimap.render(rendered)
}})
const iconLibrary=setupAzure(editor,d2.icon,(...args)=>visual.insertGroup(...args))
const connectAssistant=setupPanels(editor,api)
const intelligence=setupIntelligence({editor,api,source,notify,conflicted:()=>!!conflict,cards:()=>studio.cards,current:()=>name,locate,baseline:()=>opened,
  workspace:{
    companionChanged:()=>{if(!$('#status').classList.contains('busy'))status()},
    show:(...args)=>studio.showView(...args),ready:(...args)=>studio.viewReady(...args),
    insert:(...args)=>studio.insertService(...args),added:id=>studio.added(id),
    record:(view,id)=>studio.openView(view,id),trace:(...args)=>studio.trace(...args)
  }})
function savedMessage(){
  if(intelligence.companionPending())return 'Diagram saved · Requirements unsaved'
  return intelligence.companionDraft()?'Diagram saved · Check JSON download':words.saved
}
function status(text){
  $('#status').title=$('#status span').textContent=text||savedMessage()
  $('#status').classList.toggle('busy',!!text)
}
const conflictDialog=$('#conflictDialog')
// Return to the code with the caret where it was. Only a fresh focus event
// makes CodeMirror restore its DOM selection after the dialog.
conflictDialog.addEventListener('close',()=>requestAnimationFrame(()=>{
  if(document.querySelector('dialog[open]')||document.body.dataset.mode==='canvas')return
  editor.contentDOM.blur()
  editor.focus()
}))
function showConflict(){
  $('#conflictName').textContent=name
  if($('#workshop')?.open)return
  if(!conflictDialog.open)conflictDialog.showModal()
}
async function flush(){
  clearTimeout(saveTimer)
  if(conflict){
    status(`Not saved · ${words.changed}`)
    showConflict()
    throw Error('Resolve the save conflict first.')
  }
  try{
    let busy=0
    while(pending || (name && source()!==saved)){
      if(!pending){
        const text=source()
        const count=moves.length,nodeMoves=count?composeMoves(moves):undefined
        pending=api('save',{name,text,revision,nodeMoves}).then(r=>{
          moves.splice(0,count)
          revision=r.revision
          saved=text
        }).finally(()=>pending=null)
      }
      // Another process holds the library's write lock for a moment.
      try{await pending}catch(e){
        if(e.status!==423||++busy>8)throw e
        await new Promise(resolve=>setTimeout(resolve,250))
      }
    }
    status()
  }catch(e){
    if(e.status===409){
      conflict=true
      status(`Not saved · ${words.changed}`)
      showConflict()
    }else status('Save failed')
    throw e
  }
}
$('#conflictLoad').onclick=async()=>{
  try{
    const doc=await api('read',{name})
    conflict=false
    conflictDialog.close()
    revision=doc.revision
    // The editor holds LF text, so a CRLF file is not rewritten just for being loaded.
    saved=doc.text.replace(/\r\n?/g,'\n')
    moves.length=0
    // One undoable transaction, so Undo brings the user's edits back.
    editor.dispatch({changes:{from:0,to:editor.state.doc.length,insert:doc.text},annotations:isolateHistory.of('full')})
    status()
    notify(words.loaded)
  }catch(e){notify(e.message)}
}
$('#conflictCopy').onclick=()=>{
  conflictDialog.close()
  promptFor('Save a copy',stem(name)+' copy.'+sourceFormat(name),source(),'Choose a new name. The original file will stay unchanged.')
}
$('#conflictKeep').onclick=async()=>{
  try{
    revision=(await api('read',{name})).revision
    conflict=false
    conflictDialog.close()
    await flush()
    notify(words.kept)
  }catch(e){if(!conflict)notify(e.message)}
}
window.onbeforeunload=e=>{
  if(pending || (name && saved!==source()) || intelligence.companionPending()){e.preventDefault();e.returnValue=true}
}
window.onunhandledrejection=e=>notify(e.reason.message)

function showLayoutInfo(layout,engine,warnings=[]){
  const badge=$('#layoutBadge'),notice=$('#notice')
  badge.hidden=!layout
  notice.hidden=!warnings.length
  notice.textContent=warnings.join(' ')
  badge.classList.toggle('warn',warnings.length>0)
  badge.textContent=layout||''
  badge.title=warnings.join('\n')||'Rendered locally with D2'
}
const canvas=$('#canvas'),drawing=$('#drawing')
let scale=1,x=0,y=0,w,h,auto=true,rendered
const storySlides=setupStory(editor,{source,rendered:()=>rendered,notify,
  project:async({text,explanations})=>{
    const result=await api('d2',{text,sourceFormat:'d2',previewLayout:'elk'})
    return buildD2(withExplanations(result,explanations))
  }})
const minimap=setupMinimap(canvas,drawing,(dx,dy)=>{
  if(visual.busy)return
  auto=false
  focused=null
  x+=dx
  y+=dy
  transform()
})
const visual=setupVisual(editor,{
  notify,api,openIcons:id=>iconLibrary.open(id),getCanvas:()=>canvas,
  flowConnect:(...args)=>studio.flowConnect(...args),onSelect:id=>studio.selectNode(id),onEdge:id=>studio.selectEdge(id),inspected:()=>studio.inspected,
  flowRemove:ids=>studio.flowRemove(ids),onConnect:(from,to)=>studio.connected(from,to),format:()=>sourceFormat(name),
  dialog:title=>studio.dialog(title),
  arrangeAgain:text=>{
    d2.arrangeAgain(text)
    if(text===source())schedule()
  },
  holdViewport:()=>{auto=false;focused=null},
  refit:()=>{auto=true;focused=null},
  panBy:(dx,dy)=>{x+=dx;y+=dy;transform()}
})
function transform(){
  drawing.style.transform=`translate(-50%,-50%) translate(${x}px,${y}px) scale(${scale})`
  $('#percent').textContent=Math.round(scale*100)+'%'
  minimap.update()
}
function zoom(value){
  focused=null
  auto=false
  const old=scale
  scale=Math.max(.01,Math.min(10,value))
  x*=scale/old
  y*=scale/old
  transform()
}
function fit(){
  focused=null
  $('#groups').value=''
  $('#tree .chosen')?.classList.remove('chosen')
  auto=true
  x=y=0
  // Lane frames extend to the edges of the SVG. Reserve space on both
  // sides of the centre line so the floating controls never cover headers.
  const clearance=drawing.querySelector('[data-lane]')?136:80
  scale=Math.max(.01,Math.min(1.35,(canvas.clientWidth-(canvas.clientWidth>660?134:10))/w,(canvas.clientHeight-clearance)/h))||1
  transform()
}
let focused=null,outlined=[]
new ResizeObserver(()=>{
  if(focused)focusItem(focused)
  else if(auto && w)fit()
}).observe(canvas)
// Opening or closing the inspector resizes the canvas, which centers the
// drawing. Hold the drawing still instead, then pan only if the target ends up
// outside the canvas or behind the toolbar.
function holdStill(resize,target){
  const measure=()=>{const {left,width}=canvas.getBoundingClientRect();return {width,middle:left+width/2}}
  const before=measure()
  resize()
  const after=measure(),reveal=target&&after.width<before.width
  // A fitted drawing is fitted again, unless that would move the selection.
  if(focused||!before.width||!after.width||before.width===after.width||auto&&!reveal)return
  auto=false
  x+=before.middle-after.middle
  transform()
  if(reveal){
    const gap=12,area=canvas.getBoundingClientRect(),bar=$('#floatBar').getBoundingClientRect(),box=target.getBoundingClientRect()
    // The least movement that fits the box; one larger than the space stays.
    const into=(start,end,from,to)=>end-start>to-from?0:start<from?from-start:end>to?to-end:0
    const dy=into(box.top,box.bottom,area.top+gap,area.bottom-gap)
    const beside=bar.height>bar.width&&box.top+dy<bar.bottom+gap&&box.bottom+dy>bar.top-gap
    // Selecting a box then adds its connection handle on the right.
    const handle=target.matches('g.node')&&!target.querySelector('.az-edit-port')?22*scale:0
    x+=into(box.left,box.right+handle,beside?bar.right+gap:area.left+gap,area.right-gap)
    y+=dy
    transform()
  }
}
function sourceTab(outline){
  $('#tree').hidden=!outline
  $('#codeTab').setAttribute('aria-pressed',String(!outline))
  $('#treeTab').setAttribute('aria-pressed',String(outline))
  if(!outline)editor.requestMeasure()
}
$('#codeTab').onclick=()=>sourceTab(false)
$('#treeTab').onclick=()=>sourceTab(true)
function focusItem(item){
  const rect=item.element.getBoundingClientRect()
  const bounds=drawing.firstElementChild.getBoundingClientRect()
  const dx=(bounds.left+bounds.width/2-rect.left-rect.width/2)/scale
  const dy=(bounds.top+bounds.height/2-rect.top-rect.height/2)/scale
  zoom(scale*Math.min((canvas.clientWidth-44)/rect.width,(canvas.clientHeight-108)/rect.height,1.5/scale))
  x=dx*scale
  y=dy*scale
  transform()
  focused=item
  $('#groups').value=item.group?item.id:item.parent?.id??''
  $('#tree .chosen')?.classList.remove('chosen')
  item.button?.classList.add('chosen')
}
// Only a legacy endpoint pair can select the first parallel connection.
function locate({node,src,dst,edge,operation}){
  if(!studio.design())return
  const svg=drawing.firstElementChild
  drawing.querySelector('.located')?.classList.remove('located')
  const element=node?[...drawing.querySelectorAll('g[data-id]')].find(g=>g.dataset.id===node):
    svg?.d2?.edges.find(e=>operation?e.operation===operation:edge?e.id===edge:joins(e,src,dst))?.group
  if(!element)return notify('This target is not in the current preview.')
  studio.inspect(element)
  element.classList.add('located')
  focusItem(outlined.find(item=>item.element===element)||{element})
}
function outline(svg){
  const select=$('#groups')
  select.replaceChildren(new Option('All groups',''))
  const tree=$('#tree')
  tree.replaceChildren()
  const clusters=[...svg.querySelectorAll('g.cluster')].reverse()
  select.hidden=!clusters.length
  $('#treeTab').hidden=!svg.d2.nodes.size
  const previous=focused?.element.dataset.id
  focused=null
  const search=document.createElement('input')
  search.type='search'
  search.placeholder='Find a group, service or ID'
  search.setAttribute('aria-label','Search outline')
  tree.append(search)
  const items=[]
  const palette=[['#f2f0ff','#8671d5'],['#eaf6ff','#508cc4'],['#edfaf5','#489a82'],['#fff5e7','#c48a47']]
  for(const [index,group] of clusters.entries()){
    const label=group.querySelector('.cluster-label')
    const rect=group.querySelector(':scope > rect')
    const [fill,stroke]=palette[index%palette.length]
    if(rect){
      if(!rect.style.fill)rect.style.fill=fill
      if(!rect.style.stroke)rect.style.stroke=stroke
      if(!rect.style.strokeWidth)rect.style.strokeWidth='2.5px'
      rect.setAttribute('rx',12)
    }
    if(label)label.querySelectorAll('text,tspan').forEach(t=>t.style.fontWeight='bold')
    const title=group.d2Shape?.label?.replaceAll('\n',' ')||label?.textContent.trim()||group.dataset.id
    select.add(new Option(title,String(index)))
    items.push({element:group,title,group:true,id:String(index)})
  }
  const groups=items.slice()
  for(const node of svg.querySelectorAll('g.node')){
    const label=node.querySelector('.nodeLabel p,.nodeLabel,.label .row')||node.querySelector('.label')
    const title=node.d2Shape?.label?.replaceAll('\n',' ')||label?.innerText?.split('\n')[0]||label?.textContent.trim()||node.textContent.trim()||node.dataset.id||node.id
    items.push({element:node,title})
  }
  // D2 IDs preserve membership even when a layout overlaps unrelated groups.
  for(const item of items){
    item.button=document.createElement('button')
    item.button.title=item.element.dataset.id
    item.button.textContent=item.title
    item.button.onclick=e=>{e.preventDefault();focusItem(item)}
    if(item.group){
      item.row=document.createElement('details')
      item.row.innerHTML='<summary></summary><div class="branch"></div>'
      item.row.firstChild.append(item.button)
      if(!svg.d2.sequence){
        const fold=document.createElement('button')
        fold.textContent='−'
        fold.title=`Collapse ${item.title} in Explore`
        fold.setAttribute('aria-label',fold.title)
        fold.className='foldPreview'
        fold.onclick=e=>{e.preventDefault();explorer.open(item.element.dataset.id);studio.page('explore')}
        item.row.firstChild.append(fold)
      }
      item.row.open=true
    }else{
      item.row=item.button
      item.row.className='leaf'
      const shape=item.element.querySelector('.label-container,rect,polygon,path')
      if(shape)item.row.style.setProperty('--swatch',getComputedStyle(shape).fill)
    }
  }
  // A copy: the select's option values index groups in their original order.
  const byDepth=[...groups].sort((a,b)=>b.element.dataset.id.length-a.element.dataset.id.length)
  for(const item of items){
    item.parent=byDepth.find(g=>item.element.dataset.id.startsWith(g.element.dataset.id+'.'))
    const branch=item.parent?.row.lastChild||tree
    branch.append(item.row)
  }
  search.oninput=()=>{
    const query=search.value.trim().toLowerCase()
    for(const item of items)item.row.hidden=true
    for(const item of items){
      const shape=item.element.d2Shape
      if(!`${item.title} ${shape.id} ${shape.icon||''}`.toLowerCase().includes(query))continue
      for(let row=item;row;row=row.parent){
        row.row.hidden=false
        if(row.group&&query)row.row.open=true
      }
    }
  }
  select.onchange=()=>{
    if(select.value==='')return fit()
    const item=groups[Number(select.value)]
    focusItem(item)
    item.button.scrollIntoView({block:'nearest'})
  }
  outlined=items
  const match=previous&&items.find(i=>i.element.dataset.id===previous)
  if(match)focusItem(match)
}
// Zoom and the screen position of one stable node: the selection, or the node
// nearest the middle of the canvas that the next drawing still contains.
function captureView(){
  if(auto||!drawing.querySelector('g.node'))return
  const area=canvas.getBoundingClientRect(),cx=area.left+area.width/2,cy=area.top+area.height/2
  const centre=el=>{const r=el.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]}
  const nodes=[...drawing.querySelectorAll('g.node[data-id]')].map(el=>{
    const point=centre(el)
    return {id:el.dataset.id,point,rank:el.dataset.id===visual.selected?-1:Math.hypot(point[0]-cx,point[1]-cy)}
  }).sort((a,b)=>a.rank-b.rank)
  const zoomed=scale
  return ()=>{
    auto=false
    scale=zoomed
    transform()
    const next=new Map([...drawing.querySelectorAll('g.node[data-id]')].map(el=>[el.dataset.id,el]))
    const anchor=nodes.find(n=>next.has(n.id))
    if(!anchor)return
    const [px,py]=centre(next.get(anchor.id))
    x+=anchor.point[0]-px
    y+=anchor.point[1]-py
    transform()
  }
}
let keepView=false
function schedule(reset=false){
  const keep=keepView&&!reset
  $('#d2Layout').value=layoutOf(source())
  $('#d2Routing').value=routingOf(source(),isAzWeave(name))
  $('#refs b').textContent=references(source()).length
  const id=++sequence
  clearTimeout(renderTimer)
  rendered=null
  studio.invalidate(reset)
  explorer.update(name,null,null)
  if(reset){
    focused=null
    visual?.exit()
    $('#treeTab').hidden=true
    $('#codeTab').click()
    $('#groups').hidden=true
    showLayoutInfo(null)
    drawing.replaceChildren()
    $('#syntaxError').hidden=true
    auto=true
  }
  renderTimer=setTimeout(async()=>{
    const code=source()
    try{
      if(!code.trim()) {visual.exit();focused=null;drawing.replaceChildren();$('#treeTab').hidden=$('#groups').hidden=true;$('#syntaxError').hidden=true;showLayoutInfo(null);studio.invalid();return}
      if(!drawing.firstElementChild)showLayoutInfo(null,null,[`Rendering ${layoutOf(code).toUpperCase()} preview…`])
      const show=async result=>{
        while(id===sequence&&visual.busy)await new Promise(requestAnimationFrame)
        if(id!==sequence)return
        const restoreView=keep?captureView():null
        visual.beforeRender(code)
        showLayoutInfo(result.layout,result.engine,result.warnings)
        drawing.replaceChildren(result.element)
        const svg=drawing.firstElementChild
        svg.ports=readPorts(code)
        const box=svg.viewBox.baseVal
        w=box.width||svg.width.baseVal.value
        h=box.height||svg.height.baseVal.value
        svg.style.maxWidth='none'
        svg.setAttribute('width',w)
        svg.setAttribute('height',h)
        if(studio.cards)styleCards(svg)
        outline(svg)
        attachLinks(svg,code)
        $('#syntaxError').hidden=true
        rendered=new XMLSerializer().serializeToString(svg)
        linkIcons(svg,svg.d2,key=>studio.openBoard(key))
        explorer.update(name,svg,rendered)
        minimap.render(rendered)
        visual.afterRender(svg,code)
        studio.render(svg,code,rendered,result.warnings?.length||0)
        if(restoreView)restoreView()
        else if(auto)fit()
      }
      const result=await d2.render(code)
      await show(result)
      // TALA carries on after an interim ELK preview. Replace the preview when
      // it finishes, unless the source has moved on.
      if(result.pending&&id===sequence)d2.render(code,true).then(async final=>{
        // Don't rearrange the drawing under an open dialog or a visual edit.
        while(id===sequence&&(document.querySelector('dialog[open]')||visual.busy||
          $('#inspector')?.contains(document.activeElement)))
          await new Promise(resolve=>setTimeout(resolve,250))
        if(id!==sequence)return
        if(final.arranged==='tala')return show(final)
        showLayoutInfo(result.layout,result.engine,final.warnings)
      }).catch(()=>{})
    }catch(e){
      if(id!==sequence)return
      showLayoutInfo(null)
      focused=null
      rendered=null
      visual?.exit()
      $('#treeTab').hidden=$('#groups').hidden=true
      $('#codeTab').click()
      $('#syntaxError').textContent=(drawing.firstElementChild?'Last valid preview · ':'')+e.message
      $('#syntaxError').hidden=false
      studio.invalid()
    }
  },reset||visual.active?0:280)
}
$('#plus').onclick=()=>zoom(scale*1.2)
$('#minus').onclick=()=>zoom(scale/1.2)
$('#fit').onclick=()=>{$('#groups').value='';fit()}
$('#percent').onclick=()=>{x=y=0;zoom(1)}
// A trackpad pinch arrives as a wheel event with ctrlKey set. Everything else
// pans, unless the user chose wheel zoom in Settings.
canvas.onwheel=e=>{
  if(visual.busy){e.preventDefault();return}
  if(e.target.closest('pre,#blankArchitecture'))return
  e.preventDefault()
  const unit=e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1
  let dx=e.deltaX*unit,dy=e.deltaY*unit
  const pinch=e.ctrlKey||e.metaKey
  if(!pinch&&(e.shiftKey||!studio.wheelZoom)){
    // Some browsers already turn Shift+wheel into a horizontal delta.
    if(e.shiftKey&&!dx)[dx,dy]=[dy,0]
    auto=false
    focused=null
    x-=dx
    y-=dy
    transform()
    return
  }
  const old=scale,rect=canvas.getBoundingClientRect()
  // Pinch deltas are small and frequent; a wheel notch is about 100.
  zoom(scale*Math.exp(pinch?-Math.max(-20,Math.min(20,dy))*.01:-dy*.001))
  x+=(e.clientX-rect.left-rect.width/2+0)*(1-scale/old)
  y+=(e.clientY-rect.top-rect.height/2)*(1-scale/old)
  transform()
}
canvas.onpointerdown=e=>{
  if(e.target!==canvas||e.defaultPrevented)return
  canvas.setPointerCapture(e.pointerId)
  canvas.onpointermove=m=>{auto=false;focused=null;x+=m.movementX;y+=m.movementY;transform()}
  canvas.onlostpointercapture=()=>canvas.onpointermove=null
}
function resizeSource(percent){
  const width=Math.max(20,Math.min(80,percent))
  $('#source').style.width=width+'%'
  $('#split').setAttribute('aria-valuenow',String(Math.round(width)))
}
$('#split').onkeydown=e=>{
  const current=100*$('#source').offsetWidth/$('article').clientWidth
  const width={ArrowLeft:current-5,ArrowRight:current+5,Home:20,End:80}[e.key]
  if(width==null)return
  e.preventDefault()
  e.stopPropagation()
  resizeSource(width)
}
$('#split').onpointerdown=e=>{
  const split=e.currentTarget
  split.setPointerCapture(e.pointerId)
  const rect=$('article').getBoundingClientRect()
  split.onpointermove=m=>resizeSource(100*(m.clientX-rect.left)/rect.width)
  split.onlostpointercapture=()=>split.onpointermove=null
}
$('#copy').onclick=async()=>{await navigator.clipboard.writeText(source());notify('Code copied')}
$('#undo').onclick=()=>undo(editor)
$('#redo').onclick=()=>redo(editor)
let target
function list(){
  studio.list(names,name)
}
$('#search').oninput=list
let request=0
function confirmSwitch(){
  return !intelligence.companionPending()||confirm('Discard requirements edits? Cancel and use Review → Requirements → Download companion to keep them.')
}
async function load(n,confirmed=false){
  if(n!==name&&!confirmed&&!confirmSwitch())return
  if(!studio.leave())return
  const id=++request
  // Switching files waits until a save conflict is resolved; flush shows it.
  try{await flush()}catch(e){if(conflict)return;throw e}
  const doc=n?await api('read',{name:n}):{text:''}
  if(id!==request)return
  await flush()
  if(id!==request)return
  moves.length=0
  if(n!==name)intelligence.clearCompanion()
  name=n||''
  status()
  revision=doc.revision
  editor.setState(state(doc.text))
  saved=opened=source()
  position(editor.state)
  historyButtons(editor.state)
  localStorage.setItem('last',name)
  $('#language').textContent=isAzWeave(name)?'AzWeave · Preview':'D2'
  $('#semanticSnippets').hidden=!isAzWeave(name)
  $('#status').hidden=$('article').hidden=!name
  $('#export').disabled=!name
  $('#fileSwitch').dataset.filename=name||''
  $('#azure').disabled=!name
  $('#refs').disabled=!name
  studio.loaded(name)
  studio.copyOf(name&&doc.origin,doc.text)
  list()
  schedule(true)
}
async function refresh(preferred,confirmed=false){
  const [files,legacy]=await Promise.all([api('list'),api('legacy')])
  names=files
  $('#legacy').hidden=!legacy.length
  $('#legacy').textContent=`Convert Mermaid files (${legacy.length})`
  $('#search').value=''
  await load(names.includes(preferred)?preferred:names[0],confirmed)
}
const dialog=$('dialog'),input=$('form input'),starter=$('#starter')
const firstActor=$('#firstActor'),diagramFormat=$('#diagramFormat')
starter.addEventListener('change',()=>{
  diagramFormat.hidden=!Object.hasOwn(drawings,starter.value)
  firstActor.hidden=firstActor.disabled=starter.value!=='blankSequence'
})
const architectures={blankAzWeave,azure,fabric,sales,commerce:commerceStarter,azweave:previewStarter,platform:platformStarter}
const baselines=new Map(referenceStarters.map(reference=>['reference:'+reference.id,reference]))
const referenceGroup=document.createElement('optgroup')
referenceGroup.label='Reference architectures (.azweave preview)'
for(const [value,{title}] of baselines)referenceGroup.append(new Option('AzWeave · '+title,value))
starter.append(referenceGroup)
function promptFor(action,n='',text,message=''){
  const deleting=action==='Delete'
  const creating=action==='Create',copying=action==='Save a copy'
  starter.hidden=!creating
  starter.selectedIndex=0
  diagramFormat.hidden=true
  diagramFormat.value='azweave'
  firstActor.value=''
  firstActor.hidden=firstActor.disabled=true
  dialog.querySelector('h2').textContent=copying?'Save a copy':action+' diagram'+(deleting?'?':'')
  input.hidden=input.disabled=deleting
  input.value=stem(n)
  $('form p').textContent=deleting?`Permanently delete “${n}” and any attached documentation ${words.removal}?`:
    action==='Duplicate'?'The copy includes diagram source only. Attached documentation stays with the original.':message
  // Guidance reads as a note; the delete warning and errors keep the alert colour.
  $('form p').classList.toggle('note',!deleting)
  const submit=$('form .primary')
  submit.textContent=action
  $('form').onsubmit=async function submitDiagram(e){
    e.preventDefault()
    submit.disabled=true
    try{
      if(!copying)await flush()
      else if(!conflict||text!==source())throw Error('The draft changed. Close this dialog and try again.')
      const typed=input.value.trim()
      const reference=baselines.get(starter.value)
      const drawing=creating&&Object.hasOwn(drawings,starter.value)
      const format=creating?(drawing?diagramFormat.value:'azweave'):sourceFormat(n)
      if(!deleting&&nativeName(typed)&&sourceFormat(typed)!==format)
        throw Error(`Use .${format} for this ${creating?'template':'diagram'}.`)
      const base=stem(typed)
      if(!deleting&&!base)throw Error('Enter a name.')
      const next=base+'.'+format
      if(creating&&starter.value==='proposal'){
        dialog.close()
        return previewProposal(api,base,async (text,json)=>{
          if(!confirmSwitch())throw Error('Creation cancelled. Download your current requirements before changing diagrams.')
          await flush()
          await api('create',{name:next,text})
          await refresh(next,true)
          if(name===next)intelligence.attachCompanion(base+'.spec.json',json)
        })
      }
      // Confirm before a create, rename or delete can change the active file.
      const switching=text!==undefined||n===name
      if(switching&&!confirmSwitch())return
      if(text!==undefined){
        const template=drawing?drawingSource(starter.value,format,firstActor.value):reference?.text??architectures[starter.value]
        const sequence=creating&&['blankSequence','loginSuccess','loginSequence'].includes(starter.value)
        // Older servers can serve a rebuilt editor while retaining their original compiler.
        if(sequence||(creating&&format==='azweave'&&serverVersion!==latestAzWeaveVersion)){
          const graph=await api('d2',{text:template,sourceFormat:format,...(sequence?{}:{check:true,previewLayout:'elk'})})
          if(!dialog.open||$('form').onsubmit!==submitDiagram)return
          if(sequence)verifySequence(parseSequence(template),graph)
        }
        const created=await api('create',{name:next,text:creating?template:text})
        if(copying){
          // Only a successful exclusive create releases the conflict. Never
          // flush the draft against the original file's changed revision.
          intelligence.clearCompanion()
          name=next
          saved=text
          revision=created.revision
          conflict=false
        }
      }
      else{
        const rev=n===name?revision:(await api('read',{name:n})).revision
        await api(deleting?'delete':'rename',{name:n,revision:rev,to:next})
        if(n===name)name=''
      }
      dialog.close()
      await refresh(text===undefined && name?name:next,switching)
      if(creating&&starter.value==='blankAzWeave'&&name===next)studio.design(true)
    }catch(e){$('form p').classList.remove('note');$('form p').textContent=e.message}
    finally{submit.disabled=false}
  }
  dialog.showModal()
  if(!deleting)input.select()
}
$('form .outline').onclick=()=>dialog.close()
$('#createDiagram').onclick=()=>promptFor('Create','Untitled','')
$('#rename').onclick=()=>promptFor('Rename',name)
$('#edit').onclick=()=>promptFor('Rename',target)
$('#duplicate').onclick=async()=>promptFor('Duplicate',`${stem(target)} copy.${sourceFormat(target)}`,target===name?source():(await api('read',{name:target})).text)
$('#delete').onclick=()=>promptFor('Delete',target)
$('#import').onclick=()=>$('#file').click()
async function importDiagram(filename,text){
  const fence=text.trim().match(/^```(mermaid|d2|azweave)\s+([\s\S]*?)\s*```$/i)
  const convert=fence?fence[1].toLowerCase()==='mermaid':/\.(mmd|mermaid)$/i.test(filename)||
    !nativeName(filename)&&/^\s*(flowchart|graph|architecture-beta|sequenceDiagram|gantt)\b/m.test(text)
  const content=fence?.[2]??text
  const result=convert?await api('convertMermaid',{text:content}):{text:content}
  const base=filename.replace(/\.[^.]+$/,'')
  const suffix=!convert&&(fence?fence[1].toLowerCase()==='azweave':isAzWeave(filename))?'.azweave':'.d2'
  let next=base+suffix
  for(let i=2;names.some(n=>n.toLowerCase()===next.toLowerCase());i++)next=base+' '+i+suffix
  $('#legacyDialog').close()
  promptFor('Import',next,result.text,convert?['Converted to D2. Original preserved.',...result.warnings].join(' '):'')
}
$('#legacy').onclick=async()=>{
  const list=$('#legacyFiles')
  list.replaceChildren()
  $('#legacyError').textContent=''
  for(const name of await api('legacy')){
    const button=document.createElement('button')
    button.textContent=name
    button.onclick=async()=>{
      try{await importDiagram(name,(await api('read',{name})).text)}
      catch(e){$('#legacyError').textContent=e.message}
    }
    list.append(button)
  }
  $('#legacyDialog').showModal()
}
$('#file').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  e.target.value=''
  await importDiagram(file.name,await file.text())
}
let optionsTrigger
function closeMenus(returnFocus=false){
  document.querySelectorAll('.menu').forEach(m=>m.hidden=true)
  optionsTrigger?.setAttribute('aria-expanded','false')
  if(returnFocus)optionsTrigger?.focus()
  optionsTrigger=null
}
$('#actions').addEventListener('focusout',e=>{
  if(!e.currentTarget.contains(e.relatedTarget))closeMenus()
})
$('#actions').onkeydown=e=>{
  if(e.key==='Escape'){e.preventDefault();closeMenus(true);return}
  const items=[...e.currentTarget.querySelectorAll('button')]
  const i=items.indexOf(e.target)
  const next={ArrowDown:(i+1)%items.length,ArrowUp:(i+items.length-1)%items.length,Home:0,End:items.length-1}[e.key]
  if(next!=null){e.preventDefault();items[next].focus()}
}
document.addEventListener('click',e=>{
  if(!e.target.closest('[data-options]'))closeMenus(!!e.target.closest('#actions'))
},true)
document.onkeydown=e=>{
  if((visual.active||drawing.firstElementChild?.d2?.sequence)&&!$('#designArea')?.inert&&!document.querySelector('dialog[open]')&&(e.ctrlKey||e.metaKey)&&!e.target.closest('input,textarea,[contenteditable=true],dialog')&&/^[zy]$/i.test(e.key)){
    e.preventDefault()
    if(!visual.busy)(e.shiftKey||e.key.toLowerCase()==='y'?redo:undo)(editor)
  }
  if(e.key==='Escape')closeMenus()
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==='s'){e.preventDefault();flush().then(()=>notify(savedMessage()),e=>conflict||notify(e.message))}
}
async function exportDiagram(format){
  const semantic=isAzWeave(name)
  if(!rendered&&format!==sourceFormat(name)&&!(format==='portable'&&!semantic))return notify('Wait for a valid preview before exporting.')
  const link=document.createElement('a')
  const title=stem(name),projection=drawing.firstElementChild?.d2
  const code=semantic?projection?.compiledD2:source()
  link.download=title+'.'+format
  let blob=new Blob([rendered],{type:'image/svg+xml'})
  if(format==='d2'||format==='azweave'){
    let text=format==='azweave'?source():code
    // Lets an assistant check a returned copy against its own version.
    if(hosted&&format===sourceFormat(name)){
      try{
        const {origin}=await api('read',{name})
        if(origin){studio.handedOver(text);text=stampCopy(text,origin)}
      }catch{/* The download matters more than its origin. */}
    }
    blob=new Blob([text],{type:'text/plain'})
  }
  if(format==='json')blob=new Blob([JSON.stringify(projection.model,null,2)+'\n'],{type:'application/json'})
  if(format==='mmd'){
    if(/^# @flowchart /m.test(code)&&!confirm('Mermaid loses explicit Start and End roles and swimlane ownership. Keep the original source to preserve them. Export anyway?'))return
    const result=await api('exportMermaid',{text:code})
    if(projection?.sequence&&!confirm(result.warnings.join('\n')+'\nExport a Mermaid copy?'))return
    if(semantic)result.warnings.unshift('Mermaid omits the AzWeave semantic model.')
    blob=new Blob([result.text],{type:'text/plain'})
    if(result.warnings.length)notify(result.warnings.join(' '))
  }
  if(format==='html'){
    if(projection?.nodes.size&&!projection.sequence){
      if(!confirm(viewerWarning+'\n\nExport offline viewer?'))return
      const xml=rendered,file=name
      try{
        const template=await viewerTemplate()
        if(file!==name||xml!==rendered)return notify('Preview changed. Export again.')
        const html=offlineViewer(template,file,{...projection,svg:xml,shapes:[...projection.nodes.values()]})
        blob=new Blob([html],{type:'text/html'})
      }catch(error){return notify(error.message)}
    }else blob=new Blob([viewer(title,source(),rendered)],{type:'text/html'})
  }
  if(format==='story'){
    link.download=title+' - Presentation.html'
    try{
      const original=source(),file=name,slides=await storySlides()
      if(file!==name||original!==source()||!rendered)return notify('Preview changed. Export again.')
      blob=new Blob([viewer(title,original,rendered,slides)],{type:'text/html'})
    }
    catch(error){return notify(error.message)}
  }
  if(format==='portable'){
    link.download=title+' portable.d2'
    blob=new Blob([portableD2(code)],{type:'text/plain'})
  }
  if(format==='png'){
    try{blob=await svgToPng(rendered,w,h)}catch(error){return notify(error.message)}
  }
  link.href=URL.createObjectURL(blob)
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
// Pick up MCP changes only while the editor still matches its saved revision.
let syncing=false
async function syncLibrary(){
  if(syncing||conflict||document.hidden||document.querySelector('dialog[open]')||pending||saved!==source())return
  syncing=true
  const current=name,hash=revision,id=request
  try{
    const files=await api('list')
    const doc=current&&files.includes(current)?await api('read',{name:current}):null
    if(id!==request||current!==name||hash!==revision||pending||saved!==source()||document.querySelector('dialog[open]'))return
    if(JSON.stringify(files)!==JSON.stringify(names)){names=files;list()}
    if(doc&&doc.revision!==hash){
      revision=doc.revision
      moves.length=0
      const before=source(),next=doc.text.replace(/\r\n?/g,'\n')
      saved=next
      if(next===before)return
      // One undoable edit of the changed range keeps the caret, selection,
      // zoom and undo history. Undo writes the previous text as a normal save.
      let from=0,to=before.length,end=next.length
      while(from<to&&from<end&&before[from]===next[from])from++
      while(to>from&&end>from&&before[to-1]===next[end-1]){to--;end--}
      keepView=true
      try{editor.dispatch({changes:{from,to,insert:next.slice(from,end)},annotations:isolateHistory.of('full')})}
      finally{keepView=false}
      clearTimeout(saveTimer)
      status()
      notify(words.synced)
    }
  }catch{/* The editor can still be exported if the local server stops. */}
  finally{syncing=false}
}
window.addEventListener('focus',syncLibrary)
setInterval(syncLibrary,5000)
const studio=setupStudio({
  rendered:()=>rendered,
  hasStory(){try{return !!rendered&&readStory(source()).length>0}catch{return false}},
  exportDiagram,connectAssistant,explorer,editor,visual,intelligence,source,notify,load,api,iconize,schedule,storySlides,locate,focusItem,holdStill,conflicted:()=>conflict,
  revision:()=>revision,flush,refreshLibrary:refresh,current:()=>name,options(n,button){
    closeMenus()
    target=n
    optionsTrigger=button
    button.setAttribute('aria-expanded','true')
    const rect=button.getBoundingClientRect()
    $('#actions').style.top=Math.min(innerHeight-135,rect.bottom)+'px'
    $('#actions').style.left=Math.min(innerWidth-165,rect.left)+'px'
    $('#actions').hidden=false
    $('#edit').focus()
  }})
refresh(localStorage.getItem('last')||'Orders platform.azweave').catch(e=>{
  // No diagram is open, so nothing is saved.
  if(!name)$('#status').hidden=true
  notify(e.message)
}).then(()=>incoming?.start({api,open:refresh,notify}))
drafts?.start()
