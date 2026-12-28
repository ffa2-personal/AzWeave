import {sourceFormat} from '../core/formats.mjs'
import {editLabel} from './node-label.js'
import {d2Positions} from './d2-view.js'
import {pin} from '../core/d2-source.mjs'
import {journeysForOperation} from './studio-journeys.js'
import {isolateHistory} from '@codemirror/commands'
import {setField} from '../core/azweave-edit.mjs'
import {fieldsFor,interactionValues,deliveryValues,since,intentFields} from '../core/azweave.mjs'
import {sizeSet,largestSize} from '../core/sizing.mjs'
import {fitTitle} from '../core/title-fit.mjs'
import {endpoints} from '../core/traceability.mjs'
import {edgeSelection} from '../core/workshop.mjs'
import {joins} from '../core/records.mjs'
import {d2Icon} from '../core/azure.js'
import {pageTitle} from './explorer.js'
import {catalogEntry} from '../intelligence/services.mjs'
import {$,add,icon,button,link,tool,section,input,nodeNames,connectionLabel,statusIcon} from './studio-controls.js'

export const titles={environment:'Environment',region:'Region',identity:'Identity',owner:'Owner',sku:'SKU',tier:'Tier',
  redundancy:'Redundancy',boundary:'Boundary','address-space':'Address space',protocol:'Protocol',connectivity:'Network',
  authentication:'Auth',data:'Data',encryption:'Encryption',operation:'Operation ID',service:'Service',availability:'Availability',
  'recovery-time':'Recovery time','recovery-point':'Recovery point','data-residency':'Data residency',
  latency:'Latency',throughput:'Throughput',interaction:'Interaction',delivery:'Delivery'}
const closedChoices={interaction:interactionValues,delivery:deliveryValues}
const choices={
  environment:{prod:'Production',staging:'Staging',test:'Test',dev:'Development'},
  region:{westeurope:'West Europe',northeurope:'North Europe',eastus:'East US',eastus2:'East US 2',centralus:'Central US',uksouth:'UK South',global:'Global'},
  identity:{'system-assigned':'System-assigned','user-assigned':'User-assigned',none:'None'},
  connectivity:{'private-endpoint':'Private endpoint',public:'Public',private:'Private'},
  authentication:{'managed-identity':'Managed identity','openid-connect':'OpenID Connect',anonymous:'Anonymous'}
}
const services={'azure.app-service':'App Service','azure.application-gateway':'Application Gateway',
  'azure.sql-database':'SQL Database','azure.key-vault':'Key Vault','azure.monitor':'Azure Monitor'}
function serviceName(service){
  return services[service?.catalogId]||catalogEntry(service?.catalogId)?.title||service?.service
}

// Restyle only the standard rectangular icon cards and the people beside them.
// Preserve authored colors, geometry, links, other shapes, multi-line labels
// and routing.
export function styleCards(svg){
  const {model,nodes}=svg.d2
  if(!model||svg.d2.sequence)return
  const declared=new Map(model.services.map(s=>[s.id,s]))
  for(const g of svg.querySelectorAll('g.node')){
    const n=nodes.get(g.dataset.id),rect=g.querySelector(':scope > .shape > rect:is(.fill-B5,.fill-B6).stroke-B1')
    const image=g.querySelector(':scope > image'),text=g.querySelector(':scope > text')
    if(!rect||!image||!text||text.children.length||!text.matches('.text-bold.fill-N1')||
      rect.style.strokeDasharray||rect.style.strokeWidth!=='1.5'||rect.getAttribute('rx')!=='6'||
      text.style.fontSize!=='16px'||text.style.textAnchor!=='middle'||n.height<48)continue
    // Explicit label.near and icon.near placements must survive export. Names
    // that a layout engine moved outside the box return to the card.
    const {x,y}=n.pos,mid=x+n.width/2,cy=y+n.height/2
    if(svg.d2.placedLabels?.has(n.id)&&(Math.abs(Number(text.getAttribute('x'))-mid)>1||Math.abs(Number(text.getAttribute('y'))-y-21)>1||
      Math.abs(Number(image.getAttribute('x'))+Number(image.getAttribute('width'))/2-mid)>1||
      Math.abs(Number(image.getAttribute('y'))+Number(image.getAttribute('height'))/2-cy)>1))continue
    let type=serviceName(declared.get(n.id))
    const compact=n.height<95
    const title=fitTitle(n.label,n.width-(compact?50:12),compact?Math.min(3,Math.floor((n.height-12)/16)):2)
    if(!title)continue
    const count=title.lines.length,wrapped=count>1
    // A wrapped title already naming the service needs no repeated subtitle.
    if(wrapped&&type===n.label)type=null
    const room=Math.floor((n.width-10)/6.5)
    if(type?.length>room)type=type.slice(0,room-1).trimEnd()+'…'
    const size=compact?24:wrapped?28:36
    rect.style.cssText='fill:white;stroke:#c8d6e7;stroke-width:1.2'
    rect.setAttribute('rx',compact?String(n.height/2):'11')
    image.setAttribute('x',compact?x+14:mid-size/2)
    image.setAttribute('y',compact?cy-12:cy-(wrapped?type?46:38:type?39:31))
    image.setAttribute('width',size)
    image.setAttribute('height',size)
    text.setAttribute('x',compact?mid+13:mid)
    const baseline=cy+(compact?5-(count-1)*8:wrapped?type?1:9:type?20:27)
    text.setAttribute('y',baseline)
    if(wrapped)text.replaceChildren(...title.lines.map((line,i)=>{
      const span=text.ownerDocument.createElementNS(text.namespaceURI,'tspan')
      span.setAttribute('x',text.getAttribute('x'))
      span.setAttribute('y',baseline+i*(compact?16:18))
      // Keep the words separate in copied text and accessible names.
      span.textContent=line+(i<count-1?' ':'')
      return span
    }))
    text.style.cssText=`fill:#1a2c45;text-anchor:middle;font:635 ${+((compact?14:15.6)*title.size).toFixed(2)}px Inter,Arial,sans-serif;letter-spacing:-.32px`
    if(type&&!compact){
      const subtitle=text.cloneNode(false)
      subtitle.style.cssText='fill:#5b6e86;text-anchor:middle;font:12.35px Inter,Arial,sans-serif'
      subtitle.setAttribute('y',cy+39)
      subtitle.textContent=type
      g.append(subtitle)
    }
    g.classList.add('serviceCard')
  }
  if(!svg.querySelector('.serviceCard'))return
  for(const g of svg.querySelectorAll('g.node')){
    if(nodes.get(g.dataset.id)?.type!=='person')continue
    const figure=g.querySelector(':scope > .shape > path.fill-B3.stroke-B1'),text=g.querySelector(':scope > text')
    if(figure&&!figure.style.strokeDasharray&&figure.style.strokeWidth==='1.5'){
      figure.style.cssText='fill:#dfeafb;stroke:#6f93c8;stroke-width:1.5;stroke-linejoin:round'
      g.classList.add('personFigure')
    }
    if(text?.matches('.text-bold.fill-N1')&&!text.children.length&&text.style.fontSize==='16px'&&text.style.textAnchor==='middle')
      text.style.cssText='fill:#1a2c45;text-anchor:middle;font:635 14px Inter,Arial,sans-serif;letter-spacing:-.32px'
  }
  for(const line of svg.querySelectorAll('path.connection.stroke-B1'))line.style.stroke='#758ba8'
  for(const arrow of svg.querySelectorAll('marker polygon.connection.fill-B1'))arrow.style.fill='#758ba8'
  for(const caption of svg.querySelectorAll('.edge-label-wash+text.fill-N2')){
    caption.style.fontFamily='Inter,Arial,sans-serif'
    caption.style.fill='#536984'
    caption.style.fontWeight='510'
  }
}

export function setupInspector({source,api,current,editor,visual,openView,openBoard,ask,dialog,showPanel,mode,locate,documentation,contentTools,reviewContext}){
  const body=$('#inspectorBody')
  let svg,code,selected,pendingFocus,tab='properties',declared,name
  function commit(next){
    if(!svg||source()!==code)throw Error('Wait for the latest preview before editing.')
    if(next===code)return
    editor.dispatch({changes:{from:0,to:code.length,insert:next},annotations:isolateHistory.of('full')})
  }
  // A new label keeps every shape where it is on screen, as an edit on the
  // canvas does, so the arrangement is kept. Reapply layout arranges again.
  const relabel=next=>commit(svg?.d2&&!svg.d2.sequence&&!svg.querySelector('[data-lane]')?pin(next,d2Positions(svg)):next)
  function editConnection(edge=selected){
    if(!edge?.src||!svg||svg.d2.sequence||!svg.d2.edges.includes(edge))return
    const file=current(),original=code
    const popup=$('#studioDialog'),panel=dialog('Edit connection label')
    const form=add(panel,'div','labelEditor connectionEditor')
    add(form,'strong','',connectionLabel(edge,name))
    const label=input(form,'Connection label',edge.label||'','textarea')
    label.maxLength=32768
    label.rows=2
    add(form,'small','','Only the displayed text changes. Protocol, direction and other properties stay the same.')
    const issue=add(form,'div','error')
    const actions=add(form,'div','labelActions')
    const clear=button(actions,'Clear label',()=>{label.value='';label.focus()},'Trash2','textButton')
    button(actions,'Cancel',()=>popup.close(),null,'outline')
    const save=button(actions,'Save label',apply,null,'primary')
    async function apply(){
      if(save.disabled)return
      if(label.value===(edge.label||''))return popup.close()
      save.disabled=label.disabled=clear.disabled=true
      issue.textContent=''
      try{
        const edit={kind:'connectionLabel',id:edge.id,label:label.value}
        const draft=await api('studioPreview',{text:original,format:sourceFormat(file),edit})
        if(!form.isConnected||!popup.open)return
        if(file!==current()||source()!==original||!draft.edgeIds?.includes(edge.id))
          throw Error('The diagram changed. Select the connection again.')
        commit(draft.text)
        popup.close()
      }catch(error){issue.textContent=error.message}
      finally{save.disabled=label.disabled=clear.disabled=false}
    }
    label.onkeydown=e=>{
      if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();apply()}
    }
    label.focus()
    label.select()
  }
  function field(parent,key,data,target){
    const value=data[key]??'',options=choices[key],allowed=closedChoices[key]
    const el=input(parent,titles[key],value,options||allowed?'select':'input')
    el.dataset.field=key
    if(allowed){
      const locked=key==='interaction'&&!!data.delivery
      for(const id of ['',...allowed]){
        const label=id?id[0].toUpperCase()+id.slice(1).replaceAll('-',' '):'Unknown'
        const option=new Option(label,id)
        option.disabled=locked&&(!id||id==='request')
        el.add(option)
      }
      el.value=value
      if(key==='delivery'){
        el.disabled=!['event','batch'].includes(data.interaction)
        const hint=add(parent,'p','fine',el.disabled?'Choose Event or Batch to set delivery.':
          data.delivery?'Clear delivery to Unknown before switching to Request or clearing interaction.':
          'Leave delivery unknown unless the design specifies it.')
        hint.id='deliveryHint'
        el.setAttribute('aria-describedby',hint.id)
        parent.querySelector('[data-field=interaction]')?.setAttribute('aria-describedby',hint.id)
      }
    }else if(options){
      el.add(new Option('Not set',''))
      for(const [id,title] of Object.entries(options))el.add(new Option(title,id))
      if(value&&!Object.hasOwn(options,value))el.add(new Option(value,value))
      el.add(new Option('Other…','@custom'))
      el.value=value
    }else{
      el.placeholder=key==='operation'?'e.g. write-order':'Not set'
      el.onkeydown=e=>{
        if(e.key==='Escape')el.value=value
        if(e.key==='Enter'||e.key==='Escape')el.blur()
      }
    }
    const hint=el.getAttribute('aria-describedby')
    let errorText
    el.onchange=()=>{
      if(errorText){
        errorText.remove()
        if(hint)el.setAttribute('aria-describedby',hint)
        else el.removeAttribute('aria-describedby')
      }
      let next=el.value.trim()
      if(next==='@custom'){
        el.value=value
        next=prompt(titles[key],value)?.trim()
        if(!next)return
      }
      try{commit(setField(code,{...target,field:key,value:next||null},svg.d2).text)}
      catch(error){
        el.value=value
        errorText=add(parent,'p','error',error.message)
        errorText.id='fieldError-'+key
        el.parentElement.after(errorText)
        el.setAttribute('aria-describedby',[hint,errorText.id].filter(Boolean).join(' '))
      }
    }
  }
  function choose(entity,reveal=true){
    if(!entity)return
    if(entity.src||entity.group===true){
      visual.select(null)
      select(entity)
    }else if(visual.active)visual.select(entity.id)
    else select(entity)
    if(reveal)showPanel(true)
  }
  function select(entity){
    if(!svg)return
    if(selected!==entity)tab='properties'
    selected=entity
    svg.querySelector('.located')?.classList.remove('located')
    svg.querySelector('.inspected')?.classList.remove('inspected')
    if(entity?.src)entity.group?.classList.add('inspected')
    else if(entity?.group)[...svg.querySelectorAll('.cluster')].find(g=>g.dataset.id===entity.id)?.classList.add('inspected')
    handles()
    draw()
  }
  function handles(){
    if(!svg)return
    visual.resize.show(visual.active&&visual.single?selected:null)
  }
  function sizeFields(n){
    if(!visual.resize.allowed(n))return
    const piece=section(body,'Size'),locked=visual.resize.locked(n.id)
    const row=add(piece,'div','sizeFields'),initial=[Math.round(n.width),Math.round(n.height)]
    const fields=['Width','Height'].map((title,i)=>{
      const el=input(row,title,initial[i])
      Object.assign(el,{type:'number',min:1,max:largestSize,step:1,required:true,disabled:locked})
      el.dataset.size=title.toLowerCase()
      el.onkeydown=e=>{
        if(e.key==='Enter'){e.preventDefault();save()}
        if(e.key==='Escape'){el.value=initial[i];error.textContent=''}
      }
      return el
    })
    const error=add(piece,'small','error')
    error.setAttribute('role','alert')
    let busy=false
    async function run(action){
      if(busy)return
      busy=true
      error.textContent=''
      try{await visual.resize.apply(n.id,action)}
      catch(e){if(piece.isConnected)error.textContent=e.message}
      finally{busy=false}
    }
    function save(){
      if(fields.some(el=>!el.validity.valid))return void(error.textContent=`Enter whole numbers from 1 to ${largestSize}.`)
      const [width,height]=fields.map(el=>el.valueAsNumber)
      if(width===initial[0]&&height===initial[1])return
      run({op:'set',...(width!==initial[0]&&{width}),...(height!==initial[1]&&{height})})
    }
    let set=false
    try{set=sizeSet(code,n)}catch{/* The compiler accepted it. Leave Reset off. */}
    const actions=add(piece,'div','sizeActions')
    const change=button(actions,'Apply size',save,null,'outline')
    const reset=button(actions,'Reset size',()=>run({op:'reset'}),'Undo2','textButton')
    change.dataset.size='apply'
    reset.dataset.size='reset'
    change.disabled=locked
    reset.disabled=locked||!set
    add(piece,'p','',locked?'Unlock the position in Actions to resize it.':
      n.group?'The group always has room for its members.':'Drag a corner on the canvas, or enter a size here.')
  }
  function draw(){
    body.replaceChildren()
    if(!svg)return
    body.scrollTop=0
    const {model,nodes,edges}=svg.d2,n=selected
    if(!n){
      const piece=section(body,'Diagram')
      add(piece,'p','',`${[...nodes.values()].filter(n=>!n.group).length} nodes · ${edges.length} connections`)
      add(piece,'p','','Select a service or connection to inspect it.')
      if(model)link(piece,'Architecture model','Declared fields',()=>openView('model'),'Box')
      link(piece,'Service catalog','Add a service',()=>openView('catalog'),'Plus')
      link(piece,'References','Manage links',()=>$('#refs').click(),'Link')
      documentation.indicator(piece)
      return
    }
    const edge=!!n.src,related=edge?endpoints(n).map(id=>nodes.get(id)).filter(Boolean):edges.filter(e=>e.src===n.id||e.dst===n.id)
    const service=declared.get(n.id),profile=catalogEntry(service?.catalogId)
    const block=contentTools?.block(n.id)
    const title=block?n.id:edge?n.label||connectionLabel(n,name):name(n.id)
    const entity=add(body,'div','entity')
    const tile=add(entity,'div','tile'),image=n.icon&&d2Icon(n.icon)
    if(image){const img=add(tile,'img');img.alt='';img.src=image.src}
    else icon(tile,block?'FileText':edge?'MoveRight':'Box')
    const caption=add(entity,'div','stretch')
    add(caption,'h2','',title)
    add(caption,'small','',block?contentTools.title(block):edge?'Connection':serviceName(service)||image?.title||(n.group?'Boundary':'Node'))
    if(!edge&&!n.group&&!svg.d2.sequence&&!['sql_table','sql-table','class'].includes(n.type))
      tool(entity,'Edit label',()=>editLabel(n,{dialog,api,source,current,commit:relabel}),'Pencil')
    const tabs=add(body,'div','inspectorTabs')
    for(const [key,label] of [['properties','Properties'],['connections',edge?'Endpoints':'Connections']]){
      const btn=button(tabs,label,()=>{
        tab=key
        draw()
        body.querySelector('.inspectorTabs [aria-pressed=true]')?.focus()
      })
      btn.setAttribute('aria-pressed',String(tab===key))
      if(key==='connections')add(btn,'b','counter',related.length)
    }
    if(tab==='connections'){
      const sectionEl=section(body,edge?'Connected services':'Connections')
      if(!related.length)add(sectionEl,'p','','No connections yet.')
      for(const [index,e] of related.entries()){
        if(edge){
          const role=(n.srcArrow==='none')===(n.dstArrow==='none')?'Endpoint':index?'Destination':'Source'
          link(sectionEl,name(e.id),role,()=>choose(e),'Box')
        }else{
          const [from,to]=endpoints(e)
          const left=e.srcArrow!=='none',right=e.dstArrow!=='none'
          const arrow=left&&right?'ArrowLeftRight':!left&&!right?'Minus':from===n.id?'ArrowRight':'ArrowLeft'
          link(sectionEl,name(from===n.id?to:from),[e.label||e.id,e.operation].filter(Boolean).join(' · '),()=>choose(e),arrow)
        }
      }
      return
    }
    if(edge&&n.operation)journeysForOperation(body,model,n.operation,locate)
    const piece=section(body,block?'Content':edge?'Connection':'Configuration')
    documentation.indicator(piece,n)
    const board=svg.d2.boardLinks.get(n.id)
    if(board)link(piece,'Open board',pageTitle(svg.d2,board),()=>openBoard(board),'ArrowRight')
    if(block){
      contentTools.controls(piece,n,block,()=>editLabel(n,{dialog,api,source,current,commit:relabel}))
    }else if(edge){
      add(piece,'p','pathLabel',connectionLabel(n,name))
      if(!svg.d2.sequence)link(piece,'Edit connection label',n.label||'Add a label',()=>editConnection(n),'Pencil')
      const selected=model&&edgeSelection(svg.d2,n)
      if(selected){
        for(const key of fieldsFor(model.version).edgeFields){
          if(intentFields.includes(key))continue
          if((key==='operation'||closedChoices[key])&&!['->','<-'].includes(selected.fields.arrow))continue
          field(piece,key,selected.fields,selected.target)
        }
        if(n.operation&&since(model.version,'0.7'))
          link(piece,'Data and permissions',n.operation,()=>openView('intent',{kind:'operation',id:n.operation}),'ListChecks')
      }else if(model)add(piece,'p','','Edit this connection in Code. Its source declaration is ambiguous.')
      if(visual.active)button(piece,'Connection points',()=>visual.editPorts(n.id),'MoveRight','textButton')
    }else{
      const id=add(piece,'div','studioField')
      add(id,'span','','Node ID')
      const full=add(id,'code','',n.id)
      full.title=n.id
      if(service){
        const fields=fieldsFor(model.version)
        const allowed=service.boundary?fields.boundaryFields:fields.serviceFields
        const primary=['environment','region','sku','identity','owner','address-space'].filter(k=>allowed.includes(k))
        for(const k of primary)field(piece,k,service,{node:n.id})
        const details=add(piece,'details')
        add(details,'summary','','More properties')
        for(const k of allowed.filter(k=>!primary.includes(k)))field(details,k,service,{node:n.id})
      }else{
        if(!n.group&&visual.active&&visual.selected===n.id&&!$('#nodeIconBtn').disabled)
          button(piece,'Change icon',()=>$('#nodeIconBtn').click(),'Blocks','textButton')
        if(model&&!n.group&&/^[\w.-]+$/.test(n.id))field(piece,'service',{}, {node:n.id})
        if(!model)add(piece,'p','','Visual edits are saved as D2. Service properties and review records use the .azweave format.')
      }
    }
    if(!edge)contentTools?.incoming(piece,n.id,choose)
    if(!edge)sizeFields(n)
    const work=section(body,'Related work')
    if(model){
      const relevant=({on})=>{
        if(!on)return false
        const matches=e=>on.operation?e.operation===on.operation:joins(e,on.src,on.dst)
        return edge?matches(n):on.node===n.id||related.some(matches)
      }
      const questions=(model.questions||[]).filter(relevant),decisions=(model.decisions||[]).filter(relevant)
      add(work.firstChild,'b','counter',questions.length+decisions.length)
      for(const q of questions)link(work,q.text,q.status==='open'?'Open question':q.status,()=>openView('questions',q.id),statusIcon(q.status))
      for(const r of decisions)link(work,r.title,`${r.status||'Recorded'} decision`,()=>openView('decisions',r.id),statusIcon(r.status))
      button(work,'Add question',()=>ask(n),'Plus','textButton')
    }else link(work,'Review findings','Check this diagram',()=>openView('review'),'ClipboardCheck')
    reviewContext(work,n)
    if(profile){
      const guidance=section(body,'Service guidance')
      add(guidance,'p','',profile.description)
      const a=add(guidance,'a','textButton','Microsoft Learn')
      a.href=profile.learn;a.target='_blank';a.rel='noopener noreferrer'
      icon(a,'ArrowUpRight')
    }
    const actions=section(body,'Tools')
    button(actions,'References',()=>$('#refs').click(),'Link','textButton')
    button(actions,'Show code',()=>mode('split'),'FileCode','textButton')
  }
  return {
    // A canvas pointerdown can remove a focused text field before the browser
    // delivers its change event. Commit first and carry the target by ID into
    // the next render. Never start a drag against the outgoing drawing.
    finishInput(target){
      const field=body.querySelector('input:focus')
      if(!field||!svg)return false
      const item=target.closest('g.node,g.cluster')?.d2Shape||svg.d2.edges.find(e=>e.group?.contains(target))
      field.blur()
      if(svg)return false
      if(item){
        visual.select(null)
        selected=item
        tab='properties'
      }
      return true
    },
    reset(clear){
      // An updated preview replaces the entire inspector, including the focused select.
      const field=body.querySelector('select[data-field]:focus,[data-size]:focus')
      pendingFocus=!clear&&field&&{id:selected?.id,selector:field.dataset.size?
        `[data-size="${field.dataset.size}"]`:`select[data-field="${field.dataset.field}"]`}
      svg=null
      if(clear)selected=null
      body.inert=true
      if(clear)body.replaceChildren()
    },
    render(next,text){
      svg=next;code=text;body.inert=false
      const {model,edges,nodes}=svg.d2
      name=nodeNames(nodes)
      declared=new Map([...(model?.services||[]),...(model?.boundaries||[])].map(s=>[s.id,s]))
      const keep=selected?.src?edges.find(e=>selected.operation?e.operation===selected.operation:e.id===selected.id):nodes.get(selected?.id)
      const initial=nodes.get(visual.selected)||keep
      if(initial&&!initial.group&&!initial.src&&visual.active&&!visual.selected)visual.select(initial.id)
      else select(initial)
      if(pendingFocus&&pendingFocus.id===selected?.id&&document.activeElement===document.body)
        [pendingFocus.selector,'[data-size=width]'].map(s=>body.querySelector(s)).find(el=>el&&!el.disabled)?.focus()
      pendingFocus=null
    },
    handles,
    node(id){if(svg)select(svg.d2.nodes.get(id))},
    editConnection,
    edge(id,reveal){if(svg)choose(svg.d2.edges.find(e=>e.id===id),reveal)},
    inspect(el){if(svg)choose(el.d2Shape||svg.d2.edges.find(e=>e.group===el))},
    get selected(){return selected}
  }
}
