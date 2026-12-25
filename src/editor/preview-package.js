import {words} from './transport.js'
import {strToU8,zipSync} from 'fflate'
import {add,button} from './studio-controls.js'
import {stem} from '../core/formats.mjs'
import {sha256} from '../core/digest.mjs'
import {baselineText,verifyBaseline,prepareBaseline} from '../core/baseline.mjs'
import {prepareSpecKitContext} from '../core/spec-kit-context.mjs'
import {verifyContract} from '../core/contract-verification.mjs'
import {outcome} from '../core/workshop.mjs'
import {targetNotice} from '../core/architecture-spec.mjs'
import {readStory,withoutPresenterNotes} from '../core/story-source.mjs'
import {viewer} from './viewer.js'

const defaults={
  Customer:['diagram','overview','slides','recap'],
  Architect:['source','diagram','summary','spec','records','policies'],
  Engineering:['contract','kit','spec','diagram','records'],
  Governance:['baseline','history','evidence','records','spec','policies']
}
const json=value=>JSON.stringify(value,null,2)+'\n'
export function deliveryPackage(app){
  const {host,inputs,candidate:c,previous,choices,source,original,api,current,rendered,storySlides,hasStory,conflicted,select,data}=app
  const file=current(),title=stem(file),az=!!c,approved=c?.state==='approved'
  const spec=inputs?.companion,policies=inputs?.policies||[],evidence=inputs?.evidence
  const options=[
    ['diagram','Diagram','SVG · Full canvas, including visible notes'],
    ['overview','Executive summary','Markdown · Outcome, design targets and agreed decisions'],
    ['summary','Design summary','Markdown · Includes owners, decisions and references'],
    ['slides','Presentation','Offline HTML · Audience captions and references',hasStory()],
    ['recap','Workshop recap','Markdown · Public outcome and discussion',az],
    ['source','Editable source',(az?'AzWeave':'D2')+' · Presenter notes removed. Review source comments before sharing.'],
    ['records','Decision and question log','JSON · Includes answers, owners and rationale',az],
    ['spec','Requirements companion','JSON · Current working copy',!!spec],
    ['policies','Policy packs','JSON · Selected organization policies',!!policies.length],
    ['contract','Implementation contract','JSON · Rechecked at package preparation',!!spec],
    ['kit','Spec Kit planning files','Context, acceptance checklist and mapping',!!spec],
    ['baseline',approved?'Approved baseline':'Review candidate','JSON · Design, checks and approval state',az],
    ['history','Change history','JSON · Comparison with the verified predecessor',!!c?.diff],
    ['evidence','Evidence bundle','JSON · Original user-supplied measurements',!!evidence]
  ]
  const available=new Set(options.filter(o=>o[3]!==false).map(o=>o[0]))
  const heading=add(host,'div','deliverySub')
  add(heading,'h3','','Who is this for?')
  const segment=add(host,'div','deliveryAudience')
  const columns=add(host,'div','deliveryGrid')
  const left=add(columns,'section','deliveryCard'),right=add(columns,'section','deliveryCard packagePreview')
  let epoch=0
  function pick(audience,restore=false){
    if(!restore||!choices.selected)choices.selected=new Set(defaults[audience].filter(k=>available.has(k)))
    choices.audience=audience
    for(const b of segment.children)b.setAttribute('aria-pressed',String(b.dataset.audience===audience))
    left.replaceChildren()
    add(left,'h3','','Included files')
    if(!spec&&az&&audience!=='Customer')button(left,'Select requirements to unlock contracts',()=>app.openView('requirements'),'ListChecks','textButton')
    if(!hasStory()&&audience==='Customer')add(left,'p','','Save a story in Present to include slides.')
    for(const [id,label,detail] of options){
      if(!available.has(id))continue
      const row=add(left,'label','fileOption')
      const box=add(row,'input')
      box.type='checkbox';box.checked=choices.selected.has(id)
      box.setAttribute('aria-label',label)
      const note=add(row,'span')
      add(note,'strong','',label)
      add(note,'small','',detail)
      box.onchange=()=>{
        if(box.checked)choices.selected.add(id)
        else choices.selected.delete(id)
        if(id==='kit'&&box.checked)choices.selected.add('contract')
        if(id==='contract'&&!box.checked)choices.selected.delete('kit')
        if(id==='contract'||id==='kit')pick(audience,true)
        else reset()
      }
    }
    reset()
  }
  for(const label of Object.keys(defaults)){
    if(!az&&!['Customer','Architect'].includes(label))continue
    button(segment,label,()=>pick(label)).dataset.audience=label
  }
  const version=az?(approved?'approved':'draft'):'unreviewed'
  function reset(){
    epoch++
    right.replaceChildren()
    const selected=[...choices.selected].filter(k=>available.has(k))
    add(right,'h3','',version==='approved'?'Approved baseline':az?'Draft package':'Diagram package')
    add(right,'p','',approved?'Approval applies to the reviewed design. Check every file before sharing.':az?'For review only. This package does not authorize implementation.':'The D2 diagram has no approval record.')
    if(c?.blockers.length)button(right,c.blockers.length+' approval blocker'+(c.blockers.length===1?'':'s')+' · View readiness',()=>select('ready'),null,'textButton')
    const build=button(right,'Preview package',()=>generate(selected),'PackageCheck','primary')
    build.disabled=!selected.length
    if(!selected.length)add(right,'p','','Choose at least one file.')
    add(right,'p','fine','A version manifest accompanies every ZIP. Nothing is sent automatically.')
  }
  async function generate(keys){
    const token=++epoch,has=k=>keys.includes(k),asOf=new Date().toISOString()
    const fresh=()=>token===epoch&&host.isConnected&&file===current()&&original===source()&&!conflicted()&&app.ideas.open
    const files=new Map(),put=(path,text)=>files.set(path,text)
    const warnings=[]
    const check=async()=>{
      const disk=await api('read',{name:file})
      if(disk.revision!==app.revision()||disk.text!==original)throw Error(`Wait for ${words.saved} or resolve the latest changes, then reopen Deliver.`)
      if(!fresh())throw Error('The design changed. Reopen Deliver and prepare a new package.')
      if(!approved)return
      if(new Date().toISOString()<c.approval.approvedAt)throw Error('The approval time is in the future. Check the evaluation and approval times.')
      const now={...inputs,evaluatedAt:new Date().toISOString()}
      const verified=verifyBaseline(c,now)
      if(!verified.valid||!verified.designMatches||!verified.sourceMatches||verified.evidence?.expired.length||prepareBaseline(now,previous).blockers.length)
        throw Error('Approval or evidence is no longer current. Evaluate the design again.')
    }
    function fail(e){
      if(token!==epoch||!host.isConnected)return
      reset()
      add(right,'p','error',e.message)
    }
    try{
      right.replaceChildren()
      add(right,'p','','Preparing files locally…')
      await check()
      if(has('diagram'))put('diagram.svg',rendered())
      if(has('overview')){
        const safe=value=>String(value).replace(/\s+/g,' ').replace(/[<>&]/g,ch=>({'<':'&lt;','>':'&gt;','&':'&amp;'}[ch])).replace(/([*_`[\]\\])/g,'\\$1')
        const report=['# '+safe(title),version.toUpperCase()+' · '+asOf.slice(0,10)]
        const goal=az&&outcome(original)
        const first=hasStory()&&readStory(original)[0]
        if(goal||first?.caption)report.push(safe(goal||first.caption))
        const services=[...new Set(data.nodes.map(n=>n.service?.title).filter(Boolean))]
        report.push('## Architecture',data.nodes.length+' shapes and '+data.flows.length+' connections in the base diagram.')
        if(services.length)report.push(services.map(safe).join(' · '))
        if(az){
          const targets=Object.entries(data.model.requirements||{})
          if(targets.length){
            report.push('## Design targets',targetNotice(approved),targets.map(([k,v])=>'- '+safe(k)+' · '+safe(v)+(approved?'':' · Provisional')).join('\n'))
          }
          const decisions=(data.model.decisions||[]).filter(d=>d.status==='agreed')
          if(decisions.length)report.push('## Agreed decisions',decisions.map(d=>'- '+safe(d.title)).join('\n'))
          const open=(data.model.questions||[]).filter(q=>q.status==='open')
          report.push('## Review status',open.length+' open questions · '+c.blockers.length+' approval blockers.')
          report.push(approved?'Approval covers the declared design. Deployment requires separate verification.':'Draft for discussion only. Implementation has not been approved.')
        }
        put('executive-summary.md',report.join('\n\n')+'\n')
      }
      if(has('summary')){
        const result=await api('summary',{name:file,text:original,date:asOf.slice(0,10),spec,policies})
        put('design-summary.md',result.markdown)
        warnings.push(...result.warnings)
      }
      if(has('recap'))put('workshop.md',(await api('workshopSummary',{text:original})).markdown)
      if(has('slides'))put('presentation.html',viewer(title,original,rendered(),await storySlides()))
      if(has('source')){
        const copy=withoutPresenterNotes(original)
        if(copy!==original)warnings.push({code:'presenter-notes-removed',message:'Presenter notes removed from the editable copy. The original stays unchanged.'})
        put('architecture.'+(az?'azweave':'d2'),copy)
      }
      if(has('spec'))put('architecture.spec.json',spec)
      if(has('records'))put('records.json',json({questions:data.model.questions||[],decisions:data.model.decisions||[]}))
      if(has('evidence'))put('evidence.json',evidence)
      if(has('policies'))policies.forEach((p,i)=>put('policies/pack-'+(i+1)+'.json',p))
      if(has('baseline'))put(approved?'approved.baseline.json':'draft.candidate.json',baselineText(c))
      if(has('history'))put('history.json',json({predecessor:c.predecessor,changes:c.diff}))
      if(has('contract')||has('kit')){
        const contract=await api('buildContract',{snapshot:{source:original,companion:spec,policies,evidence,baseline:approved?c:undefined},state:version,asOf})
        const verified=verifyContract(contract)
        if(verified.manifest.state!==version)throw Error('Unexpected contract state.')
        put('implementation.contract.json',json(contract))
        if(has('kit'))for(const entry of prepareSpecKitContext(contract).entries)put('spec-kit/'+entry.path,entry.text)
      }
      await check()
      if([...files.values()].some(text=>typeof text!=='string'))throw Error('Rendering is incomplete. Reopen Deliver when the diagram is ready.')
      const manifest={schemaVersion:1,diagram:file,audience:choices.audience,state:version,preparedAt:asOf,
        baselineDigest:c?.baselineDigest,designDigest:c?.designDigest,blockers:c?.blockers.map(b=>({code:b.code,id:b.id})),
        openQuestions:data.model?.questions?.filter(q=>q.status==='open').length,warnings,
        files:[...files].map(([path,text])=>({path,sha256:sha256(text)}))}
      const manifestText=json(manifest)
      const filename=title+'-'+choices.audience.toLowerCase()+'-'+version+'-'+sha256(manifestText).slice(0,12)+'.zip'
      put('manifest.json',manifestText)
      right.replaceChildren()
      add(right,'h3','',files.size+' files · '+version)
      add(right,'p','',filename)
      for(const w of warnings)add(right,'p','fine',w.message||w)
      for(const [path,text] of files){
        const detail=add(right,'details','packageFile')
        add(detail,'summary','',path)
        detail.ontoggle=()=>{
          if(!detail.open||detail.children.length>1)return
          if(path.endsWith('.svg')){
            const img=add(detail,'img');img.alt='Diagram preview';img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(text)
          }else if(path.endsWith('.html')){
            const frame=add(detail,'iframe');frame.title='Presentation preview';frame.setAttribute('sandbox','');frame.srcdoc=text
          }else add(detail,'pre','',text)
        }
      }
      const ack=add(right,'label','fileOption')
      const checkbox=add(ack,'input');checkbox.type='checkbox'
      add(ack,'span','','I reviewed these files for the intended audience.')
      const download=button(right,'Download ZIP',async()=>{
        try{
          if(!checkbox.checked)return
          await check()
          if(!checkbox.checked)return
          const bytes=zipSync(Object.fromEntries([...files].map(([path,text])=>[path,strToU8(text)])),{level:4})
          const a=document.createElement('a')
          a.download=filename
          a.href=URL.createObjectURL(new Blob([bytes],{type:'application/zip'}))
          a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
        }catch(e){fail(e)}
      },'Download','primary')
      download.disabled=true
      checkbox.onchange=()=>download.disabled=!checkbox.checked
    }catch(e){fail(e)}
  }
  pick(choices.audience||'Customer',true)
  return pick
}
