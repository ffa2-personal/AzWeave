import {$,add,button,link,icon,statusIcon} from './studio-controls.js'
import {isAzWeave,stem} from '../core/formats.mjs'
import {since} from '../core/azweave.mjs'
import {overdue,trackedBy} from '../core/records.mjs'
import {openLists} from '../intelligence/priorities.mjs'
import {endpoints} from '../core/traceability.mjs'
import {parseSpec} from '../core/architecture-spec.mjs'
import {reviewForms} from './preview-review-forms.js'

const sections={
  questions:['Questions','CircleHelp'],review:['Findings','ClipboardCheck'],dependencies:['Dependencies','Network'],
  requirements:['Requirements','ListChecks'],decisions:['Decisions','CheckCircle2'],changes:['Changes','ArrowLeftRight'],
  compare:['Compare','Columns2'],
  suggest:['Suggestions','Plus'],guidance:['Guidance','BookOpen'],journeys:['Journeys','Network'],
  objectives:['Objectives','ListChecks'],intent:['Intent','Link'],model:['Model','Box']
}
const minimum={journeys:'0.4',objectives:'0.5',intent:'0.7'}
const basic=new Set(['review','suggest','changes','compare','guidance'])
const narrow=()=>matchMedia('(max-width:800px)').matches
const titleCase=s=>s.charAt(0).toUpperCase()+s.slice(1)
const label=s=>String(s||'').split('\n')[0].slice(0,85)
const statusName=s=>({open:'Open',unconfirmed:'Needs confirmation',declared:'Declared',contradicted:'Conflict',inapplicable:'Does not apply',untracked:'Untracked',tracked:'Tracked',unassigned:'Unassigned'})[s]||titleCase(s)
const counts=(n,word)=>n+' '+word+(n===1?'':'s')
const keyOf=f=>JSON.stringify([f.id,f.operation,f.edge,f.ids])
export function setupReviewPreview(app){
  const {ideas,list,index,top,targets,tools,description,close,current,source,graph,openView,intelligence,summary,locate,remember,targetName,notify}=app
  const body=$('#ideaBody'),head=ideas.querySelector('.panelHead')
  const forms=reviewForms(app)
  const handles=view=>Object.hasOwn(sections,view)
  const actions=add(head,'div','reviewHeaderActions')
  const toolbar=add(body,'div','reviewFilters')
  index.before(toolbar)
  const info=add(body,'div','reviewNotice')
  targets.before(info)
  let expanded=false
  let file,active,scope,selected,returnPoint,report,filter='',query='',reportSource
  const resume=button($('#modebar'),'Return to Review',()=>{
    if(returnPoint?.file!==current())return
    const {view,id,scope:previous}=returnPoint
    returnPoint=null;resume.hidden=true
    openView(view,{selected:id,scope:previous})
  },'ArrowLeft','outline studioControl reviewResume')
  resume.hidden=true
  resume.title='Return to Review'
  resume.setAttribute('aria-label',resume.title)
  $('#modebar .tools').prepend(resume)
  ideas.addEventListener('close',()=>{if(!ideas.open)ideas.dataset.reviewing='false'})
  const observer=new MutationObserver(()=>{if(returnPoint?.file!==current())resume.hidden=true})
  observer.observe($('#fileSwitch'),{attributes:true,attributeFilter:['data-filename']})
  function context(host,n){
    const [src,dst]=n.src?endpoints(n):[]
    const group=n.src?graph().edges.filter(e=>{const pair=endpoints(e);return pair[0]===src&&pair[1]===dst}):[]
    const target=n.src?{src,dst,edge:n.id,index:group.indexOf(n),operation:n.operation}:{node:n.id}
    button(host,'Review related findings',()=>openView('review',{scope:target}),'ClipboardCheck','textButton')
    if(graph().model)button(host,'Linked requirements',()=>openView('requirements',{scope:target}),'ListChecks','textButton')
  }
  function enter(view,id){
    if(!handles(view))return id
    if(current()!==file){report=null;reportSource=null;file=current()}
    if(!ideas.open||id!==undefined||view!==active){filter='';query=''}
    if(!ideas.open||id!==undefined)scope=typeof id==='object'?id?.scope:null
    if(!['questions','decisions','dependencies','review','requirements'].includes(view))scope=null
    selected=id&&typeof id==='object'&&('selected' in id||'scope' in id)?id.selected:id
    if(!ideas.open){returnPoint=null;resume.hidden=true}
    return selected
  }
  function inspect(target){
    returnPoint={file:current(),view:active,id:selected,scope}
    resume.hidden=false
    ideas.close()
    locate(target)
    if(target.operation&&!$('#inspector').contains(document.activeElement)&&$('#drawing .located'))
      $('#inspectorBody [data-field=interaction]')?.focus()
  }
  const name=id=>label(targetName({node:id}))
  const path=ids=>ids.map(name).join(' → ')
  function back(){
    ideas.close()
    requestAnimationFrame(()=>$('#go-review').focus())
  }
  // The bar is drawn again when counts arrive. Keep the user's place in it.
  const control=el=>el.dataset.reviewTab||el.textContent
  let drawn
  function nav(view,data){
    const az=isAzWeave(current()),model=data?.model||graph()?.model
    const spec=az&&intelligence.companion()?parseSpec(intelligence.companion(),model):null
    const total={questions:model?.questions?.filter(q=>q.status==='open').length||0,
      review:data&&data.findings.filter(f=>f.pillar!=='Dependencies').length+data.warnings.length,
      dependencies:data?.dependencies?.results.length,decisions:model?.decisions?.length||0,
      requirements:spec&&!spec.diagnostics.length?spec.requirements.length:null}
    const focused=tools.contains(document.activeElement)&&control(document.activeElement)
    const expand=drawn===view&&tools.querySelector('.reviewExtra')?.open
    drawn=view
    tools.hidden=false
    tools.replaceChildren()
    button(tools,'Back to Design',back,'ArrowLeft','reviewBack outline')
    add(tools,'strong','reviewName','Review')
    const primary=add(tools,'nav','reviewSections')
    primary.setAttribute('aria-label','Review sections')
    const more=add(tools,'details','reviewExtra')
    const title=add(more,'summary','','More tools')
    more.open=expand||['suggest','guidance','journeys','objectives','intent','model'].includes(view)
    if(more.open)title.textContent='More tools'
    for(const [key,[text,ic]] of Object.entries(sections)){
      if(!az&&!basic.has(key))continue
      if(minimum[key]&&key!==view&&(!model?.version||!since(model.version,minimum[key])))continue
      const main=['questions','review','dependencies','requirements','decisions','changes','compare'].includes(key)
      const tab=button(main?primary:more,text,()=>openView(key),ic,'reviewNavItem')
      tab.dataset.reviewTab=key
      if(view===key)tab.setAttribute('aria-current','page')
      if(total[key]!=null){
        const badge=add(tab,'b','',String(total[key]))
        badge.title=key==='questions'?'Open questions':key==='dependencies'?'Evaluated paths':'Total'
      }
    }
    const foot=add(tools,'div','reviewFooter')
    button(foot,'Design summary',summary,'FileText')
    button(foot,az?'Review handoff':'Export diagram',()=>az?openView('baseline'):$('#export').click(),'PackageCheck')
    if(focused)([...tools.querySelectorAll('button,summary')].find(el=>control(el)===focused)||
      tools.querySelector('[aria-current]'))?.focus({preventScroll:true})
  }
  function begin(view){
    const on=handles(view)
    if(view!==active)expanded=false
    ideas.dataset.reviewing=String(on)
    actions.replaceChildren();toolbar.replaceChildren();info.replaceChildren()
    index.classList.remove('reviewRows')
    list.removeAttribute('data-empty')
    if(!on)return
    if(active!==view){query='';filter=''}
    active=view
    if(reportSource!==source())report=null
    $('#ideasTitle').textContent=sections[view][0]
    nav(view,report)
    ideas.scrollTop=0
    if(view==='guidance')description.textContent='Browse the local guidance library and its Microsoft sources.'
    if(view==='changes')description.textContent='Compared with the file you opened. Layout changes are excluded.'
    if(view==='compare')description.textContent='See what differs from another saved design. Nothing is changed or scored.'
  }
  function related(on){
    if(!scope)return true
    if(!on)return false
    if(scope.node)return on.node===scope.node||on.src===scope.node||on.dst===scope.node
    return on.operation?scope.operation===on.operation:on.src===scope.src&&on.dst===scope.dst
  }
  function chooseScope(view){
    if(!scope)return
    const strip=add(info,'div','reviewScope')
    icon(strip,'LocateFixed')
    add(strip,'span','',scope.node?name(scope.node):path([scope.src,scope.dst]))
    button(strip,'Show all',()=>{scope=null;openView(view,null)},null,'textButton')
  }
  function actionable(card,item,data){
    const {record:r,finding:f}=item
    const edit=(title,fn,ic='Pencil')=>button(card,title,fn,ic,'reviewAction')
    if(r){
      const question=!!card.dataset.question
      const target=card.querySelector(':scope > button')
      if(r.on&&target){
        const jump=link(card,targetName(r.on),'Inspect on canvas',()=>inspect(r.on),'LocateFixed')
        jump.classList.add('locateTarget')
        jump.title=target.textContent
        target.replaceWith(jump)
      }
      if(question){
        const form=card.querySelector('.recordForm')
        if(form){
          add(form,'small','answerHint','An answer is saved separately from any decision.')
          if(!r.decision){
            const field=form.querySelector('textarea')
            const record=button(form,'Record decision',()=>forms.confirmAnswer(data,r,field.value),'CheckCircle2','reviewAction')
            field.addEventListener('input',()=>record.disabled=!field.value.trim())
            record.disabled=!field.value.trim()
            form.querySelector('.saveAnswer').after(record)
          }
        }
        if(r.decision){
          const d=data.model.decisions?.find(d=>d.id===r.decision)
          if(d)link(card,d.title,'Linked decision · '+d.status,()=>openView('decisions',d.id),statusIcon(d.status))
          else add(card,'p','error','Missing decision '+r.decision)
        }else if(r.status==='answered')edit('Promote to decision',()=>forms.record(data,'decision',{question:r}),'CheckCircle2')
      }else{
        for(const q of (data.model.questions||[]).filter(q=>q.decision===r.id))
          link(card,q.text,'Source question',()=>openView('questions',q.id),'CircleHelp')
      }
      const kind=question?'question':'decision'
      const pencil=edit('Edit '+kind,()=>forms.record(data,kind,{existing:r}))
      pencil.classList.add('reviewEdit')
      card.prepend(pencil)
      const spec=intelligence.companion()
      if(spec){
        const parsed=parseSpec(spec,data.model)
        if(!parsed.diagnostics.length)for(const l of parsed.links.filter(l=>l.target[kind]===r.id))
          link(card,parsed.requirements.find(t=>t.id===l.requirement)?.statement||l.requirement,'Linked requirement',()=>openView('requirements',l.requirement),'ListChecks')
      }
      return
    }
    if(!f)return
    if(f.facts){
      const facts=add(card,'dl','dependencyFacts')
      for(const [key,value] of [['Purpose',f.purpose],['Connection',f.facts.label],['Caller identity',f.facts.identity],['Authentication',f.facts.authentication],['Rule checked',f.checked]]){
        add(facts,'dt','',key);add(facts,'dd','',value||'Undeclared')
      }
      card.querySelector('details')?.before(facts)
    }
    if(f.edge||f.operation){
      card.querySelector('.inspectOperation')?.remove()
      link(card,f.operation?'Inspect operation':path(f.ids),f.operation||'Inspect connection',()=>inspect(f.operation?{operation:f.operation}:{edge:f.edge}),'LocateFixed')
    }else for(const node of f.ids)if(data.nodes.some(n=>n.id===node))
      link(card,name(node),'Inspect on canvas',()=>inspect({node}),'LocateFixed')
    if(!data.model)return
    const tracked=trackedBy(f,data.model)
    if(tracked){
      const record=data.model[tracked.kind+'s'].find(r=>r.id===tracked.id)
      link(card,record.text||record.title,'Tracked '+tracked.kind+' · '+tracked.status,()=>openView(tracked.kind+'s',tracked.id),'Link')
    }else{
      const near=f.likely&&data.model.questions.find(q=>q.id===f.likely.id)
      if(near)link(card,near.text,'May already ask this · '+near.status,()=>openView('questions',near.id),'Link')
      edit('Track question',()=>forms.record(data,'question',{finding:f}),'CircleHelp').classList.add('saveAnswer')
      edit('Record decision',()=>forms.record(data,'decision',{finding:f}),'CheckCircle2')
    }
  }
  const matches=(p,f)=>p.rule===f.id&&p.operation===f.operation&&p.ids.join()===f.ids.join()
  function first(info,{priorities,findings,model}){
    if(!priorities||scope)return
    const {ask,remaining,conflicts}=priorities
    if(!ask&&!conflicts.length)return
    const box=add(info,'section','reviewFirst')
    box.setAttribute('aria-label','What to raise first')
    for(const c of conflicts)if(c.rule!==ask?.rule)add(box,'p','reviewConflict','Conflict in the design · '+c.title)
    if(ask){
      add(box,'small','','Ask the customer first')
      add(box,'strong','',ask.question)
      add(box,'p','',ask.why)
      const finding=findings.find(f=>matches(ask,f))
      const recorded=ask.record&&model.questions.find(q=>q.id===ask.record)
      button(box,recorded?'Open question':'Open finding',()=>recorded?openView('questions',ask.record):
        openView(finding.pillar==='Dependencies'?'dependencies':'review',keyOf(finding)),'ArrowRight','outline')
    }
    if(remaining){
      const {forCustomer,forUs}=openLists({priorities,findings,model}),others=forCustomer.length-(ask?1:0)
      add(box,'p','reviewMore',[others&&counts(others,'more question')+' for the customer',forUs.length&&counts(forUs.length,'topic')+' for us'].filter(Boolean).join(' · '))
    }
    add(box,'p','reviewMore','Reads the declared diagram, not deployed Azure resources.')
  }
  function rows(view,data,id){
    const {model,findings=[],dependencies}=data
    const items=[]
    for(const h of list.querySelectorAll(':scope > h3'))h.hidden=true
    for(const [i,card] of [...list.querySelectorAll(':scope > div')].entries()){
      const d=card.dataset
      const record=d.question?model?.questions?.find(q=>q.id===d.question):d.decision?model?.decisions?.find(r=>r.id===d.decision):null
      const finding=d.path?dependencies.results.find(r=>r.edge===d.path&&r.id===d.finding):findings[d.ordinal]
      if(finding?.pillar==='Dependencies'&&view==='review'){card.remove();continue}
      if(!record&&!finding&&(['questions','decisions'].includes(view)||view==='review'&&!data.warnings.length)){card.remove();continue}
      const tracked=finding&&trackedBy(finding,model)
      let state=record?.status||finding?.state||(finding?(tracked?'tracked':'untracked'):view==='review'?'warning':'')
      if(!model&&state==='untracked')state=''
      const title=finding?.title||card.querySelector('b')?.textContent||sections[view][0]
      const sub=record?[targetName(record.on),record.owner].filter(Boolean).join(' · '):finding?[finding.pillar,path(finding.ids),finding.operation].filter(Boolean).join(' · '):card.querySelector('p')?.textContent
      const key=record?.id||(finding?keyOf(finding):String(i))
      const inScope=!scope||(record?related(record.on):finding?(scope.node?finding.ids.includes(scope.node):finding.edge?scope.edge===finding.edge:finding.operation?scope.operation===finding.operation:finding.ids[0]===scope.src&&finding.ids[1]===scope.dst):false)
      card.hidden=true
      if(!inScope)continue
      if(d.impact&&view==='changes'&&d.impact!=='none'&&d.impact!=='unread'){
        for(const key of title.split(', '))link(card,key,'Review requirement',()=>openView('requirements',key),'ListChecks')
      }
      const item={key,card,record,finding,state,title,sub}
      if(state)add(card,'span','reviewState',statusName(state)).dataset.state=state
      if(state)card.prepend(card.lastChild)
      if(finding)card.querySelector('b').textContent=title
      actionable(card,item,data)
      item.search=[title,sub,record?.id,record?.answer,record?.rationale,finding?.question,finding?.ids.join(' '),finding?.id,card.querySelector('p')?.textContent].join(' ').toLowerCase()
      items.push(item)
    }
    if(!items.length){
      if(view==='changes'&&!scope)return
      list.replaceChildren()
      const empty=add(list,'div','reviewEmpty')
      add(empty,'b','',scope?'Nothing linked here':({questions:'No questions yet',decisions:'No decisions yet',dependencies:'No matching dependency rules',review:'No matching findings'})[view]||'No items')
      add(empty,'p','',scope?'Show all items to review the rest of the design.':view==='dependencies'?'The current rules cover only selected service pairs.':view==='questions'?'Add a question or track one from Findings.':view==='decisions'?'Record a proposal or start from an answered question.':'Review the design with the team before handoff.')
      return
    }
    // Use the order MCP reports. Tracked and settled findings follow.
    if(view==='review'&&data.priorities){
      const place=item=>{
        if(!item.finding)return -1
        const at=data.priorities.items.findIndex(p=>matches(p,item.finding))
        return at<0?Infinity:at
      }
      items.sort((a,b)=>{const x=place(a),y=place(b);return x===y?0:x-y})
      // Detail cards keep the same order as their rows.
      for(const {card} of items)list.append(card)
    }
    body.classList.add('masterDetail')
    index.classList.add('reviewRows')
    const search=add(toolbar,'input','reviewSearch')
    search.type='search';search.placeholder='Search '+sections[view][0].toLowerCase()+'…';search.setAttribute('aria-label',search.placeholder.slice(0,-1))
    search.value=query
    const states=[...new Set(items.map(item=>item.state).filter(Boolean))]
    const select=add(toolbar,'select')
    select.setAttribute('aria-label','Filter by status')
    select.add(new Option('All statuses',''))
    for(const state of states)select.add(new Option(statusName(state),state))
    if(view==='questions')select.add(new Option('Overdue','overdue'))
    select.hidden=!states.length
    if(!states.includes(filter)&&filter!=='overdue')filter=''
    select.value=filter
    function choose(item,scroll){
      selected=item?.key
      remember(selected)
      for(const row of items){
        row.card.hidden=row!==item
        row.btn.setAttribute('aria-pressed',String(row===item))
      }
      if(item&&scroll&&narrow()){item.card.tabIndex=-1;item.card.focus({preventScroll:true});item.card.scrollIntoView({block:'start'})}
    }
    for(const item of items){
      const {state,title,sub,record}=item
      const row=button(index,'',()=>choose(item,true),null,'reviewRow')
      row.dataset.key=item.key
      const tag=add(row,'span','reviewRowMeta')
      if(state)add(tag,'span','reviewState',statusName(state)).dataset.state=state
      if(record?.due)add(tag,'span',overdue(record)?'late':'',overdue(record)?'Overdue':record.due)
      add(row,'strong','',title)
      if(sub)add(row,'small','',sub)
      item.btn=row
    }
    const none=add(index,'div','reviewEmpty','No matching items.')
    button(none,'Clear filters',()=>{search.value=select.value='';update()},null,'textButton')
    function update(){
      query=search.value;filter=select.value
      const matches=items.filter(item=>{
        item.btn.hidden=!!((filter&&(filter==='overdue'?!item.record||!overdue(item.record):item.state!==filter))||!item.search.includes(query.toLowerCase().trim()))
        return !item.btn.hidden
      })
      none.hidden=!!matches.length
      choose(matches.find(x=>x.key===selected)||matches[0])
    }
    search.oninput=select.onchange=update
    selected=id
    if(id&&filter&&items.some(r=>r.key===id&&r.state!==filter))select.value=''
    update()
  }
  function requirements(data,result,id){
    const loaded=intelligence.companion()
    const cards=[...targets.querySelectorAll('[data-requirement]')]
    for(const card of cards){
      const key=card.dataset.requirement
      if(!card.hidden)selected=key
      const own=loaded&&JSON.parse(loaded).requirements?.some(r=>r.id===key)
      if(own&&!result?.spec?.diagnostics.length)button(card,'Edit requirement',()=>forms.requirement(data,key),'Pencil','outline')
      const trigger=[...targets.querySelectorAll('[data-requirement-id]')].find(b=>b.dataset.requirementId===key)
      trigger?.addEventListener('click',()=>{remember(key);selected=key})
    }
    if(scope&&cards.length){
      const ids=new Set(result.index?.links.filter(l=>scope.node?l.target.node===scope.node:l.edge===scope.edge).map(l=>l.requirement))
      const buttons=[...targets.querySelectorAll('[data-requirement-id]')]
      for(const b of buttons)b.hidden=!ids.has(b.dataset.requirementId)
      if(ids.size)buttons.find(b=>!b.hidden)?.click()
      else{targets.replaceChildren();add(targets,'p','reviewEmpty','No requirements linked to this selection.')}
    }
    if(loaded){
      button(actions,'Download companion',()=>{
        const a=document.createElement('a')
        a.href=URL.createObjectURL(new Blob([loaded],{type:'application/json'}))
        a.download=stem(current())+'.spec.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),20000)
        intelligence.companionRequested(loaded)
      },'Download','outline')
      if(intelligence.companionDraft())add(info,'p','reviewDraft',intelligence.companionNotice())
    }
    if(!result?.spec?.diagnostics.length)button(actions,'Add requirement',()=>forms.requirement(data,null,scope),'Plus','primary')
    description.textContent=result?'Readiness · '+result.readiness.status+'   /   '+counts(cards.length,'requirement'):'Set workload targets or link a requirements companion.'
    if(result){
      const readiness=list.querySelector('[data-readiness]')
      if(readiness){
        const check=add(info,'details','reviewCoverage')
        add(check,'summary','','Readiness details · '+result.readiness.status)
        check.append(readiness)
      }
      const evidence=add(list,'details','reviewEvidence')
      add(evidence,'summary','','Policies, evidence and check details')
      for(const card of [...list.children])if(card!==evidence)evidence.append(card)
      evidence.ontoggle=()=>{if(evidence.isConnected)expanded=evidence.open}
      evidence.open=expanded||!!result.diagnostics.length||!!evidence.querySelector('[data-diagnostic],[data-evidence-diagnostic],[data-conflict]')
    }
    if(id&&cards.some(c=>!c.hidden&&c.dataset.requirement===id))selected=id
  }
  function ready(view,data,result,id){
    if(view==='changes')data=report||data
    else{report=data;reportSource=source()}
    nav(view,data.nodes?data:null)
    chooseScope(view)
    const {model,dependencies:dep,findings=[],warnings=[]}=data
    const questions=model?.questions||[],decisions=model?.decisions||[]
    if(view==='requirements'){requirements(data,result,id);return true}
    if(minimum[view]||view==='model')return false
    if(view==='questions'||view==='decisions'){
      const q=view==='questions'
      description.textContent=q?counts(questions.filter(x=>x.status==='open').length,'open question')+' · '+questions.filter(x=>x.status==='answered').length+' answered · '+questions.filter(x=>x.status==='dropped').length+' dropped':
        counts(decisions.length,'decision')+' · '+decisions.filter(x=>x.status==='agreed').length+' agreed'
      button(actions,q?'Add question':'Add decision',()=>forms.record(data,q?'question':'decision',{scope}),'Plus','primary')
    }
    if(view==='dependencies'){
      description.textContent=counts(dep?.results.length||0,'evaluated path')+' · '+(dep?.gaps||0)+' to clarify'
      const coverage=add(info,'details','reviewCoverage')
      add(coverage,'summary','','Declared configuration only · Rule coverage')
      if(dep?.revision)add(coverage,'p','','Rule revision · '+dep.revision)
      add(coverage,'p','','These checks read the diagram. Live access, DNS and runtime behavior still need verification.')
      if(dep?.unsupported.length)add(coverage,'p','','Outside coverage · '+dep.unsupported.map(name).join(', '))
    }
    if(view==='review'){
      description.textContent='Local checks on the base diagram. Verify findings with the team.'
      first(info,data)
      const services=new Map(data.nodes.filter(n=>n.service?.learn).map(n=>[n.service.learn,n.service]))
      if(services.size){
        const details=add(info,'details','reviewCoverage')
        add(details,'summary','','Service guidance · Microsoft Learn')
        for(const [url,s] of services){
          const a=add(details,'a','',s.title);a.href=url;a.target='_blank';a.rel='noopener noreferrer'
          add(details,'p','',s.description)
        }
      }
      if(dep?.gaps)button(info,counts(dep.gaps,'dependency question')+' to clarify',()=>openView('dependencies'),'Network','outline')
      if(!model)add(info,'p','reviewDraft','D2 supports findings and suggestions. Questions, decisions and requirements are available in AzWeave designs.')
    }
    if(view==='suggest')description.textContent='Check each proposed change before applying it to your diagram.'
    rows(view,data,id)
    return true
  }
  return {handles,begin,ready,enter,context,inspect}
}
