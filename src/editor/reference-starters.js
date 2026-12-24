import {referenceArchitecture} from '../core/reference-architectures.mjs'
import {add} from './studio-controls.js'
import {goals} from '../core/azweave.mjs'
import aksBaseline from '../../knowledge/reference-architectures/aks-baseline.azweave'
import appServiceBaseline from '../../knowledge/reference-architectures/app-service-baseline.azweave'
import fabricMedallionLakehouse from '../../knowledge/reference-architectures/fabric-medallion-lakehouse.azweave'
import foundryChatBaseline from '../../knowledge/reference-architectures/foundry-chat-baseline.azweave'
import hubSpokeNetwork from '../../knowledge/reference-architectures/hub-spoke-network.azweave'

// One import per file in knowledge/reference-architectures; a test compares
// this list with the folder that the MCP server reads.
export const referenceStarters=Object.entries({
  'aks-baseline':aksBaseline,
  'app-service-baseline':appServiceBaseline,
  'fabric-medallion-lakehouse':fabricMedallionLakehouse,
  'foundry-chat-baseline':foundryChatBaseline,
  'hub-spoke-network':hubSpokeNetwork
}).map(([id,text])=>referenceArchitecture(id,text))

export function previewProposal(api,base,create){
  const dialog=document.querySelector('#proposal'),get=s=>dialog.querySelector(s)
  const file=get('input'),notes=get('textarea'),status=get('[role=status]'),result=get('section')
  const save=get('[data-create]'),check=get('[data-preview-proposal]'),cancel=get('[data-cancel]')
  const inputs=get('[data-goals]')
  inputs.replaceChildren()
  let generation=0
  function reset(){
    generation++
    status.textContent=''
    result.hidden=true
    check.disabled=false
    save.disabled=true
  }
  file.value=notes.value=''
  const preview=document.body.classList.contains('v2')
  get('.clarificationChoices')?.remove()
  const choices=add(dialog,'fieldset','clarificationChoices')
  notes.after(choices)
  const retained=new Set()
  const lines=()=>[...new Set(notes.value.split('\n').map(s=>s.trim()).filter(Boolean))]
  function selectLines(){
    const all=lines()
    for(const line of retained)if(!all.includes(line))retained.delete(line)
    choices.replaceChildren()
    choices.hidden=!preview||!all.length
    if(choices.hidden)return
    const legend=add(choices,'legend')
    function tally(){legend.textContent='Save as open questions · '+retained.size+' of '+all.length}
    tally()
    add(choices,'p','','Selected questions appear in Review and Workshop and can appear in customer exports. Unchecked lines stay in this preview only.')
    for(const line of all){
      const row=add(choices,'label')
      const box=add(row,'input');box.type='checkbox';box.checked=retained.has(line)
      add(row,'span','',line)
      box.onchange=()=>{
        if(box.checked)retained.add(line)
        else retained.delete(line)
        reset();tally()
      }
    }
  }
  notes.placeholder=preview?'One clarification per line. Choose below which ones to save.':'Unresolved notes, one per line (optional)'
  notes.oninput=()=>{reset();selectLines()}
  dialog.onclose=reset
  selectLines()
  file.onchange=async()=>{
    reset()
    inputs.replaceChildren()
    const token=generation
    if(!file.files.length)return
    check.disabled=true
    try{
      const doc=JSON.parse(await file.files[0].text())
      if(token!==generation)return
      for(const key of goals.filter(k=>doc.requirements?.some(r=>r?.goalRef===k))){
        const label=document.createElement('label'),field=document.createElement('input')
        field.name=key
        field.placeholder='Enter the agreed value'
        field.oninput=reset
        label.append('Goal · '+key,field)
        inputs.append(label)
      }
    }catch{status.textContent='Choose a valid v1 JSON companion.'}
    finally{if(token===generation)check.disabled=false}
  }
  cancel.onclick=()=>dialog.close()
  dialog.oncancel=e=>{if(cancel.disabled)e.preventDefault()}
  check.onclick=async()=>{
    reset()
    if(!file.files.length)return void(status.textContent='Choose a requirements companion first.')
    const token=generation
    check.disabled=true
    status.textContent='Checking targets, review questions and layout…'
    try{
      const targets=Object.fromEntries([...inputs.querySelectorAll('input')].map(el=>[el.name,el.value.trim()]))
      const p=await api('proposal',{spec:await file.files[0].text(),goals:targets,clarifications:lines(),retainClarifications:[...retained]})
      if(token!==generation)return
      if(retained.size!==p.retained?.length&&retained.size)throw Error('Restart Studio to save selected questions.')
      status.textContent=p.canCreate?'Checked draft · '+base+'.azweave':p.errors.join('\n')
      get('[data-report]').textContent=[
        ...p.shapeIds,...p.edgeIds,...p.assumptions,...p.clarifications.map(c=>!preview?'Clarify · '+c:(p.retained?.some(q=>q.text===c)?'Open question · ':'Preview only · ')+c),
        ...p.requirements.map(r=>(r.traced?'Traced':'Open')+' · '+r.id+' · '+r.statement+'\n'+r.targets.join(', ')+' · '+r.rationale),
        ...(p.checks?.results||[]).map(c=>c.id+' · '+c.outcome),
        ...p.warnings.map(w=>w.message),...p.issues.map(i=>i.message),...p.findings.map(f=>f.question)
      ].join('\n')
      const json=JSON.stringify(p.companion,null,2)
      get('details pre').textContent=p.text
      get('details:last-of-type pre').textContent=json
      result.hidden=false
      save.disabled=!p.canCreate
      get('[data-companion]').onclick=()=>{
        const a=document.createElement('a')
        a.href=URL.createObjectURL(new Blob([json],{type:'application/json'}))
        a.download=base+'.spec.json'
        a.click()
        setTimeout(()=>URL.revokeObjectURL(a.href),1000)
      }
      save.onclick=async()=>{
        if(token!==generation||!p.canCreate)return
        save.disabled=cancel.disabled=check.disabled=file.disabled=notes.disabled=true
        inputs.inert=choices.inert=true
        try{await create(p.text,json);dialog.close()}
        catch(e){status.textContent=e.message}
        finally{inputs.inert=choices.inert=save.disabled=cancel.disabled=check.disabled=file.disabled=notes.disabled=false}
      }
    }catch(e){if(token===generation)status.textContent=e.message}
    finally{if(token===generation)check.disabled=false}
  }
  reset()
  dialog.showModal()
}
