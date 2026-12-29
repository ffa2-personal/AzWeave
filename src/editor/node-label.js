import {labelLiteral,languages,nodeLabel} from '../core/node-label.mjs'
import {buildD2} from './d2-view.js'
import {$,add,button,input} from './studio-controls.js'

export function editLabel(node,{dialog,api,source,current,commit,create}){
  const original=source(),file=current(),initial=create||nodeLabel(node)
  const panel=dialog(create?'Insert '+create.title:'Edit label'),popup=$('#studioDialog')
  const form=add(panel,'div','labelEditor')
  const controls=add(form,'div','labelOptions')
  const format=input(controls,'Label format','','select')
  for(const [id,title] of [['text','Text'],['markdown','Markdown'],['code','Code']])format.add(new Option(title,id))
  format.value=initial.format
  if(create)controls.firstChild.hidden=true
  const language=input(controls,'Code language','','select')
  for(const tag of languages)language.add(new Option(tag==='golang'?'Go':tag,tag))
  if(initial.format==='code'&&languages.includes(initial.language))language.value=initial.language
  const toolbar=add(form,'div','labelToolbar')
  const content=input(form,'Label content',initial.content,'textarea')
  content.maxLength=32768
  const hint=add(form,'small','','')
  const preview=add(form,'div','labelPreview')
  preview.tabIndex=0
  preview.setAttribute('role','region')
  preview.setAttribute('aria-label','Label preview')
  const error=add(form,'div','error')
  error.setAttribute('role','alert')
  const actions=add(form,'div','labelActions')
  const clear=button(actions,'Clear label',()=>{
    format.value='text'
    content.value=''
    refresh()
    content.focus()
  },'Trash2','textButton')
  button(actions,'Cancel',()=>popup.close(),null,'outline')
  if(create)clear.hidden=true
  const save=button(actions,create?'Insert block':'Save label',apply,null,'primary')
  function value(){
    return {id:node.id,format:format.value,content:content.value,
      language:format.value==='code'?language.value:undefined}
  }
  for(const [title,left,right] of [['Heading','## ',''],['Bold','**','**'],['Italic','*','*'],['List','- ',''],['Inline code','\x60','\x60']]){
    button(toolbar,title,()=>{
      const start=content.selectionStart,end=content.selectionEnd
      const selection=content.value.slice(start,end)||'text'
      content.setRangeText(left+selection+right,start,end)
      content.focus()
      content.setSelectionRange(start+left.length,start+left.length+selection.length)
      refresh()
    },null,'outline')
  }
  let timer,version=0
  function refresh(){
    const label=value(),token=++version
    clearTimeout(timer)
    error.textContent=''
    toolbar.hidden=label.format!=='markdown'
    language.parentElement.hidden=label.format!=='code'
    content.spellcheck=label.format!=='code'
    hint.textContent=label.format==='code'?'Code is displayed only. Ctrl+Enter to save.':'Ctrl+Enter to save.'
    if(!label.content){preview.textContent='No visible label';return}
    // Keep the last drawing until the next one is ready, so typing never blanks it.
    if(!preview.hasChildNodes())preview.textContent='Rendering preview…'
    timer=setTimeout(async()=>{
      if(!form.isConnected||!popup.open)return
      try{
        // Render one isolated label through the normal local SVG sanitizer.
        const result=await api('d2',{sourceFormat:'d2',text:'# @layout elk\nsample: '+labelLiteral(label)})
        if(token!==version)return
        const svg=buildD2(result)
        svg.setAttribute('aria-label','Rendered label')
        // Real size, so a long note scrolls instead of shrinking.
        const {width,height}=svg.viewBox.baseVal
        svg.setAttribute('width',width)
        svg.setAttribute('height',height)
        const {scrollTop,scrollLeft}=preview
        const typingAtEnd=content.selectionStart===content.value.length
        preview.replaceChildren(svg)
        preview.scrollTo(scrollLeft,typingAtEnd?preview.scrollHeight:scrollTop)
      }catch(e){if(token===version)preview.textContent=e.message}
    },220)
  }
  async function apply(){
    if(save.disabled)return
    const label=value()
    const fields=[save,clear,format,language,content,...toolbar.querySelectorAll('button')]
    for(const field of fields)field.disabled=true
    try{
      const {text}=create?await create.preview(label):await api('d2',{text:original,check:true,previewLayout:'elk',nodeLabel:label})
      if(!popup.open||!form.isConnected)return
      if(file!==current()||source()!==original)throw Error('The diagram changed. Reopen the label and try again.')
      if(typeof text!=='string')throw Error('Restart the AzWeave server to enable label editing.')
      commit(text)
      popup.close()
    }catch(e){error.textContent=e.message}
    finally{for(const field of fields)field.disabled=false}
  }
  popup.addEventListener('close',()=>{clearTimeout(timer);version++},{once:true})
  content.onkeydown=e=>{
    if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();apply()}
  }
  format.onchange=language.onchange=content.oninput=refresh
  refresh()
  content.focus()
  content.select()
}
