import DOMPurify from 'dompurify'
import {d2Icon} from '../core/azure.js'
import {append,layoutOf,pin,pins,setRouting,snippets,unique,unpin} from '../core/d2-source.mjs'
import {route} from '../core/routing.mjs'
import {rerouted} from '../core/connector-router.mjs'
import {serviceProperty} from '../intelligence/services.mjs'
import {layoutSignature} from '../core/layout-options.mjs'
import {isolateHistory} from '@codemirror/commands'

const $=s=>document.querySelector(s)
const safeId=/^[A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)*$/
// D2 escapes the full scoped ID before base64 encoding its SVG class.
const entities={'&':'&amp;','>':'&gt;','<':'&lt;','"':'&#34;',"'":'&#39;'}
const encode=id=>btoa(String.fromCharCode(...new TextEncoder().encode(id.replace(/[&><"']/g,c=>entities[c]))))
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
  svg.d2.routing=result.routing
  svg.d2.model=result.model
  svg.d2.compiledD2=result.compiledD2
  svg.d2.sequence=result.sequence
  svg.d2.boards=new Map((result.boards||[]).map(({key,title,kind,svg,unrouted})=>[
    key,{title,kind,unrouted,root:buildD2({svg,shapes:[],edges:[],warnings:result.warnings})}
  ]))
  return svg
}
export function d2Positions(svg){
  return Object.fromEntries([...svg.d2.nodes.values()].filter(s=>!s.group).map(s=>[s.id,[s.pos.x,s.pos.y]]))
}
export function d2Connectors(svg,ids){
  const {nodes,edges,routing}=svg.d2
  const updates=[],restores=[]
  // D2 draws lines that leave a box together as one shape and hides each
  // line under it. Once one of them moves, each is shown as its own again.
  const shafts=new Set()
  const apart=line=>{
    const shaft=line.closest('g[mask]')?.querySelector(':scope > .shared-shaft')
    if(!shaft||shafts.has(shaft))return
    shafts.add(shaft)
    const hidden=[...shaft.parentElement.querySelectorAll(':scope > g > path.connection[stroke-opacity="0"]')]
    updates.unshift(()=>{
      if(shaft.getAttribute('display')==='none')return
      shaft.setAttribute('display','none')
      for(const path of hidden)path.removeAttribute('stroke-opacity')
    })
    restores.push(()=>{
      shaft.removeAttribute('display')
      for(const path of hidden)path.setAttribute('stroke-opacity','0')
    })
  }
  // With the clear router, the lines attached to a moving box are routed
  // again around the paths every other line keeps. Release routes them all.
  const attached=new Map(),routed=new Map((routing?.edges||[]).map(e=>[e.id,e]))
  for(const {src,dst,group,id} of routing?.boxes.length?edges:[]){
    const line=group?.querySelector('path.connection'),known=routed.get(id)
    // A connector the router left alone moves as it did before the router.
    if((!ids.has(src)&&!ids.has(dst))||!line||!known?.route)continue
    const labels=known.box?[...group.querySelectorAll(':scope > text,:scope > rect,:scope > g')]:[]
    apart(line)
    attached.set(id,{line,labels,initial:labels.map(el=>el.getAttribute('transform')||''),box:known.box})
    for(const el of [line,...labels])for(const key of el===line?['mask','d']:['transform']){
      const value=el.getAttribute(key)
      restores.push(()=>value===null?el.removeAttribute(key):el.setAttribute(key,value))
    }
  }
  if(attached.size)updates.push((dx,dy)=>{
    const routes=rerouted(routing,ids,dx,dy,svg.ports,new Set(attached.keys()))
    for(const [id,{line,labels,initial,box}] of attached){
      const found=routes.get(id)
      if(!found)continue
      line.removeAttribute('mask')
      line.setAttribute('d','M'+found.points.map(p=>`${p.x},${p.y}`).join('L'))
      const to=found.caption
      if(to)labels.forEach((label,i)=>label.setAttribute('transform',
        `translate(${to.x+to.width/2-box.x-box.width/2},${to.y+to.height/2-box.y-box.height/2}) ${initial[i]}`))
    }
  })
  for(const {src,dst,group,id} of edges){
    if(attached.has(id))continue
    if(!ids.has(src)&&!ids.has(dst))continue
    if(!group||!nodes.has(src)||!nodes.has(dst))continue
    const line=group.querySelector('path.connection')
    if(!line)continue
    apart(line)
    const labels=[...group.querySelectorAll(':scope > text,:scope > rect,:scope > g')]
    const initial=labels.map(el=>el.getAttribute('transform')||'')
    for(const el of [line,...labels])for(const key of el===line?['mask','d','transform']:['transform']){
      const value=el.getAttribute(key)
      restores.push(()=>value===null?el.removeAttribute(key):el.setAttribute(key,value))
    }
    const center=line.getPointAtLength(line.getTotalLength()/2)
    updates.push((dx,dy)=>{
      line.removeAttribute('mask')
      const shifted=key=>{
        const n=nodes.get(key)
        return ids.has(key)?{...n,pos:{x:n.pos.x+dx,y:n.pos.y+dy}}:n
      }
      if(src===dst)line.setAttribute('transform',`translate(${dx},${dy})`)
      else line.setAttribute('d','M'+route(shifted(src),shifted(dst),routing?[]:[...nodes.keys()].map(shifted),svg.ports.get(id)).map(p=>`${p.x},${p.y}`).join('L'))
      const p=src===dst?{x:center.x+dx,y:center.y+dy}:line.getPointAtLength(line.getTotalLength()/2)
      labels.forEach((label,i)=>label.setAttribute('transform',`translate(${p.x-center.x},${p.y-center.y}) ${initial[i]}`))
    })
  }
  return {move:(x,y)=>updates.forEach(fn=>fn(x,y)),restore:()=>restores.forEach(fn=>fn())}
}
export function setupD2(editor,api,notify,refit,semantic){
  const source=()=>editor.state.doc.toString()
  function replace(text){
    $('#codeTab').click()
    editor.dispatch({changes:{from:0,to:editor.state.doc.length,insert:text},selection:{anchor:text.length},scrollIntoView:true,annotations:isolateHistory.of('full')})
  }
  const select=$('#d2Insert')
  const semanticSnippets={
    'Service boundary':`$id: "Application subscription" {
  boundary: subscription
  api: "API" {service: azure.app-service; identity: system-assigned}
  db: "Database" {service: azure.sql-database}
  api -> db: "Query" {authentication: managed-identity; protocol: TDS}
}`,
    'Network boundary':`$id: "Virtual network" {
  boundary: vnet
  address-space: "10.0.0.0/16"
}`,
    'Workload requirements':`requirements: {
  availability: "99.9%"
  recovery-time: "1h"
  recovery-point: "15m"
}`
  }
  const group=document.createElement('optgroup')
  group.label='AzWeave preview'
  group.id='semanticSnippets'
  group.hidden=true
  for(const key of Object.keys(semanticSnippets))group.append(new Option(key,key))
  select.append(group)
  for(const key of Object.keys(snippets))select.add(new Option(key,key))
  select.onchange=()=>{
    if(!select.value)return
    const code=source(),key=select.value
    select.value=''
    if(key==='Workload requirements'&&/^requirements\s*:/m.test(code))return notify('Edit the existing requirements in Code.')
    const id=unique(code,key in semanticSnippets?'scope':key.split(' ')[0].toLowerCase())
    replace(append(code,'\n'+(snippets[key]??semanticSnippets[key]).replaceAll('$id',id)))
    editor.focus()
  }
  $('#d2Format').onclick=async()=>{
    const text=source()
    try{
      const result=await api('d2',{text,format:true})
      if(source()===text&&result.text!==text)replace(result.text)
    }catch(e){notify(e.message)}
  }
  const dialog=$('#compareLayouts'),cards=$('#layoutCards'),status=$('#compareStatus')
  let generation=0
  dialog.addEventListener('close',()=>{generation++;cards.replaceChildren()})
  async function compare(){
    const text=source(),token=++generation
    const active=()=>dialog.open&&token===generation&&source()===text
    cards.replaceChildren()
    status.textContent='Measuring current layout…'
    dialog.showModal()
    try{
      const current=await api('compareLayout',{text,compare:true})
      if(!active())return
      const signature=layoutSignature(current)
      const {options,wrapped}=current.comparison
      const large=current.shapes.length>=30||current.edges.length>=30
      const fast=options.filter(o=>!large||o.layout!=='tala')
      const results=[]
      function preview(result,option){
        result.warnings=[]
        const svg=buildD2(result)
        const {width,height}=svg.viewBox.baseVal
        const scale=Math.min(1600/width,900/height)
        const image=new Image()
        image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg))
        const box=document.createElement('div')
        const title=document.createElement('b'),note=document.createElement('span')
        title.textContent=option?`${option.layout.toUpperCase()} · ${option.flow}`:'Current layout'
        image.alt=title.textContent
        note.textContent=`${Math.round(width)} × ${Math.round(height)} · ${Math.round(scale*100)}% fit`
        box.append(title,image,note)
        if(option){
          const apply=document.createElement('button')
          apply.textContent='Apply layout'
          apply.disabled=true
          apply.onclick=()=>{
            if(!active())return notify('Source changed. Compare layouts again.')
            dialog.close()
            refit()
            replace(option.text)
          }
          box.append(apply)
          results.push({box,scale})
        }
        cards.append(box)
        return scale
      }
      const original=preview(current)
      let skipped=0
      async function measure(batch){
        for(const [index,option] of batch.entries()){
          if(!active())return
          status.textContent=`Testing ${option.layout.toUpperCase()} · ${option.flow} (${index+1} of ${batch.length})…`
          try{
            const result=await api('compareLayout',{text:option.text})
            if(!active())return
            if(layoutSignature(result)!==signature){skipped++;continue}
            preview(result,option)
          }catch{skipped++}
        }
        if(!active())return
        results.sort((a,b)=>b.scale-a.scale)
        for(const {box} of results){
          box.querySelector('button').disabled=false
          box.classList.remove('bestFit')
          cards.append(box)
        }
        const gain=results[0]?.scale/original
        if(gain>1.01)results[0].box.classList.add('bestFit')
        status.textContent=`${current.shapes.length} shapes · ${current.edges.length} connections · ${wrapped} captions wrapped. `+
          (gain>1.01?`Best fit enlarges the diagram by ${Math.round((gain-1)*100)}%.`:'Current layout fits at least as well.')+
          (skipped?` ${skipped} layouts unavailable or failed validation.`:'')
      }
      await measure(fast)
      if(large&&active()){
        const more=document.createElement('button')
        more.textContent='Also compare TALA (slower)'
        more.className='outline'
        more.onclick=()=>measure(options.filter(o=>o.layout==='tala'))
        status.append(more)
      }
    }catch(error){if(active())status.textContent=error.message}
  }
  $('#d2Layout').onchange=e=>{
    if(e.target.value==='compare'){
      e.target.value=layoutOf(source())
      return compare()
    }
    const code=unpin(source()).replace(/^# @layout (tala|elk|dagre)[ \t]*\r?\n?/m,'')
    replace(`# @layout ${e.target.value}\n`+code)
  }
  // Only the "# @routing" line changes: positions, ports and layout stay.
  $('#d2Routing').onchange=e=>replace(setRouting(source(),e.target.value,semantic()))
  return {
    // `wait` asks again for a layout the server is still arranging.
    async render(text,wait=false){
      const result=await api('d2',wait?{text,wait}:{text})
      result.warnings=(result.warnings||[]).map(w=>w.message)
      const element=buildD2(result)
      return {element,pending:!!result.pending,arranged:result.layout,layout:(result.model?'AzWeave':'D2')+' · '+(Object.keys(pins(text)).length?'Manual':result.layout.toUpperCase()),engine:'d2',warnings:result.warnings}
    },
    icon({id,selected,title,icon}){
      const code=source()
      const svg=$('#drawing svg')
      const model=svg?.d2?.model
      if(selected&&model?.services.some(s=>s.id===id))return notify('Change the service in Code to update its icon.')
      const line=selected?`${id}.icon: "${icon}"`:`${id}: ${JSON.stringify(title)} {${serviceProperty(icon,model)}}`
      const next=append(code,line)
      replace(selected&&svg?.d2&&$('#preview').classList.contains('editing')?pin(next,d2Positions(svg)):next)
    }
  }
}
