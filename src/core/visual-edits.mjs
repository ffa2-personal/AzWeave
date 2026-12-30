import {valueEdit,splice} from './azweave-edit.mjs'
import {labelLiteral} from './node-label.mjs'
import {withExplanations} from './explanation-svg.mjs'
import {visibleGraph} from './visibility.mjs'
import {blockInventory,planBlock} from './content-blocks.mjs'
import {planRemoval,planConnectionRemoval} from './component-edits.mjs'
import {planSize} from './sizing.mjs'
import {runD2} from './d2-engine.mjs'
import {pins as manualPins,layoutOf} from './d2-source.mjs'
import {layoutIssues} from './layout-check.mjs'
import {readDesign,planEntity,verifyDesign,addRelationship,removeRelationship} from './designers.mjs'
import {parseSequence,verifySequence,editSequence} from './sequence.mjs'
import {inspectLayout,styleDraft,styleProps,contrast,gridPins,gridDraft} from './layout-designer.mjs'
import {layoutSignature} from './layout-options.mjs'
import {presets,readViews,writeViews,resolveNamed,namedDrawing} from './named-views.mjs'
import {planBoard,boardPath,verifyBoard,removeBoard,boardScenes} from './visual-boards.mjs'
import {readStory} from './story-source.mjs'

function graphOf(result){
  return {nodes:new Map(result.shapes.map(n=>[n.id,n])),edges:result.edges,model:result.model}
}
const compile=(text,format,boards=false,fast=false,talaSizes=false)=>fast?
  runD2({text,sourceFormat:format,includeMembers:true,check:true,previewLayout:'elk',talaSizes}).catch(()=>compile(text,format)):
  runD2({text,sourceFormat:format,includeMembers:true,check:!boards,boardDetails:boards})
const children=(result,id)=>result.shapes.filter(s=>s.id.startsWith(id+'.')&&s.id.slice(0,s.id.lastIndexOf('.'))===id).map(s=>s.id)
const memberInfo=uml=>({name,type,visibility,constraint})=>({name,type,...(uml?{visibility}:{constraint})})

function entitiesOf(text,uml){
  const {entities,links}=readDesign(text,uml)
  const endpoints=new Set(entities.flatMap(e=>uml?[e.id]:e.members.map(m=>e.id+'.'+m.name)))
  return {
    entities:entities.map(({id,label,members,locked})=>({id,label,locked:!!locked,members:members.map(memberInfo(uml))})),
    links:links.flatMap(({src,dst,entry,arrow},index)=>endpoints.has(src)&&endpoints.has(dst)?
      [{index,src,dst,arrow,label:entry.value,definition:text.slice(entry.start,entry.end).trim()}]:[])
  }
}
function sequenceInfo(model){
  const {actors,groups,messages,spans}=model
  return {
    actors:actors.map(({id,name},index)=>({index,id,name})),
    groups:groups.map(({id,parent,name,guard,family})=>({id,parent,name,guard,family})),
    messages:messages.map(({src,dst,label,reply,group,annotations},index)=>({index,src,dst,label,reply,group,
      annotations:annotations.map(({actor,kind,text})=>({actor,kind,text}))})),spans
  }
}
const labelLimit=200
// Long code and notes appear in several lists. Keep their start and length.
function shorten(info){
  let count=0
  const short=item=>{
    const next={...item}
    for(const key of ['label','content'])if(typeof item[key]==='string'&&item[key].length>labelLimit){
      next[key]=item[key].slice(0,labelLimit)+'…'
      next[key+'Length']=item[key].length
      count++
    }
    return next
  }
  const result={...info}
  for(const key of ['shapes','edges','blocks'])if(info[key])result[key]=info[key].map(short)
  if(info.boards)result.boards=info.boards.map(b=>({...b,nodes:b.nodes?.map(short)}))
  if(count)result.shortened=`Labels over ${labelLimit} characters are cut and show their full length. Use fullLabels: true for all of them, or get_node_label for one base component of a saved file. Never write a cut label back.`
  return result
}
export async function inspectVisual(doc,{fullLabels=false}={}){
  const info=await visualInventory(doc)
  return fullLabels?info:shorten(info)
}
async function visualInventory({text,format,revision}){
  const result=await compile(text,format,true)
  const {shapes,edges,warnings=[]}=result
  const info={format,revision,shapes,edges,warnings}
  if(result.sequence){
    const model=parseSequence(text)
    verifySequence(model,result)
    return {...info,sequence:sequenceInfo(model)}
  }
  const sql=entitiesOf(text,false),uml=entitiesOf(text,true)
  const layout=inspectLayout(text,edges),items=[...shapes,...edges],graph=graphOf(result)
  const colors=id=>Object.fromEntries(styleProps.flatMap(p=>{
    const value=layout.get(id+'.style.'+p)
    return value?[[p,value]]:[]
  }))
  return {...info,...result.content,tables:sql.entities,classes:uml.entities,relationships:[...sql.links,...uml.links],
    styles:[...layout.styles].map(name=>({name,properties:colors('classes.'+name),
      targets:items.filter(n=>layout.get(n.id+'.class')===name).map(n=>n.id)})),
    localOverrides:items.map(n=>({id:n.id,properties:colors(n.id)})).filter(v=>Object.keys(v.properties).length),
    groups:shapes.filter(n=>n.group).map(({id})=>({id,order:children(result,id),pins:gridPins(text,id),
      rows:layout.get(id+'.grid-rows'),columns:layout.get(id+'.grid-columns'),gap:layout.get(id+'.grid-gap')})),
    views:readViews(text).map(v=>{
      const {included,collapsed,notice}=resolveNamed(graph,v)
      return {...v,visible:[...visibleGraph(graph,collapsed,included).visible.keys()],notice}
    }),
    boards:result.boards.map(({key,kind,title,nodes,links})=>({key,kind,title,nodes,links}))}
}

async function readBoard({text,format},key){
  const {layout,boards,warnings=[]}=await compile(text,format,'inventory')
  const found=boards.find(b=>b.key===key)
  if(!found)throw Error('Unknown or empty board. Use a board key from inspect_visual.')
  return {...found,layout,warnings:warnings.filter(w=>w.board===key)}
}
export async function checkLayout({text,format,candidates},board){
  const result=board?await readBoard({text,format},board):await runD2({text,sourceFormat:format,baseOnly:true,...candidates?.length&&{candidates}})
  // A board carries its routing report directly.
  if(board&&result.unrouted)result.routing={engine:'clear',...result}
  return {...layoutIssues(result,text,!!board),layout:result.layout,...(board?{board}:{}),shapes:result.shapes.length,connections:result.edges.length}
}

// Never send the full model as a fallback for a missing or empty projection.
export async function renderVisual({text,format,candidates},{view,board}){
  if(view&&board)throw Error('Choose a saved view or a board, not both.')
  if(board){
    const {layout,svg,shapes,edges}=await readBoard({text,format},board)
    return {layout,svg,shapes,edges}
  }
  if(view){
    const v=readViews(text).find(v=>v.id===view)
    if(!v)throw Error('Unknown saved view. Use a view ID from inspect_visual.')
    const base=await compile(text,format)
    const graph=graphOf(base)
    graph.content=blockInventory(text,base.shapes,base.model)
    const source=namedDrawing(graph,v)
    const {projection,notice}=source
    const result=withExplanations(await runD2({text:source.text,sourceFormat:'d2',previewLayout:'elk'}),source.explanations)
    if(result.shapes.length!==projection.visible.size||result.edges.length!==projection.links.length)
      throw Error('The visible graph changed during layout.')
    return {...result,visible:[...projection.visible.keys()],warnings:[...(result.warnings||[]),...(notice?[notice]:[])]}
  }
  // On an earlier picture when one is given and still fits.
  return runD2({text,sourceFormat:format,baseOnly:true,...candidates?.length&&{candidates,arrangement:true}})
}

function entityChange(text,before,{kind,id,action:a}){
  const uml=kind==='class'
  const original=readDesign(text,uml).entities.find(item=>item.id===id)
  if(a.op==='create'?original||before.shapes.some(n=>n.id.toLowerCase()===id.toLowerCase()):!original)
    throw Error(a.op==='create'?'That ID already exists.':'Unknown '+kind+' ID.')
  const member=m=>({constraint:'',visibility:'',...m})
  const draft={id,label:a.label??original?.label??id,members:original?[...original.members]:a.members.map(member)}
  if(a.op==='add')draft.members.push(member(a.member))
  if(a.op==='edit'||a.op==='remove'){
    const index=draft.members.findIndex(m=>m.name===a.original)
    if(index<0)throw Error('Unknown column or member. Use the original name from inspect_visual.')
    if(a.op==='remove')draft.members.splice(index,1)
    else draft.members[index]={...draft.members[index],...a.member}
  }
  const plan=planEntity(text,uml,original,draft)
  return {code:plan.text,affected:plan.affected,verify:after=>verifyDesign(before,after,{uml,draft,plan})}
}
function relationshipChange(text,before,a){
  const {src,dst}=a
  if(a.op==='add'){
    const code=addRelationship(text,a.relation!=='References',src,dst,a.relation,a.label)
    return {code,verify:after=>verifyDesign(before,after,{added:[src,dst]})}
  }
  const link=readDesign(text,false).links[a.index]
  if(!link||link.src!==src||link.dst!==dst||
    ![false,true].some(uml=>entitiesOf(text,uml).links.some(l=>l.index===a.index)))
    throw Error('Relationship index and endpoints must match inspect_visual.')
  return {code:removeRelationship(text,link),affected:[link.entry.key],
    verify:after=>verifyDesign(before,after,{deleted:[src,dst]})}
}
function sequenceChange(text,before,a){
  const model=parseSequence(text)
  verifySequence(model,before)
  const actors=['actor','moveActor','removeActor'].includes(a.op)
  const length=actors?model.actors.length:model.messages.length
  const inserting=['actor','add'].includes(a.op)
  if(a.index!==undefined&&a.index>=length+Number(inserting)||a.to>=length||a.end>=model.messages.length)
    throw Error('Index outside the current sequence. Use zero-based positions from inspect_visual.')
  for(const id of [a.group,a.fields?.group])if(id&&!model.groups.some(g=>g.id===id))throw Error('Unknown branch ID.')
  if(a.op==='edit')a={...a,fields:{reply:model.messages[a.index].reply,...a.fields,group:a.fields.group??model.messages[a.index].group}}
  if(a.key){
    const span=model.spans.find(s=>s.key===a.key)
    if(!span)throw Error('Unknown activation key.')
    a={...a,index:span.start}
  }
  const change=editSequence(text,a)
  return {...change,sequence:sequenceInfo(parseSequence(change.code))}
}

function viewChange(text,graph,a){
  const views=readViews(text)
  const previous=views.find(v=>v.id===a.id)
  if(a.op!=='create'&&!previous)throw Error('Unknown saved view.')
  if(a.op==='remove'){
    if(readStory(text).some(s=>s.view===a.id))throw Error('Reassign linked story scenes before deleting this view.')
    return {code:writeViews(text,views.filter(v=>v!==previous))}
  }
  let n=1
  while(views.some(v=>v.id==='view-'+n))n++
  const {op,...fields}=a
  const view={id:'view-'+n,exclude:[],collapsed:[],...previous,...fields}
  if(presets.includes(view.name.toLowerCase()))throw Error('Choose a distinct view name.')
  for(const id of [...view.include,...view.exclude,...view.collapsed])
    if(!graph.nodes.has(id))throw Error('Missing component: '+id)
  if(view.collapsed.some(id=>!graph.nodes.get(id).group))throw Error('Only groups can be folded.')
  if(view.include.some(id=>view.exclude.includes(id)))throw Error('A component cannot be both included and excluded.')
  const {included,collapsed}=resolveNamed(graph,view)
  if(!included.size)throw Error('Include at least one component.')
  const next=previous?views.map(v=>v===previous?view:v):[...views,view]
  return {code:writeViews(text,next),view:view.id,visible:[...visibleGraph(graph,collapsed,included).visible.keys()]}
}
function boardChange(text,before,a){
  const key=boardPath(a.type,a.name)
  const graph=graphOf(before)
  const current=before.boards.find(b=>b.key===key)
  if(a.op==='remove'){
    const affected=boardScenes(text,key).map(scene=>scene.title)
    return {code:removeBoard(text,key,a.detach),affected,verify:after=>{
      if(after.boardIndex.some(b=>b.kind===a.type&&b.name===a.name))throw Error('The board is still declared.')
    }}
  }
  const existing=a.op==='edit'
  const parent=existing?current:a.type==='steps'?before.boards.filter(b=>b.kind==='step'&&JSON.parse(b.key).length===2).at(-1):null
  const items=parent?.nodes??(a.type==='layers'?[]:before.shapes)
  for(const id of [a.target,a.from])if(id&&!items.some(n=>n.id===id))throw Error('Unknown component on this board: '+id)
  if(a.caption&&!a.from)throw Error('Supply from for a link caption.')
  const plan=planBoard(text,{...a,kind:a.type,existing})
  return {code:plan.code,board:plan.key,component:plan.id,verify:after=>verifyBoard(graph,after,plan)}
}

function styleChange(text,before,{name,properties,targets}){
  const items=[...before.shapes,...before.edges],known=new Set(items.map(n=>n.id))
  const ids=Array.isArray(targets)?targets:(targets==='nodes'?before.shapes:before.edges).map(n=>n.id)
  for(const id of ids)if(!known.has(id))throw Error('Missing style target: '+id)
  const layout=inspectLayout(text,before.edges)
  if(!Object.keys(properties).length&&layout.styles.has(name)){
    properties=Object.fromEntries(styleProps.map(field=>[field,layout.get('classes.'+name+'.style.'+field)]))
  }
  const code=styleDraft(text,layout,{name,properties,targets:ids})
  const affected=new Set(ids)
  for(const id of known)if(layout.get(id+'.class')===name)affected.add(id)
  const warnings=[]
  for(const id of affected){
    const effective=field=>layout.get(id+'.style.'+field)||properties[field]||layout.get('classes.'+name+'.style.'+field)
    const ratio=contrast(effective('fill'),effective('font-color'))
    if(ratio!==null&&ratio<4.5)warnings.push({code:'low-contrast',id,message:'Text and fill contrast is below 4.5:1.'})
  }
  return {code,affected:[...affected],warnings}
}
function gridChange(text,before,{group,action:a}){
  if(!before.shapes.some(s=>s.id===group&&s.group))throw Error('Choose an existing group.')
  if(/^# @flowchart .*"lanes":\s*\[\s*\{/m.test(text))throw Error('Remove swimlanes before applying a grid.')
  const remove=a.op==='remove',pins=gridPins(text,group)
  if(!remove&&pins.length)throw Error('Unpin these items first: '+pins.join(', '))
  const items=children(before,group),order=a.order??items
  if(order.length!==items.length||items.some(id=>!order.includes(id)))throw Error('Include each direct child exactly once.')
  const code=gridDraft(text,{...a,group,order,remove})
  return {code,affected:items,verify:after=>{
    if(!remove&&children(after,group).some((id,i)=>id!==order[i]))
      throw Error('Declare each group item before its connections to enable this order.')
  }}
}
// Use the compiler's indexed connection ID. Never match by caption or by
// just the two endpoints, which can have several identical parallel calls.
function connectionLabel(text,before,{id,label}){
  const target=before.edges.find(e=>e.id===id)
  if(!target)throw Error('Unknown connection. Select a current connection ID.')
  const {entries}=inspectLayout(text,before.edges)
  const declarations=entries.get(id)||[]
  const overrides=entries.get(id+'.label')||[]
  const entry=overrides[0]||declarations[0]
  if(!entry||overrides.length>1||declarations.length!==1||declarations[0].indexed||
    entry.wildcard||entry.value?.startsWith('|')||overrides.length&&entry.children)
    throw Error('Edit this shared, rich or ambiguous connection label in Code.')
  const literal=labelLiteral({format:'text',content:label})
  const change=valueEdit(text,entry,label,()=>literal,entry.open??entry.end)
  const code=splice(text,change.from,change.to,change.value)
  return {code,affected:[id],verify:after=>{
    const changed=after.edges.find(e=>e.id===id)
    const expected={...before,edges:before.edges.map(e=>e===target?{...e,label}:e)}
    if(changed?.label!==label||layoutSignature(expected)!==layoutSignature(after))
      throw Error('Cannot change only this connection label. Edit it in Code.')
  }}
}

function plan(text,before,edit){
  const {kind,action}=edit
  if(kind==='sequence')return sequenceChange(text,before,action)
  if(before.sequence)throw Error('Use a sequence edit for this diagram.')
  if(['table','class','relationship'].includes(kind)&&/^# @flowchart /m.test(text))
    throw Error('Use an architecture or simple diagram for tables and classes.')
  switch(kind){
    case 'connectionLabel':return connectionLabel(text,before,edit)
    case 'content':case 'explanation':
      if(/^# @flowchart /m.test(text))throw Error('Use a simple diagram or architecture for standalone content edits.')
      return planBlock(text,before,edit)
    case 'size':return planSize(text,before,edit)
    case 'component':
      if(/^# @flowchart /m.test(text))throw Error('Remove flowchart steps in Code.')
      return planRemoval(text,before,action)
    case 'connection':
      if(/^# @flowchart /m.test(text))throw Error('Remove flowchart connections in Code.')
      return planConnectionRemoval(text,before,action)
    case 'table':case 'class':return entityChange(text,before,edit)
    case 'relationship':return relationshipChange(text,before,action)
    case 'view':return viewChange(text,graphOf(before),action)
    case 'board':return boardChange(text,before,action)
    case 'style':return styleChange(text,before,edit)
    case 'grid':return gridChange(text,before,edit)
    default:throw Error('Unknown visual edit.')
  }
}

export async function previewVisual({text,format,revision},edit){
  const boards=edit.kind==='board'
  // Checks of a block, an explanatory link, a removal, a connection label or a
  // shared style read names, labels and links, not where shapes are, so ELK
  // stands in for a slow TALA layout. Only a new block placed beside a pinned
  // drawing without a position reads its extent.
  const {op,position}=edit.action||{}
  const fast=['content','explanation'].includes(edit.kind)&&!(op==='create'&&!position&&Object.keys(manualPins(text)).length)||
    ['component','connection'].includes(edit.kind)&&op==='remove'||['connectionLabel','style'].includes(edit.kind)
  // A resize reads where shapes are, which every manual position fixes, and
  // their sizes, which ELK gives as TALA would (arrangement.mjs).
  const sized=edit.kind==='size'&&layoutOf(text)==='tala'&&Object.keys(manualPins(text)).length>0
  let before=await compile(text,format,boards,fast||sized,sized)
  if(sized&&before.layout==='elk'&&before.shapes.some(s=>!before.shapes.some(o=>o.id.startsWith(s.id+'.'))&&!Object.hasOwn(manualPins(text),s.id)))
    before=await compile(text,format,boards)
  const quick=fast||before.layout!==layoutOf(text)
  const {code:planned,verify,adjust,warnings=[],...details}=plan(text,before,edit)
  let code=planned,after=await compile(code,format,boards,quick,sized)
  const adjusted=adjust?.(after)
  if(adjusted){
    code=adjusted
    after=await compile(code,format,boards,quick,sized)
  }
  const checked=verify?.(after)
  if(edit.kind==='size')details.size=checked.size
  if(['style','grid','view','board'].includes(edit.kind)){
    // Grid order can change source order of service declarations.
    const signature=({shapes,edges})=>layoutSignature({shapes,edges})
    if(signature(before)!==signature(after))throw Error('This edit would change the base diagram.')
  }
  if(details.view)await renderVisual({text:code,format},{view:details.view})
  return {text:code,revision,format,...details,warnings:[...warnings,...(after.warnings||[])],
    shapeIds:after.shapes.map(s=>s.id),edgeIds:after.edges.map(e=>e.id)}
}
