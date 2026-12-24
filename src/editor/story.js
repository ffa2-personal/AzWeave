import {setupStage} from './preview-stage.js'
import {previewSession} from './preview-session.js'
import {readStory,writeStory,sceneIds} from '../core/story-source.mjs'
import {isolateHistory} from '@codemirror/commands'
import {readViews,namedDrawing} from '../core/named-views.mjs'

const $=s=>document.querySelector(s)
const NS='http://www.w3.org/2000/svg'

// Work on the clean export, never the interactive canvas with selection handles.
function drawingModel(svg,rendered){
  const xml=new DOMParser().parseFromString(rendered,'image/svg+xml')
  const nodes=new Map(),edges=[],groups=[]
  for(const n of svg.querySelectorAll('g.node[data-id]')){
    const id=n.dataset.id,r=n.getBoundingClientRect()
    const label=n.d2Shape?.language?id:n.d2Shape?.label||n.querySelector('text')?.textContent||id
    nodes.set(id,{label:label.slice(0,75),r})
  }
  for(const g of svg.querySelectorAll('g.cluster[data-id]')){
    const r=g.getBoundingClientRect(),id=g.dataset.id
    const ids=[...nodes.keys()].filter(key=>key.startsWith(id+'.'))
    groups.push({id,ids,r})
  }
  const byClass=new Map([...xml.querySelectorAll('g[class]')].map(g=>[g.classList[0],g]))
  for(const {src,dst,group} of svg.d2.edges){
    const g=byClass.get(group?.classList[0])
    if(g){g.dataset.storyEdge=edges.length;edges.push({src,dst,r:group.getBoundingClientRect()})}
  }
  const questions=svg.d2.model&&(svg.d2.model.questions||[]).filter(q=>q.status==='open').map(q=>q.text)
  const explanations=svg.d2.content?.explanations?.filter(link=>!link.broken)||[]
  return {nodes,groups,edges,questions,explanations,boards:svg.d2?.boards||new Map(),root:xml.documentElement,inverse:svg.getScreenCTM().inverse()}
}

// Resolve the current questions for both Present and the offline slide export.
// Never copy the resolved list into the saved story.
function sceneCaption(scene,model){
  if(scene?.openQuestions!==true||!model.questions)return scene?.caption||''
  return [scene.caption,model.questions.join('\n')||'No open workshop questions.'].filter(Boolean).join('\n')
}

function frameScene(root,model,active){
  const boxes=[...model.nodes,...model.groups.map(g=>[g.id,g])]
    .filter(([id])=>active.has(id)).map(([,item])=>item.r)
  for(const {src,dst,r,label} of model.edges){
    if(!active.has(src)||!active.has(dst))continue
    if(r)boxes.push(r)
    if(label?.width)boxes.push(label)
  }
  if(!boxes.length)return
  const corner=(fn,a,b)=>new DOMPoint(fn(...boxes.map(r=>r[a])),fn(...boxes.map(r=>r[b]))).matrixTransform(model.inverse)
  const start=corner(Math.min,'left','top'),end=corner(Math.max,'right','bottom')
  const width=end.x-start.x+56,height=end.y-start.y+56
  root.setAttribute('viewBox',`${start.x-28} ${start.y-28} ${width} ${height}`)
  root.setAttribute('width',width)
  root.setAttribute('height',height)
}

function sceneImage(model,scenes,index,projection){
  const scene=scenes[index],board=model.boards.get(scene.board)
  if(scene.board&&!board)throw Error('A D2 board is missing. Choose another view in Story.')
  const root=(projection||board?.root||model.root).cloneNode(true)
  const active=sceneIds(scenes,index,model.nodes.keys())
  for(const {id,ids} of model.groups)if(ids.some(key=>active.has(key)))active.add(id)
  if(scene.mode==='only'||scene.mode==='reveal')frameScene(root,model,active)
  function mute(g){
    if(scene.mode==='focus')g.style.setProperty('opacity','0.13','important')
    else if(scene.mode!=='all')g.remove()
  }
  for(const g of root.querySelectorAll('g.node[data-id],g.cluster[data-id]')){
    if(!active.has(g.dataset.id))mute(g)
  }
  if(!board&&!projection&&scene.mode!=='all'){
    root.querySelectorAll('path.explanatory').forEach((path,i)=>{
      const link=model.explanations[i]
      if(!link||!active.has(link.from)||!active.has(link.to))mute(path)
    })
  }
  for(const g of root.querySelectorAll('[data-story-edge]')){
    const {src,dst}=model.edges[g.dataset.storyEdge]
    if(scene.mode!=='all'&&(!active.has(src)||!active.has(dst)))mute(g)
    else if(scene.flow){
      const path=g.querySelector('path.connection,path:not(.marker)')
      if(path)path.classList.add('story-flow')
    }
  }
  if(scene.flow){
    if(board||projection)for(const line of root.querySelectorAll('path.connection'))line.classList.add('story-flow')
    const style=document.createElementNS(NS,'style')
    style.textContent='@media (prefers-reduced-motion:no-preference){.story-flow{stroke-dasharray:9 6!important;animation:flow 1s linear infinite!important}@keyframes flow{to{stroke-dashoffset:-30}}}'
    root.append(style)
  }
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(root))
}

export function setupStory(editor,{source,rendered,notify,project}){
  const dialog=$('#story'),picker=$('#sceneList'),list=$('#sceneNodes')
  const title=$('#sceneTitle'),caption=$('#sceneCaption'),notes=$('#sceneNotes'),flow=$('#sceneFlow'),mode=$('#sceneMode')
  const questions=$('#sceneQuestions')
  let scenes,index,model,selection,original,enteredFullscreen=false
  const playing=()=>dialog.classList.contains('playing')
  let openedScenes,stage,hooks,lastFile,lastIndex=0
  const dirty=()=>JSON.stringify(scenes)!==openedScenes
  function projections(text,svg){
    const views=readViews(text),cache=new Map()
    function get(id){
      const view=views.find(v=>v.id===id)
      if(!view)throw Error('Missing saved view. Choose another diagram view.')
      if(!cache.has(id))cache.set(id,project(namedDrawing(svg.d2,view)))
      return cache.get(id)
    }
    return {views,get}
  }
  let saved,request=0
  async function refresh(){
    const token=++request
    const s=scenes[index]
    $('#sceneHeading').textContent=s?.title||'Untitled scene'
    $('#sceneDetail').textContent=sceneCaption(s,model)
    $('#scenePrompt').textContent=s?.notes||''
    if(previewSession()&&playing())$('#sceneShowNotes').hidden=!s?.notes
    $('#sceneProgress').textContent=scenes.length?`${index+1} / ${scenes.length}`:'No scenes'
    $('#sceneImage').hidden=!s
    $('#sceneEditor').querySelectorAll('input,textarea,select,button:not(#sceneAdd)').forEach(el=>el.disabled=!s)
    $('#scenePrev').disabled=$('#sceneUp').disabled=!s||index===0
    $('#sceneNext').disabled=$('#sceneDown').disabled=!s||index===scenes.length-1
    $('#sceneNext').disabled=!s||scenes.length===1
    $('#sceneNext').textContent=scenes.length>1&&index===scenes.length-1?'Restart':'Next →'
    $('#storyPlay').disabled=!s
    $('#sceneSelection').disabled=!selection.length||!s
    $('#scenePicker').hidden=!s||s.mode==='all'
    stage?.update()
    if(!s)return
    if(s.board&&!model.boards.has(s.board)){
      $('#sceneImage').hidden=true
      $('#sceneDetail').textContent='This D2 board is missing. Choose another diagram view.'
      return
    }
    picker.options[index].textContent=`${index+1}. ${s.title||'Untitled'}`
    const visible=sceneIds(scenes,index,model.nodes.keys())
    const missing=[...visible].filter(id=>!model.nodes.has(id))
    $('#sceneWarning').textContent=missing.length?'Missing: '+missing.join(', '):
      !visible.size&&model.nodes.size?'Choose components for this scene.':''
    const image=$('#sceneImage')
    if(s.view){
      image.hidden=true
      try{
        const projected=await saved.get(s.view)
        if(request!==token)return
        image.src=sceneImage(model,scenes,index,projected)
        image.hidden=false
      }catch(e){if(request===token)$('#sceneDetail').textContent=e.message;return}
    }else image.src=sceneImage(model,scenes,index)
    if(playing()&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
      image.animate([{opacity:.25},{opacity:1}],{duration:250})
  }
  function show(i){
    index=Math.max(0,Math.min(i,scenes.length-1))
    if(previewSession()){
      lastIndex=index
      if(playing()){
        $('#scenePrompt').hidden=true
        $('#sceneShowNotes').setAttribute('aria-expanded','false')
      }
    }
    const s=scenes[index]
    picker.replaceChildren(...scenes.map((item,j)=>new Option(`${j+1}. ${item.title||'Untitled'}`,j)))
    picker.selectedIndex=index
    title.value=s?.title||''
    caption.value=s?.caption||''
    notes.value=s?.notes||''
    flow.checked=!!s?.flow
    questions.checked=s?.openQuestions===true
    mode.value=s?.view||s?.board||s?.mode||'all'
    for(const box of list.querySelectorAll('input'))box.checked=!!s?.ids.includes(box.value)
    refresh()
  }
  function add(){
    const at=scenes.length?index+1:0
    scenes.splice(at,0,{title:at?`Scene ${at+1}`:'Architecture overview',caption:'',notes:'',
      ids:[...selection],mode:selection.length?'focus':'all',flow:false})
    show(at)
  }
  function open(){
    if(!rendered())return notify('Wait for a valid preview.')
    if(!previewSession()){
      $('#storyPlay span').textContent='Start presentation'
      $('#storyPlay').setAttribute('aria-label','Start presentation')
    }
    original=source()
    try{scenes=readStory(original)}catch{return notify('Check the @story comment in Code.')}
    const svg=$('#drawing svg')
    model=drawingModel(svg,rendered())
    questions.parentElement.hidden=!model.questions
    mode.querySelectorAll('optgroup').forEach(el=>el.remove())
    try{saved=projections(original,svg)}catch(e){return notify(e.message)}
    if(saved.views.length){
      const options=document.createElement('optgroup')
      options.label='Saved views'
      for(const view of saved.views)options.append(new Option(view.name,view.id))
      mode.append(options)
    }
    if(model.boards.size){
      const options=document.createElement('optgroup')
      options.label='D2 boards'
      for(const [key,b] of model.boards)options.append(new Option(`${b.kind} · ${b.title}`,key))
      mode.append(options)
    }
    selection=[...svg.querySelectorAll('g.node.selected')].map(g=>g.dataset.id)
    list.replaceChildren()
    for(const [id,{label}] of model.nodes){
      const row=document.createElement('label'),box=document.createElement('input')
      box.type='checkbox'
      box.value=id
      row.append(box,label===id?id:`${label} · ${id}`)
      list.append(row)
    }
    const resume=previewSession()&&lastFile===hooks?.current()?lastIndex:0
    lastFile=hooks?.current()
    if(scenes.length)show(resume)
    else{
      if(model.nodes.size||!model.boards.size)add()
      for(const [board,b] of model.boards)scenes.push({board,title:b.title,mode:'all',caption:'',notes:'',flow:false,ids:[]})
      if(model.boards.size)show(0)
    }
    openedScenes=JSON.stringify(scenes)
    dialog.show()
    if(previewSession()){
      stage.update()
      if(!readStory(original).length&&!dialog.classList.contains('editingStory'))hooks.editStory.click()
    }
    $('#storyPlay').focus({preventScroll:true})
  }
  $('#sceneEditor').oninput=e=>{
    if(e.target===picker)return
    const s=scenes[index]
    Object.assign(s,{title:title.value,caption:caption.value,notes:notes.value,flow:flow.checked})
    if(e.target===questions){
      if(questions.checked)s.openQuestions=true
      else delete s.openQuestions
    }
    if(e.target===mode){
      s.board=model.boards.has(mode.value)?mode.value:undefined
      s.view=saved.views.find(v=>v.id===mode.value)?.id
      s.mode=s.board||s.view?'all':mode.value
      if(s.board||s.view)s.ids=[]
    }
    if(list.contains(e.target))s.ids=[...list.querySelectorAll(':checked')].map(el=>el.value)
    stage?.update()
    if(e.target===notes){$('#scenePrompt').textContent=s.notes;return}
    if(e.target===caption||e.target===title){
      $('#sceneHeading').textContent=s.title
      $('#sceneDetail').textContent=sceneCaption(s,model)
      picker.options[index].textContent=`${index+1}. ${s.title}`
    }else refresh()
  }
  picker.onchange=()=>show(picker.selectedIndex)
  $('#sceneAdd').onclick=add
  $('#sceneRemove').onclick=()=>{scenes.splice(index,1);show(index)}
  $('#sceneClear').onclick=()=>{scenes[index].ids=[];show(index)}
  $('#sceneSelection').onclick=()=>{scenes[index].ids=[...selection];show(index)}
  $('#sceneNeighbors').onclick=()=>{
    const ids=new Set(scenes[index].ids),next=new Set(ids)
    for(const {src,dst} of model.edges){
      if(ids.has(src)&&model.nodes.has(dst))next.add(dst)
      if(ids.has(dst)&&model.nodes.has(src))next.add(src)
    }
    scenes[index].ids=[...next]
    show(index)
  }
  function move(delta){
    scenes.splice(index+delta,0,...scenes.splice(index,1))
    show(index+delta)
  }
  $('#sceneUp').onclick=()=>move(-1)
  $('#sceneDown').onclick=()=>move(1)
  $('#scenePrev').onclick=()=>show(index-1)
  $('#sceneNext').onclick=()=>show(index===scenes.length-1?0:index+1)
  function play(on,at=previewSession()?index:0){
    // Only the full-screen player owns keyboard focus. The docked editor
    // stays non-modal so the workspace navigation remains available.
    if(on===playing())return
    dialog.close()
    dialog.classList.toggle('playing',on)
    $('#scenePrompt').hidden=true
    $('#sceneShowNotes').setAttribute('aria-expanded','false')
    $('#sceneShowNotes').hidden=$('#storyStop').hidden=!on
    if(previewSession())stage.update()
    if(on){
      dialog.showModal()
      show(at)
      $('#storyStop').focus()
      if(!document.fullscreenElement&&document.documentElement.requestFullscreen)
        document.documentElement.requestFullscreen().then(()=>enteredFullscreen=true).catch(()=>{})
    }else{
      dialog.show()
      $('#storyPlay').focus()
      if(enteredFullscreen&&document.fullscreenElement)document.exitFullscreen().catch(()=>{})
      enteredFullscreen=false
    }
  }
  $('#storyPlay').onclick=()=>play(true)
  $('#storyStop').onclick=()=>play(false)
  $('#sceneShowNotes').onclick=()=>{
    const prompt=$('#scenePrompt')
    if(previewSession()&&prompt.hidden&&prompt.textContent&&!confirm('Show speaker notes on this screen? Anyone watching can read them.'))return
    prompt.hidden=!prompt.hidden
    $('#sceneShowNotes').setAttribute('aria-expanded',String(!prompt.hidden))
  }
  dialog.onkeydown=e=>{
    e.stopPropagation()
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){
      e.preventDefault()
      if(!playing())$('#storySave').click()
      return
    }
    if(!playing()){
      if(!e.target.closest('input,textarea,select')){
        if(e.key==='Escape')$('#storyClose').click()
        if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
          e.preventDefault()
          show(index+(e.key==='ArrowRight'?1:-1))
        }
      }
      return
    }
    if(e.target.tagName==='SELECT'&&e.key!=='Escape')return
    if(['ArrowRight','PageDown','ArrowLeft','PageUp','Home','End','Escape'].includes(e.key)){
      e.preventDefault()
      if(e.key==='Escape')play(false)
      else show(({Home:0,End:scenes.length-1})[e.key]??index+(['ArrowLeft','PageUp'].includes(e.key)?-1:1))
    }
  }
  dialog.oncancel=e=>{if(playing()){e.preventDefault();play(false)}}
  const discard=()=>JSON.stringify(scenes)===openedScenes||confirm('Discard unsaved story changes?')
  $('#storyClose').onclick=()=>{if(discard())dialog.close()}
  $('#storySave').onclick=()=>{
    if(previewSession()&&scenes.some(s=>s.ids.some(id=>!model.nodes.has(id))||s.board&&!model.boards.has(s.board)||s.view&&!saved.views.some(v=>v.id===s.view)))return notify('Fix missing components or views before saving the story.')
    if(previewSession()&&hooks.conflicted())return notify('Resolve the save conflict before editing.')
    if(original!==source())return notify('The diagram changed. Reopen Story.')
    const next=writeStory(original,true,scenes)
    dialog.close()
    if(next!==original)editor.dispatch({changes:{from:0,to:original.length,insert:next},annotations:isolateHistory.of('full')})
  }
  const slides=async()=>{
    const story=readStory(source()),svg=$('#drawing svg'),drawing=drawingModel(svg,rendered())
    const projected=projections(source(),svg),result=[]
    for(const [i,scene] of story.entries()){
      const view=scene.view?await projected.get(scene.view):undefined
      result.push({title:scene.title,caption:sceneCaption(scene,drawing),image:sceneImage(drawing,story,i,view)})
    }
    return result
  }
  slides.start=()=>play(true,0)
  slides.preparePreview=options=>{
    hooks=options
    stage=setupStage({...options,show,play,duplicate:()=>{
      const scene=scenes[index]
      scenes.splice(index+1,0,{...scene,ids:[...scene.ids],title:(scene.title+' copy').slice(0,120)})
      show(index+1)
    },read:()=>({scenes,index,dirty:dirty(),hasStory:readStory(original).length>0})})
  }
  slides.open=open
  slides.dirty=dirty
  slides.discard=discard
  return slides
}
