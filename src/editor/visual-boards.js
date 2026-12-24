import {isolateHistory} from '@codemirror/commands'
import {services} from '../intelligence/services.mjs'
import {planBoard,verifyBoard,boardScenes,removeBoard} from '../core/visual-boards.mjs'
import {groupKey} from '../core/group-source.mjs'
import {buildD2} from './d2-view.js'
import {$,add,button,input} from './studio-controls.js'

export function setupBoards({graph,source,editor,current,dialog,conflicted,api,notify,rendered}){
  const trigger=button($('#designTools'),'Scenarios & steps',open,'Network')
  trigger.id='editBoards'
  async function open(){
    const base=graph(),before=source(),file=current(),baseImage=rendered()
    if(!base||base.sequence)return notify('Open a diagram with a valid architecture preview.')
    const panel=dialog('Scenarios & steps'),modal=$('#studioDialog')
    const body=add(panel,'div','boardDesigner')
    const controls=add(body,'div','viewForm')
    const preview=add(body,'div','boardPreview')
    const heading=add(preview,'h3')
    const picture=add(preview,'img')
    const description=add(preview,'p')
    description.setAttribute('role','status')
    const error=add(panel,'p','error')
    const valid=()=>modal.open&&body.isConnected&&source()===before&&current()===file&&!conflicted()
    const draw=text=>api('d2',{text,boardDetails:true,previewLayout:'elk'})
    let boards=[]
    if(base.boards.size){
      heading.textContent='Loading boards…'
      picture.hidden=true
      try{
        const result=await draw(before)
        if(!valid())return
        boards=result.boards.filter(board=>JSON.parse(board.key).length===2)
      }catch(e){error.textContent=e.message;return}
    }
    function select(title,items){
      const el=input(controls,title,'','select')
      el.replaceChildren(...items.map(([id,label])=>new Option(label,id)))
      return el
    }
    const board=select('Board',[['','Create a board'],...boards.map(b=>[b.key,b.kind+' · '+b.title])])
    const type=select('Board type',[['scenarios','Scenario'],['steps','Cumulative step'],['layers','Independent layer']])
    const name=input(controls,'Board name')
    name.maxLength=64
    const target=select('Component',[])
    const label=input(controls,'Component label')
    label.maxLength=120
    const service=select('Service icon',[['','No change'],...services.map(s=>[s.service,s.title+' · '+s.service])])
    const from=select('Connect from',[])
    const caption=input(controls,'Link label')
    caption.maxLength=120
    add(controls,'small','','Service icons apply to this board only. The base architecture stays unchanged.')
    const actions=add(panel,'div','viewActions')
    const check=button(actions,'Preview changes',previewEdit,'Search','outline')
    const apply=button(actions,'Save board',save,'CheckCircle2','primary')
    const remove=button(actions,'Delete board',removeSelected,'Trash2','outline')
    let version=0,proposed,nodes,active,parent,originalImage
    function image(root,title){
      picture.hidden=!root
      if(!root)return
      picture.alt=title
      const xml=typeof root==='string'?root:new XMLSerializer().serializeToString(root)
      picture.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(xml)
    }
    function invalidate(){
      version++
      proposed=null
      apply.disabled=true
      check.disabled=false
      error.textContent=''
      heading.textContent=active?.title||'Starting diagram'
      image(originalImage,heading.textContent)
      description.textContent=(active?'Current board':parent?'Continues from '+parent.title:type.value==='layers'?'Starts empty':'Inherits the base diagram')+' · '+nodes.length+' components'
    }
    function refresh(){
      active=boards.find(b=>b.key===board.value)
      if(active)type.value=JSON.parse(active.key)[0]
      name.disabled=type.disabled=!!active
      remove.hidden=!active
      name.value=active?.title||''
      name.placeholder=type.value==='steps'?'Publish report':type.value==='layers'?'Network':'Proposed design'
      parent=active||(type.value==='steps'&&boards.filter(b=>b.kind==='step').at(-1))
      originalImage=parent?buildD2({svg:parent.svg,warnings:[],shapes:[],edges:[]}):type.value==='layers'?null:baseImage
      nodes=parent?parent.nodes:type.value==='layers'?[]:[...base.nodes.values()]
      for(const el of [target,from]){
        el.replaceChildren(new Option(el===target?'Add component':'No connection',''))
        for(const node of nodes)if(groupKey.test(node.id))el.add(new Option((node.label||node.id)+' · '+node.id,node.id))
      }
      label.value=service.value=caption.value=''
      caption.disabled=true
      invalidate()
    }
    board.onchange=type.onchange=refresh
    target.onchange=()=>{label.value=nodes.find(n=>n.id===target.value)?.label||'';service.value=''}
    from.onchange=()=>caption.disabled=!from.value
    controls.oninput=invalidate
    function save(){
      if(!valid()){error.textContent='Diagram changed. Reopen Scenarios & steps.';return}
      if(!proposed)return
      modal.close()
      editor.dispatch({changes:{from:0,to:before.length,insert:proposed},annotations:isolateHistory.of('full')})
      notify('Boards updated. Choose a board in Present → Edit story.')
    }
    async function previewEdit(){
      invalidate()
      const token=version
      check.disabled=true
      try{
        const plan=planBoard(before,{kind:type.value,name:name.value,existing:!!active,label:label.value,
          service:service.value,target:target.value,from:from.value,caption:caption.value})
        const result=await draw(plan.code)
        if(token!==version||!valid())return
        const next=verifyBoard(base,result,plan)
        heading.textContent=next.kind+' · '+next.title
        const added=next.nodes.filter(n=>!nodes.some(prev=>prev.id===n.id))
        description.textContent=(added.length?'Adds '+added.map(n=>n.label).join(', '):'Updates '+label.value)+
          ' · '+next.nodes.length+' components · '+next.links.length+' connections'
        image(buildD2({svg:next.svg,warnings:[],shapes:[],edges:[]}),heading.textContent)
        proposed=plan.code
        apply.disabled=false
        apply.focus()
      }catch(e){if(token===version)error.textContent=e.message}
      finally{if(token===version)check.disabled=false}
    }
    async function removeSelected(){
      invalidate()
      const token=version
      try{
        const key=active.key,scenes=boardScenes(before,key)
        const warning=scenes.length?' Switch linked scenes to the full diagram? '+scenes.map(s=>s.title).join(', '):''
        if(!confirm('Delete '+active.title+'?'+warning))return
        const code=removeBoard(before,key,true)
        const result=await draw(code)
        if(token!==version||!valid())return
        if(result.boardIndex.some(b=>JSON.stringify([b.kind,b.name])===key))throw Error('The board is still declared elsewhere.')
        proposed=code
        save()
      }catch(e){error.textContent=e.message}
    }
    refresh()
    board.focus()
  }
}
