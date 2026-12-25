import {sourceFormat,isAzWeave,stem} from '../core/formats.mjs'
import {maxSpecSource} from '../core/architecture-spec.mjs'
import {buildD2} from './d2-view.js'
import {styleCards} from './studio-inspector.js'

// Review → Compare. The open diagram is A and a second file from the library is
// B. Compiled and compared on the local server by the module the MCP tool uses;
// nothing is written, and B's choice is kept in memory for this diagram only.
export function setupAlternatives({api,cards,list,add,card,action,explain,message}){
  let state={}
  async function picture(box,text,format,title,live){
    const frame=add(box,'div','Drawing…')
    frame.className='alternativeFrame'
    try{
      const result=await api('thumbnail',{text,sourceFormat:format})
      if(!live())return
      const svg=buildD2(result)
      if(cards())styleCards(svg)
      const image=new Image()
      image.alt='Drawing of '+title
      image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg))
      frame.replaceChildren(image)
    }catch(e){if(live())frame.textContent='No drawing: '+e.message}
  }
  function findings(side,title,items,empty){
    add(list,'h3',`${title} (${items.length})`).dataset.alternatives=side
    if(!items.length)add(list,'p',empty).className='fine'
    for(const f of items){
      const box=card(`${f.pillar} · ${f.title}`,f.inB?'':f.question)
      box.dataset.side=side
      box.dataset.finding=f.id
      const facts=(prefix,{evidence,ids})=>{add(box,'p',`${prefix}${evidence} ${ids.join(', ')}`).className='fine'}
      if(f.inB){
        const same=f.question===f.inB.question
        add(box,'p',same?f.question:`A: ${f.question}`)
        facts('A: ',f)
        if(!same)add(box,'p',`B: ${f.inB.question}`)
        facts('B: ',f.inB)
      }else facts('',f)
      explain(box,f)
    }
  }
  function results({diff,onlyA,onlyB,shared,companions,diagnostics,warnings,compileWarnings,scope},names){
    for(const {code,message} of warnings){
      const box=card(code==='graph-only'?'Diagram comparison only':'Check before comparing',message)
      box.dataset.warning=code
    }
    for(const d of diagnostics)card(`Companion ${d.side.toUpperCase()}${d.pointer&&' · '+d.pointer}`,d.message).dataset.diagnostic=d.code
    for(const w of compileWarnings)card(`${w.side.toUpperCase()} · ${w.id||w.code||'Diagram'}`,w.message)
    const box=card('What differs',diff.summary.length?'':'No architecture differences.')
    box.dataset.differences=diff.summary.length
    if(diff.summary.length){
      const lines=add(box,'ul','')
      for(const line of diff.summary)add(lines,'li',line)
    }
    if(companions?.comparison?.differs.length){
      const box=card('Requirements that differ')
      for(const {id,field,a,b} of companions.comparison.differs){
        const row=add(box,'p',`${id} · ${field}\nA: ${a??'not set'}\nB: ${b??'not set'}`)
        row.dataset.requirementDiffers=id
      }
    }
    findings('a',`Only in A · ${names[0]}`,onlyA,'No question applies to A alone.')
    findings('b',`Only in B · ${names[1]}`,onlyB,'No question applies to B alone.')
    findings('both','Both',shared,'No question applies to both.')
    message(scope)
  }
  return async function show({file,source,companion,isCurrent}){
    if(state.file!==file)state={file}
    message('Reading the library…')
    const files=(await api('list')).filter(name=>name!==file)
    if(!isCurrent())return
    if(!files.includes(state.other)){state.other='';state.spec=null}
    const setup=card('Compare with another design','The open diagram is A. Choose a saved diagram as B. Nothing is changed or scored.')
    setup.dataset.alternativeSetup=''
    if(!files.length){
      message('')
      return add(setup,'p','Save the alternative as a second diagram first, such as Orders API (Container Apps).')
    }
    const row=add(setup,'label','Alternative B')
    const select=add(row,'select','')
    select.setAttribute('aria-label','Alternative B')
    select.add(new Option('Choose a diagram',''))
    for(const name of files)select.add(new Option(name,name))
    select.value=state.other
    const note=add(setup,'p','')
    note.className='fine'
    const picker=add(setup,'input','')
    picker.type='file';picker.accept='.json';picker.hidden=true
    const choose=action(setup,'Select companion for B',()=>picker.click())
    const remove=action(setup,'Remove companion for B',()=>{state.spec=null;choose.focus();return run()})
    let turn=0
    async function run(){
      const mine=++turn,live=()=>mine===turn&&isCurrent()
      while(setup.nextSibling)setup.nextSibling.remove()
      const other=state.other,az=isAzWeave(other)
      choose.hidden=!az
      remove.hidden=!az||!state.spec
      note.hidden=!other
      // Requirements are compared only between two .azweave designs.
      const both=az&&isAzWeave(file)
      if(!both){choose.hidden=remove.hidden=true}
      note.textContent=both?`Companion A: ${companion?.name??'none, select one in Requirements'} · Companion B: ${state.spec?.name??'none'}`:
        'Requirements are compared only between two .azweave diagrams.'
      if(!other)return message('')
      message('Comparing the two designs…')
      try{
        const {text}=await api('read',{name:other})
        if(!live())return
        const sides=[{text:source,format:sourceFormat(file)},{text,format:sourceFormat(other)}]
        if(both&&companion)sides[0].spec=companion.text
        if(both&&state.spec)sides[1].spec=state.spec.text
        const result=await api('alternatives',{a:sides[0],b:sides[1]})
        if(!live())return
        const names=[stem(file),stem(other)],pair=add(list,'div','')
        pair.className='alternativePair'
        for(const [i,side] of sides.entries()){
          const column=add(pair,'div','')
          add(column,'b',`${i?'B':'A'} · ${names[i]}`)
          picture(column,side.text,side.format,names[i],live)
        }
        results(result,names)
      }catch(e){if(live())message(e.message,true)}
    }
    select.onchange=()=>{
      state.other=select.value
      state.spec=null
      run()
    }
    picker.onchange=async()=>{
      const [chosen]=picker.files,other=state.other
      picker.value=''
      if(!chosen)return
      try{
        if(chosen.size>maxSpecSource)throw Error('The companion is too large.')
        const text=await chosen.text()
        if(!isCurrent()||state.other!==other)return
        state.spec={name:chosen.name,text}
        await run()
      }catch(e){if(isCurrent())message(e.message,true)}
    }
    await run()
  }
}
