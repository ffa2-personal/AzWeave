import DOMPurify from 'dompurify'
import {d2Icon} from '../core/azure.js'
import {append,layoutOf,pin,pins,snippets,unique,unpin} from '../core/d2-source.mjs'
import {route} from '../core/routing.mjs'

const $=s=>document.querySelector(s)
const safeId=/^[A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)*$/
const encode=id=>btoa(String.fromCharCode(...new TextEncoder().encode(id.replaceAll('&','&amp;').replaceAll('>','&gt;').replaceAll('<','&lt;'))))
export function portableD2(code){
  return code.replace(/(\bicon:\s*)(["']?)([\w-]+:[\w-]+)\2/g,(all,prefix,quote,id)=>{
    const item=d2Icon(id)
    return item?`${prefix}"${item.src}"`:all
  })
}

export function buildD2(result){
  const xml=new DOMParser().parseFromString(result.svg,'image/svg+xml')
  const root=xml.documentElement
  if(root.localName!=='svg')throw Error('Invalid D2 SVG output.')
  for(const image of root.querySelectorAll('image')){
    const code=image.getAttribute('href')
    const item=d2Icon(code)
    if(item){
      image.setAttribute('href',item.src)
      image.setAttribute('aria-label',item.title)
    }else if(!/^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,/i.test(code)){
      result.warnings.push(`Offline icon unavailable: ${code?.slice(0,70)}`)
      image.remove()
    }
  }
  DOMPurify.sanitize(root,{IN_PLACE:true,USE_PROFILES:{svg:true,svgFilters:true},FORBID_TAGS:['foreignObject','animate','set']})
  for(const link of root.querySelectorAll('a')){
    const url=link.getAttribute('href')||link.getAttribute('xlink:href')
    link.removeAttribute('xlink:href')
    if(/^https?:\/\//i.test(url)){
      link.setAttribute('href',url)
      link.setAttribute('target','_blank')
      link.setAttribute('rel','noopener noreferrer')
    }else link.removeAttribute('href')
  }
  const svg=document.adoptNode(root)
  const groups=new Map([...svg.querySelectorAll('g[class]')].map(g=>[g.classList[0],g]))
  const nodes=new Map()
  for(const shape of result.shapes){
    const g=groups.get(encode(shape.id))
    if(!g)continue
    g.dataset.id=shape.id
    g.dataset.editable=String(safeId.test(shape.id)&&!shape.language&&shape.type!=='sql-table')
    g.classList.add(shape.group?'cluster':'node')
    if(shape.group)g.querySelector('text')?.classList.add('cluster-label')
    g.d2Shape=shape
    nodes.set(shape.id,shape)
  }
  svg.d2={nodes,edges:result.edges.map(e=>({...e,group:groups.get(encode(e.id))})),world:svg.querySelector('.d2-svg')||svg}
  svg.d2.fragments=result.fragments
  svg.d2.sequence=result.sequence
  svg.d2.boards=new Map((result.boards||[]).map(({key,title,kind,svg})=>[
    key,{title,kind,root:buildD2({svg,shapes:[],edges:[],warnings:result.warnings})}
  ]))
  return svg
}
export function d2Positions(svg){
  return Object.fromEntries([...svg.d2.nodes.values()].filter(s=>!s.group).map(s=>[s.id,[s.pos.x,s.pos.y]]))
}
export function d2Connectors(svg,ids){
  const {nodes,edges}=svg.d2
  const updates=[],restores=[]
  for(const {src,dst,group,id} of edges){
    if(!group||!nodes.has(src)||!nodes.has(dst))continue
    const line=group.querySelector('path.connection')
    if(!line)continue
    const original=group.cloneNode(true)
    restores.push(()=>group.replaceChildren(...original.childNodes))
    const labels=[...group.querySelectorAll(':scope > text,:scope > rect,:scope > g')]
    const center=line.getPointAtLength(line.getTotalLength()/2)
    updates.push((dx,dy)=>{
      line.removeAttribute('mask')
      const shifted=key=>{
        const n=nodes.get(key)
        return ids.has(key)?{...n,pos:{x:n.pos.x+dx,y:n.pos.y+dy}}:n
      }
      if(src===dst&&!ids.has(src))return
      if(src===dst)line.setAttribute('transform',`translate(${dx},${dy})`)
      else line.setAttribute('d','M'+route(shifted(src),shifted(dst),[...nodes.keys()].map(shifted),svg.ports.get(id)).map(p=>`${p.x},${p.y}`).join('L'))
      const p=src===dst?{x:center.x+dx,y:center.y+dy}:line.getPointAtLength(line.getTotalLength()/2)
      for(const label of labels)label.setAttribute('transform',`translate(${p.x-center.x},${p.y-center.y})`)
    })
  }
  return {move:(x,y)=>updates.forEach(fn=>fn(x,y)),restore:()=>restores.forEach(fn=>fn())}
}
export function setupD2(editor,api,notify){
  const source=()=>editor.state.doc.toString()
  function replace(text){
    $('#codeTab').click()
    editor.dispatch({changes:{from:0,to:editor.state.doc.length,insert:text},selection:{anchor:text.length},scrollIntoView:true})
  }
  const select=$('#d2Insert')
  for(const key of Object.keys(snippets))select.add(new Option(key,key))
  select.onchange=()=>{
    if(!select.value)return
    const code=source(),id=unique(code,select.value.split(' ')[0].toLowerCase())
    replace(append(code,'\n'+snippets[select.value].replaceAll('$id',id)))
    select.value=''
    editor.focus()
  }
  $('#d2Format').onclick=async()=>{
    const text=source()
    try{
      const result=await api('d2',{text,format:true})
      if(source()===text&&result.text!==text)replace(result.text)
    }catch(e){notify(e.message)}
  }
  $('#d2Layout').onchange=e=>{
    const code=unpin(source()).replace(/^# @layout (tala|elk|dagre)[ \t]*\r?\n?/m,'')
    replace(`# @layout ${e.target.value}\n`+code)
  }
  return {
    async render(text){
      const result=await api('d2',{text})
      result.warnings=[]
      const element=buildD2(result)
      return {element,layout:'D2 · '+(Object.keys(pins(text)).length?'Manual':layoutOf(text).toUpperCase()),engine:'d2',warnings:result.warnings}
    },
    icon({id,selected,title,icon}){
      const code=source()
      const line=selected?`${id}.icon: "${icon}"`:`${id}: ${JSON.stringify(title)} {icon: "${icon}"}`
      const svg=$('#drawing svg')
      const next=append(code,line)
      replace(selected&&svg?.d2&&$('#preview').classList.contains('editing')?pin(next,d2Positions(svg)):next)
    }
  }
}
