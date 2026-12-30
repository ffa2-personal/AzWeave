import {references,appendRef,refLine,learnUrl} from '../core/references.mjs'
import {services} from '../intelligence/services.mjs'

const $=selector=>document.querySelector(selector)
const button=(title,action)=>{
  const b=document.createElement('button')
  b.type='button'
  b.textContent=title
  b.onclick=action
  return b
}
function link(el,ref){
  el.setAttribute('href',ref.url)
  el.setAttribute('target','_blank')
  el.setAttribute('rel','noopener noreferrer')
  el.setAttribute('aria-label',ref.title)
  return el
}

// Links are built from validated metadata, never Mermaid callback code.
export function attachLinks(svg,code){
  const ns=svg.namespaceURI
  const refs=svg.d2?.baseRefs??references(code)
  for(const group of svg.querySelectorAll('g.node[data-id]')){
    const links=refs.filter(ref=>ref.node===group.dataset.id)
    if(!links.length)continue
    const box=group.getBBox()
    links.forEach((ref,i)=>{
      const anchor=link(document.createElementNS(ns,'a'),ref)
      anchor.setAttribute('class','azweave-link')
      anchor.setAttribute('transform',`translate(${box.x+box.width-10-i*21},${box.y+10})`)
      const title=document.createElementNS(ns,'title')
      title.textContent=ref.title+' · '+new URL(ref.url).host
      const circle=document.createElementNS(ns,'circle')
      circle.setAttribute('r','9')
      circle.setAttribute('fill','#0068af')
      const path=document.createElementNS(ns,'path')
      path.setAttribute('d','M-3 3L3 -3M-2 -3H3V2')
      path.setAttribute('stroke','white')
      path.setAttribute('stroke-width','1.6')
      path.setAttribute('fill','none')
      anchor.append(title,circle,path)
      group.append(anchor)
    })
  }
}

export function setupPanels(editor,api){
  for(const close of document.querySelectorAll('[data-close]'))close.onclick=()=>close.closest('dialog').close()
  const source=()=>editor.state.doc.toString()
  const modal=$('#refDialog'),form=$('#refForm'),node=$('#refNode'),title=$('#refTitle'),url=$('#refUrl')
  let editing=null
  function change(from,to,insert){
    editor.dispatch({changes:{from,to,insert}})
    refresh()
  }
  function edit(ref){
    editing=ref
    node.value=ref?.node||''
    title.value=ref?.title||''
    url.value=ref?.url||''
    $('#refError').textContent=''
    $('#resetRef').hidden=!ref
    $('#refForm h3').textContent=ref?'Edit reference':'Add reference'
    $('#refForm .primary').textContent=ref?'Save link':'Add link'
    node.onchange()
  }
  node.onchange=()=>{
    const suggestions=$('#suggestions')
    suggestions.replaceChildren()
    const service=node.selectedOptions[0]?.dataset.service
    const doc=services.find(s=>s.title===service)?.learn??learnUrl(service)
    if(doc)suggestions.append(button('Use Microsoft Learn article',()=>{
      title.value=service+' · Microsoft Learn'
      url.value=doc
    }))
    const search=link(document.createElement('a'),{
      title:'Search Microsoft Learn',url:'https://learn.microsoft.com/en-us/search/?terms='+encodeURIComponent(service||'')
    })
    search.textContent='Search Microsoft Learn ↗'
    suggestions.append(search)
  }
  function refresh(){
    const list=$('#refList')
    list.replaceChildren()
    for(const ref of references(source())){
      const row=document.createElement('div')
      row.className='refRow'
      const a=link(document.createElement('a'),ref)
      a.textContent=ref.title+' ↗'
      const info=document.createElement('small')
      info.textContent=(ref.node||'Diagram')+' · '+new URL(ref.url).host
      a.append(info)
      row.append(a,button('Edit',()=>edit(ref)),button('Remove',()=>{
        const end=ref.to+(source()[ref.to]==='\n'?1:0)
        change(ref.from,end,'')
      }))
      list.append(row)
    }
    if(!list.children.length)list.textContent='Link the diagram or a D2 node to documentation or another website.'
    edit(null)
  }
  $('#refs').onclick=()=>{
    node.replaceChildren(new Option('Whole diagram',''))
    for(const g of document.querySelectorAll('#drawing g.node[data-id]')){
      const id=g.dataset.id
      const label=g.querySelector('text')?.textContent.trim()||id
      const opt=new Option(`${id} — ${label}`,id)
      const service=g.querySelector('image')?.getAttribute('aria-label')
      if(service)opt.dataset.service=service
      node.add(opt)
    }
    for(const ref of references(source())){
      if(ref.node&&![...node.options].some(o=>o.value===ref.node))node.add(new Option(ref.node,ref.node))
    }
    refresh()
    modal.showModal()
  }
  $('#resetRef').onclick=()=>edit(null)
  form.onsubmit=e=>{
    e.preventDefault()
    const data={title:title.value,url:url.value,node:node.value}
    const text=source()
    try{
      if(editing)change(editing.from,editing.to,refLine(data,true))
      else change(text.length,text.length,appendRef(text,data,true).slice(text.length))
    }catch(error){$('#refError').textContent=error.message}
  }
  return async function connectAssistant(){
    const config=await api('setup')
    const client=$('#client'),write=$('#writeAccess'),all=$('#allTools')
    const copy=$('#copyConfig'),install=$('#installAssistant'),test=$('#testAssistant'),status=$('#setupResult')
    const plugin=$('#installPlugin')
    write.checked=all.checked=false
    const names={copilot:'GitHub Copilot',codex:'Codex',claude:'Claude Code',desktop:'Claude Desktop'}
    const saved=localStorage.getItem('assistant')
    const preferred=saved==='vscode'?'copilot':saved // The name used by earlier versions.
    client.value=[...client.options].some(o=>o.value===preferred)?preferred:config.clients[0]||'copilot'
    const report=(text,error=false)=>{
      status.textContent=text
      status.classList.toggle('error',error)
    }
    function display(){
      const id=client.value,cloud=id==='cloud'
      $('#localSetup').hidden=cloud
      $('#cloudSetup').hidden=!cloud
      const entry=config[(write.checked?'write':'read')+(all.checked?'All':'')]
      const available=config.clients.includes(id)
      const command=id==='copilot'?'GitHub Copilot CLI':names[id]
      plugin.hidden=$('#pluginHelp').hidden=id!=='claude'||!available
      install.hidden=!available
      install.className=plugin.hidden?'primary':'outline'
      install.textContent=plugin.hidden?'Add to '+names[id]:'Add MCP only'
      $('#manualSetup').open=!available
      $('#accessSummary').textContent=write.checked?'Read, create and update AzWeave and D2 diagrams, references and stories.':'Read-only. Your assistant can inspect diagrams and validate drafts.'
      $('#accessSummary').textContent+=all.checked?' Adds visual editing, baselines, contracts and format conversion. More tools make it harder for an assistant to pick the right one.':' Includes the tools for preparing, revising and handing over a design.'
      $('#setupLibrary').textContent=entry.env.AZWEAVE_DIR
      $('#setupHelp').textContent=available?(id==='desktop'?'Adds the azweave entry to Claude Desktop settings and backs up the original.':
        `Uses the installed ${command} command to register AzWeave for your user account. No URL or API key needed.`):
        id==='other'?'Use the configuration below in your MCP client.':`Automatic setup unavailable. Install ${command} or use the manual instructions below.`
      report('')
      copy.textContent='Copy configuration'
      $('#copyPrompt').textContent='Copy prompt'
      $('#manualHelp').textContent=({
        copilot:'Merge into ~/.copilot/mcp-config.json, or $COPILOT_HOME/mcp-config.json if you set COPILOT_HOME. Keep the other servers in the file. VS Code and Copilot CLI both read it. Then start a new Copilot session.',
        codex:'Merge into ~/.codex/config.toml, then start a new Codex session.',
        claude:'Merge into your project’s .mcp.json and restart Claude Code.',
        desktop:'Merge into claude_desktop_config.json, then quit and reopen Claude Desktop.'
      })[id]||'Merge into your MCP settings and restart the client.'
      $('#config').textContent=id==='codex'?
        `[mcp_servers.azweave]\ncommand = ${JSON.stringify(entry.command)}\nargs = ${JSON.stringify(entry.args)}\n[mcp_servers.azweave.env]\nAZWEAVE_DIR = ${JSON.stringify(entry.env.AZWEAVE_DIR)}`:
        JSON.stringify({mcpServers:{azweave:id==='copilot'?{type:'local',...entry,tools:['*']}:entry}},null,2)
    }
    client.onchange=()=>{localStorage.setItem('assistant',client.value);display()}
    write.onchange=all.onchange=display
    for(const [button,target] of [[copy,$('#config')],[$('#copyPrompt'),$('#setupPrompt')]]){
      button.onclick=async()=>{
        try{await navigator.clipboard.writeText(target.textContent);button.textContent='Copied'}
        catch{button.textContent='Select and copy the text above'}
      }
    }
    async function action(method,withPlugin=false){
      client.disabled=write.disabled=all.disabled=install.disabled=test.disabled=plugin.disabled=true
      report(withPlugin?'Installing the local plugin…':method==='testAssistant'?'Starting MCP and validating a D2 sample…':'Registering AzWeave…')
      try{report((await api(method,{client:client.value,write:write.checked,all:all.checked,plugin:withPlugin})).message)}
      catch(e){report(e.message,true);$('#manualSetup').open=true}
      finally{client.disabled=write.disabled=all.disabled=install.disabled=test.disabled=plugin.disabled=false}
    }
    install.onclick=()=>action('installAssistant')
    plugin.onclick=()=>{
      if(confirm(`Install the local AzWeave plugin for your Claude Code user account?\n\n${config.read.env.AZWEAVE_DIR}\n${write.checked?'Allow diagram editing':'Read-only access'}`))
        action('installAssistant',true)
    }
    test.onclick=()=>action('testAssistant')
    display()
    $('#setup').showModal()
  }
}
