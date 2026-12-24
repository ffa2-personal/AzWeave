import {$,add,button,link,tool} from './studio-controls.js'
import {since} from '../core/azweave.mjs'
import {workshopAdoption} from './enable-workshop.js'
import {isD2Name} from '../core/d2-source.mjs'
import {isAzWeave} from '../core/formats.mjs'
import {createElement,StickyNote,Type,Users,SquareDashed,Layers,TextQuote} from 'lucide'

const doc=document.body
export function setupPreview(app){
  const {navigate,dialog,actions,mode,current,openView,contentTools,showPanel,visual}=app
  const top=$('#studioTop'),bar=$('#modebar'),floating=$('#floatBar'),popup=$('#studioDialog')
  const enabled=()=>doc.classList.contains('v2')
  const adoption=workshopAdoption(app)
  const commands=new Map()
  function register(key,name,run,ic,terms=''){
    const entry={name,run,ic,terms}
    commands.set(key,entry)
    return entry
  }
  function run(key){
    contentTools.hide()
    if(popup.open)popup.close()
    commands.get(key).run()
  }
  const exec=key=>()=>run(key)
  const click=selector=>()=>{
    const el=$(selector)
    if(el&&!el.disabled&&!el.hidden)el.click()
    else app.notify('This tool is unavailable here. Check the document type and current selection.')
  }
  for(const [key,name,ic,alias] of [
    ['home','Home','FolderOpen','My diagrams'],['design','Design','Pencil'],['review','Review','ClipboardCheck'],
    ['requirements','Requirements','ListChecks','policy evidence'],['handoff','Engineering handoff','PackageCheck','approval baseline Spec Kit'],
    ['explore','Explore','Network','views'],['present','Edit story','Play','present scenes']])
      register(key,name,()=>navigate(key),ic,alias)
  for(const [key,name] of Object.entries({catalog:'Service catalog',guidance:'Guidance',suggest:'Suggestions',questions:'Questions',decisions:'Decisions',journeys:'Journeys',objectives:'Objectives',intent:'Intent',changes:'Changes',model:'Model'}))
    register('view-'+key,name,()=>openView(key),'ListChecks')
  for(const key of ['canvas','split','code'])register(key,key[0].toUpperCase()+key.slice(1),()=>{navigate('design');if(doc.dataset.page==='design')mode(key)},'FileCode')
  register('findings','Review findings',()=>openView('review'),'ClipboardCheck')
  register('dependencies','Dependencies',()=>isAzWeave(current())?openView('dependencies'):openView('review'),'Network')
  register('insert','Insert',inDesign(()=>contentTools.show()),'Plus')
  register('settings','Settings',actions.settings,'Settings')
  register('shortcuts','Shortcuts',actions.shortcuts,'ListChecks')
  function inDesign(fn){
    return ()=>{
      if(doc.dataset.page!=='design'||$('#explorer').open||$('#story').open)navigate('design')
      if(doc.dataset.page!=='design'||$('#story').open||$('#explorer').open)return
      if(doc.dataset.mode==='code')mode('split')
      fn()
    }
  }
  register('directory','Find a tool',app.directory,'ListChecks','Search Studio commands')
  register('outline','Outline',inDesign(actions.outline),'ListChecks','Source tree')
  register('assistant','Connect assistant',()=>app.connectAssistant(),'Plug','MCP and plugin setup')
  register('advanced','More design tools',inDesign(()=>{app.tools(true);$('#designTools button:not([hidden]):enabled')?.focus()}),'Blocks','Advanced controls')
  register('inspector','Inspector',inDesign(()=>showPanel(true)),'PanelRight','Selection properties and documentation')
  register('sequence','Sequence editor',inDesign(()=>{showPanel(true);$('#sequencePanel .seqItem')?.focus()}),'ListChecks','Participants, messages and notes')
  for(const [key,name,terms] of [
    ['refs','References','Linked files'],['rename','Rename diagram','File name'],
    ['upgradeLanguage','Preview language upgrade','AzWeave version'],
    ['portsBtn','Connection points','Ports and anchors'],['snapMode','Snapping','Grid and guides'],
    ['arrange','Arrange selection','Align and distribute'],['nodeActions','Selection actions','Copy, paste, duplicate and lock'],
    ['mapBtn','Toggle minimap','Canvas navigation'],['d2Layout','D2 layout','Compare layouts'],
    ['d2Routing','Connector routing','Clear lines'],['d2Insert','Insert D2 snippet','Source templates'],
    ['d2Format','Format D2 source','Code formatting']
  ])register(key,name,inDesign(()=>{
    const el=$('#'+key)
    if(el.closest('#designTools,#visualBar'))app.tools(true)
    if(el.closest('#d2Tools')){mode('split');$('#codeTab').click()}
    if(!el.getClientRects().length||el.disabled)return app.notify('This tool needs a compatible diagram or selection.')
    el.focus()
    if(el.tagName==='BUTTON')el.click()
  }),'ListChecks',terms)
  function available(key){
    const graph=app.graph()
    if(!current())return ['home','files','new','settings','assistant','shortcuts','theme','classic','more','directory'].includes(key)
    if(key==='outline')return !!graph?.nodes.size
    if(['arrange','nodeActions'].includes(key))return !$('#'+key).hidden
    if((graph?.sequence||/^# @flowchart /m.test(app.source()))&&(key==='insert'||key.startsWith('add-')||key==='explanations'))return false
    if(key==='sequence')return !!graph?.sequence
    if(key==='upgradeLanguage')return !$('#upgradeLanguage').hidden
    if(key.startsWith('d2'))return !!current()&&!isAzWeave(current())
    if(graph?.sequence&&(commands.get(key).kind||['explore','portsBtn','snapMode','arrange','nodeActions'].includes(key)))return false
    if(key.startsWith('view-')){
      const view=key.slice(5),minimum={journeys:'0.4',objectives:'0.5',intent:'0.7'}[view]
      if(minimum)return !!graph?.model?.version&&since(graph.model.version,minimum)
      if(['model','questions','decisions'].includes(view))return isAzWeave(current())
    }
    return true
  }
  register('files','Switch diagram',actions.switch,'FolderOpen')
  register('new','New diagram',click('#createDiagram'),'Plus')
  register('export','Export',click('#export'),'Download')
  register('workshop','Workshop',()=>{
    app.beforeWorkshop()
    if(doc.dataset.page!=='design')navigate('design')
    if(doc.dataset.page!=='design')return
    if(isD2Name(current()))return adoption.open()
    const start=$('#startWorkshop')
    if(start.disabled)return app.notify(start.title||'Choose a compatible AzWeave diagram.')
    start.click()
  },'ClipboardCheck','start workshop')
  register('play','Start presentation',actions.play,'Play')
  register('explanations','Explanatory links',inDesign(()=>contentTools.manage()),'Link','Block links')
  const newLabel='Try new Studio',classicLabel='Return to Classic Studio'
  register('classic',classicLabel,switchStudio,'ArrowLeft')
  register('theme','Toggle dark theme',()=>{
    doc.classList.toggle('evening')
    localStorage.setItem('preview.dark',String(doc.classList.contains('evening')))
  },'Settings')
  for(const [key,name,ic,kind] of [
    ['addNodeBtn','Shape','Box','Shapes'],['groupBtn','Group','Boxes','Structure'],
    ['addBoundary','Boundary','Box','Structure'],['tableDesigner','Database table','ListChecks','Structure'],
    ['classDesigner','UML class','FileCode','Structure'],['paletteBtn','Microsoft icons','Blocks','Services']
  ]){
    const entry=register(key,name,()=>{if(doc.dataset.page!=='design')navigate('design');if(doc.dataset.page!=='design')return
      if(doc.dataset.mode==='code')mode('split');click('#'+key)()},ic==='Boxes'?'Box':ic)
    entry.terms=({tableDesigner:'Database tables and SQL',classDesigner:'UML classes',paletteBtn:'Icon palette',addNodeBtn:'Add node',groupBtn:'Edit groups',addBoundary:'Add a boundary'})[key]
    entry.kind=kind
  }
  contentTools.setCommands([...commands.values()].filter(c=>c.kind))
  for(const item of contentTools.entries.filter(x=>x.kind==='Content'))
    register('add-'+item.name,'Insert '+item.name,inDesign(()=>item.drop()),item.ic)
  function menu(name,keys){
    const host=dialog(name)
    for(const key of keys){
      const item=commands.get(key)
      link(host,item.name,item.terms,exec(key),item.ic)
    }
  }
  register('deliver','Deliver',()=>navigate('handoff'),'PackageCheck','Handoff')
  register('more','Studio menu',()=>menu('Studio menu',['directory','home','files','new','requirements','explore','present','view-guidance','explanations','export','settings','shortcuts','theme','classic']),'Ellipsis')
  const brand=button(top,'AzWeave',exec('home'),null,'previewOnly previewBrand')
  brand.prepend($('.brand img').cloneNode());brand.title='My diagrams'
  top.prepend(brand)
  const nav=add(top,'nav','previewOnly previewNav')
  nav.setAttribute('aria-label','Studio activities')
  for(const key of ['design','review','deliver']){
    const {name,ic}=commands.get(key)
    const tab=button(nav,name,exec(key),ic)
    tab.id='go-'+key
    if(key==='review')add(tab,'b','reviewBadge')
  }
  const more=tool(top,'Studio menu',exec('more'),'Ellipsis')
  more.classList.add('previewOnly');more.id='previewMenu'
  $('#export').before(more)
  const meet=button(top,'Workshop',exec('workshop'),null,'primary previewOnly meet')
  meet.prepend(createElement(Users,{class:'lucide','aria-hidden':'true'}))
  meet.title='Start workshop';meet.setAttribute('aria-label','Workshop')
  const editStory=tool(top,'Edit story',exec('present'),'ChevronRight')
  editStory.classList.add('previewOnly','storyChoice');meet.before(editStory)
  const back=button(top,newLabel,switchStudio,'ArrowLeftRight','returnPreview')
  back.title=newLabel
  back.setAttribute('aria-label',newLabel)
  $('#quick').before(back)
  const returnHome=button(top,classicLabel,switchStudio,'ArrowLeft','previewOnly classicHome')
  returnHome.title=classicLabel
  returnHome.setAttribute('aria-label',classicLabel)
  more.before(returnHome)
  const front=add(bar,'div','previewOnly front')
  bar.prepend(front)
  const insert=button(front,'Insert',()=>contentTools.visible()?contentTools.hide():run('insert'),'Plus','primary')
  insert.id='insertObjects';insert.setAttribute('aria-expanded','false')
  const sequence=button(front,'Sequence',exec('sequence'),'ListChecks','primary')
  sequence.hidden=true
  sequence.setAttribute('aria-controls','sequencePanel')
  const views=button(front,'Views',exec('explore'),null,'outline')
  views.prepend(createElement(Layers,{class:'lucide','aria-hidden':'true'}))
  const viewHeader=$('#explorer .panelHead')
  const viewBar=document.createElement('div')
  viewBar.className='viewsToolbar'
  viewHeader.before(viewBar)
  button(viewBar,'Back to Design',()=>{
    run('design')
    if(doc.dataset.page==='design')views.focus({preventScroll:true})
  },'ArrowLeft','previewOnly outline viewsBack')
  viewBar.append(viewHeader)
  $('#explorer').addEventListener('close',()=>{if(enabled())viewHeader.scrollLeft=0})
  for(const [key,ic,tip] of [['add-Text',Type,'Text'],['add-Markdown',TextQuote,'Markdown'],['add-Sticky note',StickyNote,'Sticky note'],['addBoundary',SquareDashed,'Boundary']]){
    const b=button(floating,'',exec(key),null,'previewOnly')
    b.append(createElement(ic,{class:'lucide','aria-hidden':'true'}))
    b.title=tip;b.setAttribute('aria-label',tip)
    if(key==='addBoundary')b.id='previewBoundary'
  }
  const status=add($('main'),'div','previewOnly previewStatus')
  button(status,'New Studio',exec('more'),'PanelRight')
  const stats=add(status,'span','previewStats')
  const issues=button(status,'Open questions',exec('review'),'CircleHelp')
  const home=button(status,classicLabel,switchStudio,'ArrowLeft')
  home.title='Switch back without reloading'
  // Switching changes chrome only. CodeMirror, autosave, the current revision
  // and any outstanding conflict stay with the same editor in this tab.
  const preferenceKey='studio.experience'
  const override=['#studio','#preview','#classic'].includes(location.hash)
  function preference(){
    try{
      const value=localStorage.getItem(preferenceKey)
      return ['classic','new'].includes(value)?value:null
    }catch{return null}
  }
  function remember(checked){
    try{
      if(checked)localStorage.setItem(preferenceKey,enabled()?'new':'classic')
      else localStorage.removeItem(preferenceKey)
    }catch{app.notify('This browser could not save your Studio preference.')}
  }
  function settings(panel){
    const section=add(panel,'div','studioChoice')
    const label=enabled()?classicLabel:newLabel
    link(section,label,'Keep this diagram and undo history',()=>{
      popup.close()
      switchStudio()
    },'ArrowLeftRight')
    const row=add(section,'label','checkRow'),input=add(row,'input')
    input.id='rememberStudio'
    input.type='checkbox'
    row.append('Remember my preference')
    const help=add(section,'small')
    help.id='studioDefault'
    input.setAttribute('aria-describedby',help.id)
    function update(){
      const saved=preference()
      input.checked=!!saved
      const name=saved==='new'?'New Studio':'Classic Studio'
      help.textContent=name+' opens by default in this browser.'+(saved?' Switching updates your preference.':'')
    }
    input.onchange=()=>{remember(input.checked);update()}
    update()
  }
  const ideas=$('#ideas'),story=$('#story')
  // Inline Review and handoff forms can live outside a modal. A submitted
  // form is replaced by its controller, removing the marker with the field.
  ideas.addEventListener('input',e=>{
    if(e.target.matches('[data-studio-draft]')||e.target.closest('.reviewFilters'))return
    if(e.target.matches('textarea,input:not([type=search]),select'))
      e.target.dataset.pendingStudioEdit='true'
  })
  function switchStudio(){
    if($('dialog:modal')||visual.busy)return app.notify('Finish the current action before switching Studio.')
    if(story.open&&app.storySlides.dirty())return app.notify('Save your story before switching Studio.')
    if(ideas.open&&ideas.querySelector('[data-pending-studio-edit]'))
      return app.notify('Finish your changes and return to Design before switching Studio.')
    if($('#inspectorBody [data-pending-studio-edit]'))
      return app.notify('Apply the width or press Escape in the width field before switching Studio.')
    const review=ideas.open&&app.reviewSnapshot()
    const keepReview=review&&!(review.view==='baseline'&&isD2Name(current()))
    if((ideas.open&&!keepReview)||story.open)navigate('design')
    if(story.open||(!keepReview&&ideas.open))return
    const on=!enabled()
    showStudio(on)
    if(keepReview)openView(review.view,review.id)
    if(preference())remember(true)
    if(override)history.replaceState(history.state,'',location.pathname+location.search)
    const target=on?(home.getClientRects().length?home:more):back
    target.focus({preventScroll:true})
  }
  function showStudio(on){
    contentTools.hide()
    doc.classList.toggle('v2',on)
    if(!on)$('#startWorkshop').hidden=false
    $('#exploreTitle').textContent=on?'Views':'Explore'
    doc.classList.toggle('evening',on&&localStorage.getItem('preview.dark')==='true')
    if(on){
      $('#fileSwitch').after($('#createDiagram'),nav)
      status.append($('#status'))
    }else{
      $('#presentNow').after($('#createDiagram'))
      $('#fileSwitch').after($('#status'))
    }
    app.refreshInspector()
    showPanel((!on||!!app.graph()?.sequence)&&innerWidth>800)
    app.editor.requestMeasure()
    refresh()
  }
  function refresh(){
    if(!enabled())return
    const page=doc.dataset.page
    for(const b of nav.children){
      const k=({requirements:'review',handoff:'deliver'})[page]||page
      if(b.id==='go-'+k)b.setAttribute('aria-current','page')
      else b.removeAttribute('aria-current')
    }
    const graph=app.graph(),count=graph?.model?.questions?.filter(q=>q.status==='open').length||0
    const n=graph?.content?.blocks?.length||0
    const explanations=graph?.content?.explanations||[]
    const problem=graph?.content?.notice||explanations.some(e=>e.broken)
    const quantity=(value,noun)=>value+' '+noun+(value===1?'':'s')
    stats.textContent=!graph?'':graph.sequence?$('.legend').textContent:[
      quantity([...graph.nodes.values()].filter(s=>!s.group).length-n,'component'),quantity(graph.edges.length,'connection'),
      n?quantity(n,'block'):'',explanations.length?quantity(explanations.length,'explanation'):''
    ].filter(Boolean).join('   ·   ')
    issues.querySelector('span').textContent=problem?'Review explanation links':!isAzWeave(current())?'Review findings':quantity(count,'open question')
    issues.onclick=problem?()=>contentTools.manage():exec('review')
    issues.hidden=!current()
    $('.reviewBadge').textContent=count||''
    $('#previewBoundary').hidden=$('#addBoundary').hidden
    const d2=isD2Name(current()),label=d2?'Enable Workshop':'Workshop'
    commands.get('workshop').name=label
    if(meet.querySelector('span').textContent!==label)meet.querySelector('span').textContent=label
    meet.setAttribute('aria-label',label)
    meet.disabled=d2?!graph:$('#startWorkshop').disabled
    meet.title=d2?'Create a separate AzWeave copy for Workshop':$('#startWorkshop').title||'Start workshop'
    $('#startWorkshop').hidden=d2
    sequence.hidden=!graph?.sequence
    insert.hidden=views.hidden=!!graph?.sequence
    insert.disabled=!!graph?.sequence||/^# @flowchart /m.test(app.source())
    if(!graph||page!=='design')contentTools.hide()
    if(doc.dataset.page==='home')return
    for(const btn of document.querySelectorAll('#floatBar .previewOnly:not(#previewBoundary)'))btn.hidden=insert.disabled
  }
  document.addEventListener('keydown',e=>{
    if(!enabled()||e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||e.target.closest('input,textarea,select,[contenteditable=true]')||$('dialog[open]'))return
    if(e.key==='Escape')contentTools.hide()
    if(doc.dataset.page!=='design'||localStorage.getItem('studio.shortcuts')==='off')return
    const key={a:'insert',t:'add-Text',m:'add-Markdown'}[e.key.toLowerCase()]
    if(key){e.preventDefault();run(key)}
  })
  $('#drawing').addEventListener('dblclick',e=>{
    if(!enabled())return
    const id=e.target.closest('g.node')?.dataset.id
    if(id&&contentTools.block(id)){
      visual.select(id);showPanel(true)
      $('#inspectorBody [aria-label="Edit label"]')?.click()
    }
  })
  if(override?location.hash!=='#classic':preference()==='new')showStudio(true)
  return {refresh,enabled,run,commands,available,settings,workshopReady:adoption.ready}
}
