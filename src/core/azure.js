import azure from '../../generated/azure.json' with {type:'json'}
import microsoft from '../../generated/microsoft.json' with {type:'json'}

const $=selector=>document.querySelector(selector)
const aliases={
  'function-apps':'functions function serverless',
  'kubernetes-services':'aks kubernetes',
  'data-factories':'adf data factory',
  'azure-openai':'open ai gpt',
  'ai-foundry':'azure ai studio azure ai foundry microsoft ai foundry microsoft foundry',
  'foundry-control-plane':'microsoft foundry governance',
  'azure-ai-foundry-iq':'microsoft foundry iq',
  'fabric':'microsoft fabric data platform',
  'onelake':'one lake',
  'entra-id':'azure active directory azure ad aad',
  'data-agent':'ai skill',
  'semantic-model':'power bi dataset',
  'pipeline':'data pipeline',
  'copilot-studio':'power virtual agents',
  'storage-accounts':'blob storage adls data lake',
  'api-management-services':'apim',
  'power-bi-embedded':'powerbi',
  'azure-synapse-analytics':'synapse sql warehouse'
}
const collections={
  fabric:'Microsoft Fabric',foundry:'Microsoft Foundry',azure:'Azure',power:'Power Platform',entra:'Entra'
}
const catalog=[...microsoft,...azure.map(item=>({...item,pack:'azure'}))]
const normal=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'')
for(const item of catalog){
  item.family=item.key.includes('foundry')?'foundry':item.pack
  if(item.key==='ai-foundry')item.title='Microsoft Foundry'
  if(item.key==='azure-ai-foundry-iq')item.title='Foundry IQ'
  if(item.key==='foundry-control-plane')item.title='Microsoft Foundry Governance'
  item.code=item.pack+':'+item.key
  item.search=normal([item.title,item.code,aliases[item.key]||'',collections[item.family],...(item.categories||[])].join(' '))
}
const popular=['fabric','ai-foundry','onelake','lakehouse','power-bi','data-factory','purview','entra-id',
  'copilot-studio','foundry-agent-service','notebook','semantic-model','data-warehouse','data-agent','pipeline',
  'data-factories','storage-accounts','sql-database','azure-openai',
  'function-apps','azure-synapse-analytics','power-bi-embedded','event-hubs','key-vaults',
  'kubernetes-services','azure-cosmos-db','app-services','api-management-services','logic-apps']
const rank=item=>popular.includes(item.key)?popular.indexOf(item.key):popular.length
catalog.sort((a,b)=>rank(a)-rank(b)||a.title.localeCompare(b.title))

export function d2Icon(code){
  const alias=new Map([['azure:microsoft-foundry','azure:ai-foundry'],['azure:foundry-iq','azure:azure-ai-foundry-iq'],
    ['azure:foundry-governance','azure:foundry-control-plane'],['fabric:microsoft-fabric','fabric:fabric'],['fabric:one-lake','fabric:onelake']])
  return catalog.find(item=>item.code===(alias.get(code)||code))
}
export function searchIcons(query,family){
  const terms=query.split(/\s+/).map(normal).filter(Boolean)
  return catalog.filter(i=>(!family||i.family===family||i.pack===family)&&terms.every(t=>i.search.includes(t)))
    .sort((a,b)=>Number(b.code===query)-Number(a.code===query))
}
function setupIconNavigation(grid){
  // Keep the whole collection to one Tab stop, even with hundreds of icons.
  grid.setAttribute('role','group')
  grid.setAttribute('aria-label','Icons. Use arrow keys to browse, Home and End to jump, Enter to choose.')
  function activeIcon(item){
    const previous=grid.querySelector('button[tabindex="0"]')
    if(previous)previous.tabIndex=-1
    item.tabIndex=0
  }
  grid.addEventListener('focusin',e=>{
    if(e.target.matches('button'))activeIcon(e.target)
  })
  grid.onkeydown=e=>{
    if(!e.target.matches('button'))return
    const columns=getComputedStyle(grid).gridTemplateColumns.split(' ').length
    const index=Array.prototype.indexOf.call(grid.children,e.target)
    const last=grid.children.length-1
    const next={ArrowLeft:index-1,ArrowRight:index+1,ArrowUp:index-columns,ArrowDown:Math.min(last,index+columns),Home:0,End:last}[e.key]
    if(next==null)return
    e.preventDefault()
    grid.children[next]?.focus()
  }
}
export function setupPalette(canvas,drop){
  const grid=$('#paletteItems'),search=$('#paletteSearch'),family=$('#paletteFamily')
  setupIconNavigation(grid)
  const mime='application/x-azweave-icon'
  for(const [value,label] of Object.entries({'':'All collections',...collections}))family.add(new Option(label,value))
  function show(){
    const terms=search.value.split(/\s+/).map(normal)
    const items=catalog.filter(i=>(!family.value||family.value===i.pack||family.value===i.family)&&terms.every(t=>i.search.includes(t)))
    $('#paletteCount').textContent=`${items.length} icons · Drag to place or click to add`
    grid.replaceChildren()
    grid.scrollTop=0
    for(const item of items){
      const button=document.createElement('button'),img=new Image(),text=document.createElement('span')
      button.title=item.title+' · '+item.code
      button.dataset.code=item.code
      button.tabIndex=grid.childElementCount?-1:0
      button.draggable=true
      img.alt=''
      img.draggable=false
      img.loading='lazy'
      img.src=item.src
      text.textContent=item.title
      button.append(img,text)
      button.ondragstart=e=>{
        e.dataTransfer.setData(mime,item.code)
        e.dataTransfer.effectAllowed='copy'
        e.dataTransfer.setDragImage(img,18,18)
      }
      button.ondragend=()=>canvas.classList.remove('dropping')
      button.onclick=()=>drop(item)
      grid.append(button)
    }
  }
  const toggle=open=>{
    $('#palette').hidden=!open
    $('#paletteBtn').setAttribute('aria-pressed',String(open))
    if(open){show();search.focus()}
  }
  $('#paletteBtn').onclick=()=>toggle($('#palette').hidden)
  function dismiss(){
    toggle(false)
    $('#paletteBtn').focus()
  }
  $('#hidePalette').onclick=dismiss
  $('#palette').onkeydown=e=>{
    if(e.key!=='Escape'||e.target===search&&search.value)return
    e.preventDefault()
    e.stopPropagation()
    dismiss()
  }
  search.oninput=family.onchange=show
  canvas.ondragover=e=>{
    if(!e.dataTransfer.types.includes(mime))return
    e.preventDefault()
    e.dataTransfer.dropEffect='copy'
    canvas.classList.add('dropping')
  }
  canvas.ondragleave=e=>{if(!canvas.contains(e.relatedTarget))canvas.classList.remove('dropping')}
  canvas.ondrop=e=>{
    e.preventDefault()
    canvas.classList.remove('dropping')
    const item=d2Icon(e.dataTransfer.getData(mime))
    if(item&&!$('#palette').hidden)drop(item,e)
  }
  return ()=>toggle(false)
}
export function setupAzure(editor,insertD2,insertGroup){
  let preferredTarget=''
  const modal=$('#library'),search=$('#azSearch'),category=$('#azCategory'),target=$('#azTarget'),grid=$('#azGrid')
  setupIconNavigation(grid)
  const source=()=>editor.state.doc.toString()
  const categories=new Set(azure.flatMap(item=>item.categories))
  for(const c of [...categories].sort())category.add(new Option(c,c))
  let collection=''
  for(const [value,label] of Object.entries({'':'All',...collections})){
    const tab=document.createElement('button')
    tab.textContent=label
    tab.dataset.value=value
    tab.onclick=()=>{
      collection=value
      category.value=search.value=''
      show()
      search.focus()
    }
    $('#azPacks').append(tab)
  }
  function show(){
    for(const tab of $('#azPacks').children)tab.setAttribute('aria-pressed',tab.dataset.value===collection)
    category.hidden=collection!=='azure'
    const terms=search.value.toLowerCase().split(/\s+/).map(normal).filter(Boolean)
    const results=catalog.filter(item=>(!collection||item.family===collection||item.pack===collection)&&
      (!category.value||item.categories?.includes(category.value))&&terms.every(term=>item.search.includes(term)))
    $('#azCount').textContent=`${results.length} of ${catalog.length} icons`
    grid.replaceChildren()
    grid.scrollTop=0
    for(const item of results){
      const button=document.createElement('button')
      button.title=item.code
      button.tabIndex=grid.childElementCount?-1:0
      const img=new Image()
      img.alt=''
      img.loading='lazy'
      img.src=item.src
      const text=document.createElement('span')
      text.textContent=item.title
      const family=document.createElement('small')
      family.textContent=collections[item.family]
      button.append(img,text,family)
      button.onclick=()=>insert(item)
      grid.append(button)
    }
    if(!results.length){
      const p=document.createElement('p')
      p.textContent='No services found. Try another name or category.'
      grid.append(p)
    }
  }
  function insert({key,title,code:icon}){
    const code=source()
    const selected=target.value
    if(selected.startsWith(':')){
      const [,mode,group]=selected.split(':')
      modal.close()
      insertGroup(mode,group,d2Icon(icon))
      return
    }
    let id=selected||key.replaceAll('-','_')
    if(!selected){
      if(/^\d/.test(id))id='az_'+id
      const base=id
      for(let i=2;new RegExp(`\\b${id}\\b`).test(code);i++)id=base+'_'+i
    }
    modal.close()
    insertD2({id,selected,title,icon})
  }
  function open(preferred=''){
    preferredTarget=preferred
    $('#azure').onclick()
  }
  $('#azure').onclick=()=>{
    target.replaceChildren(new Option('New node',''))
    {
      for(const group of document.querySelectorAll('#drawing g.cluster[data-id]')){
        const id=group.dataset.id
        if(!/^[\w.-]+$/.test(id))continue
        const name=group.querySelector('.cluster-label')?.textContent.trim()||id
        target.add(new Option(`Inside ${name} · ${id}`,`:inside:${id}`))
        target.add(new Option(`Group icon · ${name} · ${id}`,`:badge:${id}`))
      }
      for(const node of document.querySelectorAll('#drawing g.node[data-id]')){
        const id=node.dataset.id
        const label=node.querySelector('text')?.textContent.trim()
        if(/^[\w-]+$/.test(id)||node.dataset.editable==='true')target.add(new Option(label&&label!==id?`${id} — ${label}`:id,id))
      }
    }
    if(preferredTarget&&[...target.options].some(o=>o.value===preferredTarget))target.value=preferredTarget
    preferredTarget=''
    collection=category.value=search.value=''
    show()
    modal.showModal()
    search.focus()
  }
  search.oninput=category.onchange=show
  $('#azClose').onclick=()=>modal.close()
  return {open}
}
