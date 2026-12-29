import {hosted} from './transport.js'
import {$,add,button,link,tool} from './studio-controls.js'
import {since} from '../core/azweave.mjs'
import {workshopAdoption} from './enable-workshop.js'
import {isD2Name} from '../core/d2-source.mjs'
import {isAzWeave} from '../core/formats.mjs'
import {sha256} from '../core/digest.mjs'
import {returnRequest} from '../core/studio-origin.mjs'
import {createElement,StickyNote,Type,Users,SquareDashed,Layers,TextQuote} from 'lucide'

const doc=document.body
export function setupStudioShell(app){
  const {navigate,dialog,actions,mode,current,openView,contentTools,showPanel,visual}=app
  const top=$('#studioTop'),bar=$('#modebar'),floating=$('#floatBar'),popup=$('#studioDialog')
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
  for(const [key,name] of Object.entries({catalog:'Service catalog',guidance:'Guidance',suggest:'Suggestions',questions:'Questions',decisions:'Decisions',journeys:'Journeys',objectives:'Objectives',intent:'Intent',changes:'Changes',compare:'Compare designs',model:'Model'}))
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
  if(!hosted)register('assistant','Connect assistant',()=>app.connectAssistant(),'Plug','MCP and plugin setup')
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
    if(!current())return ['home','files','new','settings','assistant','shortcuts','theme','more','directory'].includes(key)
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
  register('more','Studio menu',()=>menu('Studio menu',['directory','home','files','new','requirements','explore','present','view-guidance','explanations','export','settings','shortcuts','theme']),'Ellipsis')
  const brand=button(top,'AzWeave',exec('home'),null,'studioControl previewBrand')
  const logo=document.createElement('img')
  logo.src='logo.svg';logo.alt='';logo.width=40;logo.height=18
  brand.prepend(logo);brand.title='My diagrams'
  top.prepend(brand)
  const nav=add(top,'nav','studioControl previewNav')
  nav.setAttribute('aria-label','Studio activities')
  for(const key of ['design','review','deliver']){
    const {name,ic}=commands.get(key)
    const tab=button(nav,name,exec(key),ic)
    tab.id='go-'+key
    if(key==='review')add(tab,'b','reviewBadge').id='questionCount'
  }
  const more=tool(top,'Studio menu',exec('more'),'Ellipsis')
  more.classList.add('studioControl');more.id='previewMenu'
  $('#export').before(more)
  const meet=button(top,'Workshop',exec('workshop'),null,'primary studioControl meet')
  meet.prepend(createElement(Users,{class:'lucide','aria-hidden':'true'}))
  meet.title='Start workshop';meet.setAttribute('aria-label','Workshop')
  const editStory=tool(top,'Edit story',exec('present'),'ChevronRight')
  editStory.classList.add('studioControl','storyChoice');meet.before(editStory)
  const front=add(bar,'div','studioControl front')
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
  },'ArrowLeft','studioControl outline viewsBack')
  viewBar.append(viewHeader)
  $('#explorer').addEventListener('close',()=>{viewHeader.scrollLeft=0})
  for(const [key,ic,tip] of [['add-Text',Type,'Text'],['add-Markdown',TextQuote,'Markdown'],['add-Sticky note',StickyNote,'Sticky note'],['addBoundary',SquareDashed,'Boundary']]){
    const b=button(floating,'',exec(key),null,'studioControl')
    b.append(createElement(ic,{class:'lucide','aria-hidden':'true'}))
    b.title=tip;b.setAttribute('aria-label',tip)
    if(key==='addBoundary')b.id='previewBoundary'
  }
  const status=add($('main'),'div','studioControl previewStatus')
  button(status,'AzWeave Studio',exec('more'),'PanelRight')
  const stats=add(status,'span','previewStats')
  const issues=button(status,'Open questions',exec('review'),'CircleHelp')
  // A design opened from a link is a copy. Say so, say whether its edits have
  // left this browser, and give them back in one step.
  let origin,opened,label
  const returned=()=>{try{return JSON.parse(localStorage.getItem('studio.returned'))||{}}catch{return {}}}
  const copyStates={same:['No edits yet','You have not changed this copy.'],
    edited:['Edits not returned','Your latest edits are only in this browser.'],
    returned:['Edits exported','You copied or downloaded your latest edits. Studio cannot see whether your assistant saved them.']}
  function copyState(){
    const text=app.source(),revision=sha256(text)
    return text===opened||revision===origin.revision?'same':returned()[current()]===revision?'returned':'edited'
  }
  function showCopy(){
    if(!origin||copied.hidden)return
    const state=copyState()
    copied.dataset.state=state
    copied.querySelector('span').textContent=label+' · '+copyStates[state][0]
  }
  function handedOver(text=app.source()){
    if(!origin)return
    localStorage.setItem('studio.returned',JSON.stringify({...returned(),[current()]:sha256(text)}))
    showCopy()
  }
  const copied=button(status,'Copy',()=>{
    const panel=dialog('Return your edits'),state=copyState()
    add(panel,'p','',copyStates[state][1]+' “'+origin.name+'”, the original, does not change until your assistant saves your edits.')
    add(panel,'p','','Copy your edits and paste them into the chat with that assistant. The request is included: it asks the assistant to show you the changes before it saves.')
    add(panel,'p','','Your assistant’s provider can read the whole design, including decisions and speaker notes. Attached documentation is not included.')
    const message=add(panel,'p','copyMessage')
    message.setAttribute('role','status')
    button(panel,'Copy edits for assistant',async()=>{
      const text=app.source()
      try{await navigator.clipboard.writeText(returnRequest(text,origin))}
      catch{message.textContent='The browser did not allow copying. Download the file instead.';return}
      handedOver(text)
      message.textContent='Copied. Paste it into the chat with your assistant.'
    },'FileText','primary')
    button(panel,'Download file',()=>{popup.close();app.exportDiagram(isD2Name(current())?'d2':'azweave')},'Download','outline')
  },'FileText','copyState')
  copied.hidden=true
  function copyOf(from,text){
    origin=from
    copied.hidden=!from
    if(!from)return
    label='Copy of '+from.name.replace(/\.(?:d2|azweave)$/,'')
    // The editor normalizes line breaks, so compare with the text it holds.
    opened=sha256(text)===from.revision?app.source():null
    showCopy()
  }
  $('#exploreTitle').textContent='Views'
  doc.classList.toggle('evening',localStorage.getItem('preview.dark')==='true')
  $('#fileSwitch').after($('#createDiagram'),nav)
  status.append($('#status'))
  let counted={}
  function refresh(){
    showCopy()
    const page=doc.dataset.page
    for(const b of nav.children){
      const k=({requirements:'review',handoff:'deliver'})[page]||page
      if(b.id==='go-'+k)b.setAttribute('aria-current','page')
      else b.removeAttribute('aria-current')
    }
    const graph=app.graph()
    // Without a valid preview the number is unknown, not zero. Keep the last one.
    if(graph||!app.source().trim())counted={file:current(),count:graph?.model?.questions?.filter(q=>q.status==='open').length||0}
    const broken=!graph&&!$('#syntaxError').hidden,known=counted.file===current(),count=known?counted.count:0
    const n=graph?.content?.blocks?.length||0
    const explanations=graph?.content?.explanations||[]
    const problem=graph?.content?.notice||explanations.some(e=>e.broken)
    const quantity=(value,noun)=>value+' '+noun+(value===1?'':'s')
    stats.textContent=!graph?'':graph.sequence?$('.legend').textContent:[
      quantity([...graph.nodes.values()].filter(s=>!s.group).length-n,'component'),quantity(graph.edges.length,'connection'),
      n?quantity(n,'block'):'',explanations.length?quantity(explanations.length,'explanation'):''
    ].filter(Boolean).join('   ·   ')
    issues.querySelector('span').textContent=problem?'Review explanation links':!isAzWeave(current())?'Review findings':broken?'Fix the code to update questions':known?quantity(count,'open question'):'Counting questions…'
    issues.onclick=problem?()=>contentTools.manage():exec('review')
    issues.hidden=!current()
    $('#questionCount').hidden=!count
    $('#questionCount').textContent=count||''
    $('#go-review').setAttribute('aria-label',count?'Review '+quantity(count,'open question'):'Review')
    $('#previewBoundary').hidden=$('#addBoundary').hidden
    const d2=isD2Name(current()),label=d2?'Enable Workshop':'Workshop'
    commands.get('workshop').name=label
    if(meet.querySelector('span').textContent!==label)meet.querySelector('span').textContent=label
    meet.setAttribute('aria-label',label)
    meet.disabled=d2?!graph:$('#startWorkshop').disabled
    meet.title=d2?'Create a separate AzWeave copy for Workshop':$('#startWorkshop').title||'Start workshop'
    $('#startWorkshop').hidden=d2
    sequence.hidden=!graph?.sequence
    insert.hidden=!!graph?.sequence
    views.hidden=!!graph?.sequence&&!graph.boards.size
    insert.disabled=!!graph?.sequence||/^# @flowchart /m.test(app.source())
    if(!graph||page!=='design')contentTools.hide()
    if(doc.dataset.page==='home')return
    for(const btn of document.querySelectorAll('#floatBar .studioControl:not(#previewBoundary)'))btn.hidden=insert.disabled
  }
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||e.target.closest('input,textarea,select,[contenteditable=true]')||$('dialog[open]'))return
    if(e.key==='Escape')contentTools.hide()
    if(doc.dataset.page!=='design'||localStorage.getItem('studio.shortcuts')==='off')return
    const key={a:'insert',t:'add-Text',m:'add-Markdown'}[e.key.toLowerCase()]
    if(key){e.preventDefault();run(key)}
  })
  $('#drawing').addEventListener('dblclick',e=>{
    const id=e.target.closest('g.node')?.dataset.id
    if(id&&contentTools.block(id)){
      visual.select(id);showPanel(true)
      $('#inspectorBody [aria-label="Edit label"]')?.click()
    }
  })
  refresh()
  return {refresh,copyOf,handedOver,run,commands,available,workshopReady:adoption.ready}
}
