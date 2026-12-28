import {$,add,button,link} from './studio-controls.js'
import {stem} from '../core/formats.mjs'
import {snapshotDigest} from '../core/implementation-diff.mjs'
import {deliveryPackage} from './preview-package.js'

const tabs={ready:['Readiness','ClipboardCheck'],package:['Packages','PackageCheck'],approval:['Baseline & approval','CheckCircle2'],compare:['Compare baseline','ArrowLeftRight'],contract:['Contract','FileText'],kit:['Spec Kit','ListChecks'],implementation:['Verify implementation','Network']}
const count=(n,label)=>n+' '+label+(n===1?'':'s')
export function setupDelivery(app){
  const {current,source,description,ideas,top,list,tools,status,close,openView,intelligence}=app
  let active='ready',file,choices={},prior
  const head=ideas.querySelector('.panelHead')
  const state=add(head,'span','deliveryState studioControl')
  state.hidden=true
  ideas.addEventListener('close',()=>{if(!ideas.open)active='ready'})
  function begin(view){
    const on=view==='baseline'
    state.hidden=true
    if(!on||file!==current()||!ideas.open)active='ready'
    if(file!==current()){choices={};file=current()}
    if(on){
      $('#ideasTitle').textContent='Deliver'
      description.textContent=stem(current())
      prior=source()
    }
  }
  function show(data,result){
    const {candidate:c,inputs,previous}=result
    const model=data.model,az=!!c
    const blockers=c?.blockers||[],approved=c?.state==='approved'
    const questions=model?.questions||[],decisions=model?.decisions||[]
    const open=questions.filter(q=>q.status==='open'),agreed=decisions.filter(d=>d.status==='agreed')
    const cov=c?.coverage,observations=c?.report?.results.filter(r=>r.basis==='observation')||[]
    const hasSpec=!!inputs?.companion
    state.hidden=false
    state.textContent=!az?'D2 diagram':approved?'Approved':c.state==='in-review'?'In review':'Draft'
    state.dataset.approved=String(approved)
    const nodes=[...list.children]
    for(const el of nodes)if(!el.dataset.delivery)el.dataset.delivery='approval'
    tools.hidden=false
    button(tools,'Back to Design',()=>close.click(),'ArrowLeft','outline deliverBack')
    add(tools,'strong','deliveryName','Deliver')
    const buttons={}
    for(const [id,[label,ic]] of Object.entries(tabs)){
      if(!az&&!['ready','package'].includes(id))continue
      if(id==='contract')add(tools,'small','deliveryGroup','Engineering')
      const b=button(tools,label,()=>select(id),ic,'deliveryTab')
      b.dataset.deliver=id
      buttons[id]=b
    }
    add(tools,'p','deliveryFoot','Files download to your device.')
    const content=add(top,'section','deliveryMain')
    const pages={}
    const make=id=>pages[id]=add(content,'div','deliveryPage')
    const ready=make('ready')
    const intro=add(ready,'div','deliverIntro')
    const message=add(intro,'div')
    add(message,'h3','',!az?'Prepare a diagram package':approved?'Baseline approved':blockers.length?count(blockers.length,'approval blocker'):c.state==='in-review'?'Awaiting reviewer approval':'Ready for review')
    add(message,'p','',!az?'D2 supports diagram packages. Structured approval and contracts require an AzWeave design.':approved?'Approved by '+c.approval.reviewer+' · Download the record to keep it.':blockers.length?'Resolve the items below or share a clearly marked draft.':'Only a named reviewer can approve the declared design.')
    const go=(host,label,id,ic='ArrowRight',cls='outline')=>button(host,label,()=>select(id),ic,cls)
    go(intro,'Build package','package','PackageCheck','primary')
    const columns=add(ready,'div','deliveryGrid')
    const checks=add(columns,'section','deliveryCard')
    add(checks,'h3','','Readiness')
    const row=(title,detail,target,ic,flag=false)=>{
      const b=link(checks,title,detail,typeof target==='function'?target:()=>openView(target),ic)
      if(flag)b.classList.add('attention')
    }
    row('Architecture',count(data.nodes.length,'shape')+' · '+count(data.flows.length,'connection')+' · '+count(data.warnings.length,'warning'),'review','Network',!!data.warnings.length)
    if(az){
      row('Requirements',cov?.eligible?cov.traced+' of '+cov.eligible+' mandatory requirements traced':hasSpec?(cov?'No agreed mandatory targets':'Check companion diagnostics'):'Select a requirements companion','requirements','ListChecks',!hasSpec||!cov||cov.traced<cov.eligible)
      row('Open questions',count(open.length,'open question')+' · '+blockers.filter(x=>x.code==='blocking-question').length+' blocking','questions','CircleHelp',!!open.length)
      row('Decisions',agreed.length+' agreed · '+decisions.length+' total','decisions','CheckCircle2')
      // Dated evidence for a review is counted apart: current is not a satisfied measurement.
      const stands=(rows,word)=>rows.length?rows.filter(r=>r.outcome==='satisfied').length+' of '+rows.length+word:''
      const evidenceText=[stands(observations.filter(r=>r.field!=='expiresAt'),' observations satisfied'),stands(observations.filter(r=>r.field==='expiresAt'),' dated evidence current')].filter(Boolean).join(' · ')
      row('Verification evidence',evidenceText||(hasSpec?'No observations evaluated':'No companion selected'),'requirements','ClipboardCheck',blockers.some(x=>x.code.includes('evidence')))
      row('Baseline approval',approved?'Approved by '+c.approval.reviewer:c.state==='in-review'?'In review':count(blockers.length,'blocker'),()=>select('approval'),'PackageCheck',!approved)
    }
    row('Design changes','Compare with the opened file','changes','ArrowLeftRight')
    const todo=add(columns,'section','deliveryCard')
    add(todo,'h3','',blockers.length?'Next steps':'Delivery options')
    if(az){
      if(!hasSpec){
        link(todo,'Select companion','Choose requirements to review against the design.',()=>openView('requirements'),'ListChecks')
        if(file==='Orders platform.azweave'&&data.nodes.some(n=>n.id==='platform.api')){
          link(todo,'Try a sample approval','Fictional scope · One design criterion for the Orders API. No automatic acceptance.',()=>{
            intelligence.attachCompanion('Workshop sample.spec.json',JSON.stringify({schemaVersion:1,requirements:[{id:'orders-api',statement:'Show the Orders API',kind:'functional',priority:'mandatory',status:'agreed',verification:'review',acceptance:'The Orders API is shown on the design.'}],links:[{requirement:'orders-api',target:{node:'platform.api'}}]},null,2))
            active='approval'
            openView('baseline')
          },'CircleHelp')
        }
      }
      for(const item of blockers){
        if(!hasSpec&&item.code==='no-mandatory-requirement')continue
        const time=item.code==='evaluation-time-required'
        const target=time?'approval':item.code==='invalid-predecessor'?'compare':null
        const question=item.code==='blocking-question'
        link(todo,time?'Set evaluation time':item.id||item.code,time?'Choose when to evaluate checks and evidence.':item.message,()=>{
          if(target)return select(target)
          openView(question?'questions':'requirements',item.id)
        },'ArrowRight')
      }
      if(approved&&hasSpec)link(todo,'Approved baseline digest','Show the separate digest for implementation comparison.',()=>{select('approval');list.querySelector('.baselineMeta').open=true},'FileText')
      if(!blockers.length)link(todo,approved?'Keep approval record':'Review baseline',approved?'Download the approved baseline JSON.':'Check criteria and record approval.',()=>approved?result.exportButton.click():select('approval'),'PackageCheck')
      link(todo,'Engineering handoff','Build a contract or prepare planning files.',()=>select('contract'),'FileText')
    }
    link(todo,'Choose an audience','Customize and preview a ZIP package.',()=>select('package'),'PackageCheck')
    const pkg=make('package')
    const pick=deliveryPackage({...app,host:pkg,inputs,candidate:c,previous,choices,select,original:prior,data})
    if(az){
      for(const [id,text] of Object.entries({
        approval:approved?'Approved by '+c.approval.reviewer+' · '+c.approval.approvedAt+'. Download the baseline to keep this record.':'Set the evaluation time, resolve blockers and submit for human review. Approval stays in memory until exported.',
        compare:approved?'Export this approval first. Selecting a predecessor starts a new review. The original file stays unchanged.':'Select a previously approved record to verify it and compare it with this design. Any successor needs its own approval.',
        contract:'Recheck evidence at export time. Inspect the exact files before downloading the contract.',
        kit:'Generate planning files from a contract. For the current design, the Engineering package can include these files directly.',
        implementation:'Compare a local snapshot with an approved contract. This check never connects to your cloud environment.'
      })){
        const section=make(id)
        add(section,'h3','',tabs[id][0])
        add(section,'p','',text)
        if(id==='compare'&&approved)button(section,'Download approval first',()=>result.exportButton.click(),'Download','outline')
        if(id==='contract'&&!hasSpec)button(section,'Open Requirements',()=>openView('requirements'),'ListChecks','primary')
        if(id==='approval'&&c.state==='approved')go(section,'Build approved package','package','PackageCheck','primary')
        if(id==='kit')button(section,'Build engineering package',()=>{pick('Engineering');select('package')},'PackageCheck','outline')
      }
      for(const field of list.querySelectorAll('.recordForm > input[aria-label]')){
        const label=add(field.parentElement,'label','deliveryField',field.getAttribute('aria-label'))
        field.before(label)
        label.append(field)
      }
      const compare=list.querySelector('[data-delivery=implementation]')
      const time=compare.querySelector('[aria-label="Compare as of (UTC)"]')
      const set=(label,value)=>{
        const field=compare.querySelector('[aria-label="'+label+'"]')
        field.value=value
        field.dispatchEvent(new Event('input',{bubbles:true}))
      }
      const now=button(compare,'Use current comparison time',()=>set('Compare as of (UTC)',new Date().toISOString()),null,'outline')
      time.parentElement.after(now)
      if(file==='Orders platform.azweave'&&model.services.some(s=>s.id==='platform.api')){
        const sample=add(pages.implementation,'details','baselineMeta')
        add(sample,'summary','','Try a fictional Orders snapshot')
        add(sample,'p','','Select your approved contract and enter the baseline digest from the separate approval record. This sample compares one API in East US with the intended configuration. It replaces the selected snapshot and comparison settings.')
        button(sample,'Load fictional snapshot',()=>{
          const capturedAt=new Date().toISOString()
          const sample={schemaVersion:1,sourceKind:'observed',environment:'preview',capturedAt,scope:{id:'fictional-orders',complete:false},
            resources:[{id:'sample-api',type:'Microsoft.Web/sites',fields:{region:'eastus',identity:'none'}}],
            mappings:[{modelId:'platform.api',resourceId:'sample-api'}]}
          const transfer=new DataTransfer()
          transfer.items.add(new File([JSON.stringify({...sample,sourceDigest:snapshotDigest(sample)})],'fictional-orders.json',{type:'application/json'}))
          compare.querySelectorAll('input[type=file]')[1].files=transfer.files
          set('Expected environment','preview')
          set('Compare as of (UTC)',capturedAt)
          set('Maximum snapshot age (ms)','86400000')
        },'Plus','outline')
      }
      const box=list.querySelector('[data-baseline]')
      const meta=box.querySelector('dl')
      const details=add(box,'details','baselineMeta')
      add(details,'summary','','Digests, traceability and versions')
      details.append(meta)
      if(hasSpec)box.querySelector('b').after(add(box,'p','',intelligence.companionDraft()?intelligence.companionNotice():result.companionName||'Requirements companion loaded'))
      for(const el of list.querySelectorAll('button'))if(['Approve baseline','Submit for review','Export approved baseline','Download contract','Compare implementation','Preview Spec Kit context','Preview approved contract'].includes(el.textContent))el.classList.add('deliverPrimary')
      for(const el of list.querySelectorAll('[data-blocker]')){
        const question=el.dataset.blocker==='blocking-question'
        if(el.dataset.blocker==='invalid-predecessor')go(el,'Compare baseline','compare')
        else if(el.dataset.blocker!=='evaluation-time-required')button(el,question?'Review question':'Review requirements',()=>openView(question?'questions':'requirements',el.querySelector('b')?.textContent),'ArrowRight','outline')
      }
    }
    function select(id){
      active=pages[id]?id:'ready'
      for(const [key,b] of Object.entries(buttons))b.setAttribute('aria-pressed',String(key===active))
      for(const [key,p] of Object.entries(pages))p.hidden=key!==active
      for(const el of nodes)el.hidden=el.dataset.delivery!==active
      if(!status.classList.contains('error'))status.textContent=''
      ideas.scrollTop=0
      $('#ideaBody').scrollTop=0
    }
    select(active)
  }
  return {begin,show}
}
