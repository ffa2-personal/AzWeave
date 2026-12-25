import {createElement,ArrowUpRight,ChevronRight,CircleHelp,CheckCircle2,ArrowLeft,ArrowRight,ArrowLeftRight,Columns2,Minus,
  MoveRight,FileCode,Plus,Pencil,LocateFixed,Box,BookOpen,FileText,Network,Download,PanelRight,
  ClipboardCheck,ListChecks,PackageCheck,Ellipsis,Search,Trash2,Settings,Blocks,Link,FolderOpen,Plug,Scan,Play,
  CircleDashed,CircleMinus,CircleX,History} from 'lucide'
import {endpoints} from '../core/visibility.mjs'

export const $=s=>document.querySelector(s)
// Different scopes often reuse labels such as "API service". Show the
// scoped ID with those labels wherever a connection names its endpoints.
export function nodeNames(nodes){
  const counts=new Map()
  for(const {label,viewTitle} of nodes.values()){
    const name=viewTitle||label
    counts.set(name,(counts.get(name)||0)+1)
  }
  return id=>{
    const label=nodes.get(id)?.viewTitle||nodes.get(id)?.label
    return label&&counts.get(label)>1&&label!==id?`${label} (${id})`:label||id
  }
}
export function connectionLabel(edge,name=id=>id){
  const [from,to]=endpoints(edge)
  const left=edge.srcArrow!=='none',right=edge.dstArrow!=='none'
  const symbol=left&&right?'↔':left||right?'→':'—'
  return `${name(from)} ${symbol} ${name(to)}`
}
const icons={ArrowUpRight,ChevronRight,CircleHelp,CheckCircle2,ArrowLeft,ArrowRight,ArrowLeftRight,Columns2,Minus,MoveRight,
  FileCode,Plus,Pencil,LocateFixed,Box,BookOpen,FileText,Network,Download,PanelRight,
  ClipboardCheck,ListChecks,PackageCheck,Ellipsis,Search,Trash2,Settings,Blocks,Link,FolderOpen,Plug,Scan,Play,CircleDashed,CircleMinus,CircleX,History}
// Each status has its own shape, so it can be told apart without color.
export const statusIcon=status=>({agreed:'CheckCircle2',answered:'CheckCircle2',proposed:'CircleDashed',rejected:'CircleX',
  superseded:'History',dropped:'CircleMinus',open:'CircleHelp'})[status]||'FileText'

export function add(parent,tag,cls='',text){
  const el=document.createElement(tag)
  if(cls)el.className=cls
  if(cls==='error')el.setAttribute('role','alert')
  if(text!=null)el.textContent=text
  parent.append(el)
  return el
}
export function icon(parent,name){
  const el=createElement(icons[name],{'aria-hidden':'true',class:'lucide'})
  el.classList.add('lucide-'+name.replaceAll(/[A-Z]/g,c=>'-'+c.toLowerCase()).slice(1))
  parent.append(el)
  return el
}
export function button(parent,label,run,ic,cls=''){
  const el=add(parent,'button',cls)
  el.type='button'
  if(ic)icon(el,ic)
  if(label)add(el,'span','',label)
  el.onclick=run
  return el
}
export function tool(parent,label,run,ic){
  const el=button(parent,'',run,ic,'iconButton')
  el.title=label
  el.setAttribute('aria-label',label)
  return el
}
export function link(parent,label,sub,run,ic='ChevronRight'){
  const el=button(parent,label,run,ic,'studioLink')
  if(sub)add(el.querySelector('span'),'small','',sub)
  icon(el,'ChevronRight')
  return el
}
export function section(parent,title){
  const piece=add(parent,'div','piece')
  add(piece,'div','eyebrow',title)
  return piece
}
// Enter in a one-line field submits its dialog. Text areas use Ctrl+Enter, so
// plain Enter stays a line break.
export function submitOnEnter(panel,button){
  panel.addEventListener('keydown',e=>{
    if(e.key!=='Enter'||e.isComposing||e.repeat||e.shiftKey||e.altKey)return
    const line=e.target.matches('input:not([type=checkbox])'),chord=e.ctrlKey||e.metaKey
    if(!line&&!(chord&&e.target.matches('textarea')))return
    e.preventDefault()
    button.click()
  })
}
export function input(parent,label,value='',tag='input'){
  const row=add(parent,'label','studioField')
  add(row,'span','',label)
  const el=add(row,tag)
  el.setAttribute('aria-label',label)
  el.value=value
  return el
}
