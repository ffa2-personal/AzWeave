import {compileAzWeave,parseAzWeave,readScalar,operationId,since,isDate,intentFields,failureFields} from './azweave.mjs'
import {selectConnection,setInMap,removeEntry,splice,valueEdit} from './azweave-edit.mjs'
import {append,addMap} from './azweave-records.mjs'

// Deterministic on the declared model and explicit scenario. In particular, the
// machine's clock never determines whether an assumption needs attention.
export function describeIntent(model,{asOf,failedOperation}={}){
  if(asOf!==undefined&&(typeof asOf!=='string'||!isDate(asOf)))throw Error('Use a valid review date (YYYY-MM-DD).')
  const assets=(model.assets??[]).map(a=>({...a,reads:[],writes:[]}))
  const byId=new Map(assets.map(a=>[a.id,a]))
  const operations=[],permissions=[]
  for(const {operation,src,dst,reads,writes,principal,action,scope} of model.connections){
    if(!operation)continue
    const call={operation,src,dst}
    for(const [kind,id] of Object.entries({reads,writes}))if(id){
      byId.get(id)[kind].push(operation)
      call[kind]=id
    }
    if(principal){
      Object.assign(call,{principal,action,scope})
      permissions.push({operation,principal,action,scope})
    }
    operations.push(call)
  }
  if(failedOperation!==undefined&&!operations.some(c=>c.operation===failedOperation))
    throw Error('Choose a declared operation to simulate a failure.')
  const journeys=(model.journeys??[]).map(j=>{
    const point=j['failure-point']
    let outcome=j['on-failure']??'unspecified'
    if(failedOperation!==undefined&&point!==failedOperation)
      outcome=j.steps.includes(failedOperation)?'unspecified':'unaffected'
    return {...j,outcome,...(outcome==='degrade'&&j.fallback&&{activeFallback:j.fallback})}
  })
  const decisions=new Map((model.decisions??[]).map(({id,title,status})=>[id,{id,title,status}]))
  const assumptions=(model.assumptions??[]).map(a=>({...a,
    ...(asOf&&a.due&&{overdue:a.status==='pending'&&a.due<asOf}),
    affectedDecisions:a.decisions.map(id=>decisions.get(id))}))
  return {version:model.version,basis:'declared',...(asOf&&{asOf}),...(failedOperation&&{failedOperation}),
    assets,operations,permissions,journeys,assumptions}
}

const fields={
  asset:['classification','retention'],assumption:['owner','due','status','decisions'],
  operation:intentFields,failure:failureFields
}
function plain(key,value){
  if(typeof value!=='string'||!value.trim()||/[\x00-\x1f\x7f]/.test(value)||(key!=='decisions'&&value.length>500))
    throw Error(key+': use a single line of 1 to 500 characters.')
  return value.trim()
}
const quote=(value,previous)=>previous?.startsWith('"')||!/^[a-zA-Z0-9.-]+$/.test(value)?JSON.stringify(value):value

// Reparse only the selected map after each splice. Changes such as a new
// principal/action/scope must be validated together, never as partial edits.
function updateMap(text,entry,title,values,eol){
  let start=entry.start
  while(start<entry.end&&/\s/.test(text[start]))start++
  let part=text.slice(start,entry.end)
  const read=()=>parseAzWeave(part).root[0]
  // A pending assumption can be written as just a label.
  if(!read().children)part=part.replace(/\s*$/,space=>' {}'+space)
  for(const [key,value] of Object.entries(values)){
    const map=read()
    const current=map.children.find(c=>c.key===key)
    if((current?readScalar(current.value):null)!==value)part=setInMap(part,map,key,value,eol,quote)
  }
  if(title!==undefined){
    const map=read()
    if(readScalar(map.value)!==title){
      const edit=valueEdit(part,map,title,JSON.stringify,map.open)
      part=splice(part,edit.from,edit.to,edit.value)
    }
  }
  return splice(text,start,entry.end,part)
}

export function editIntent(text,{kind,id,remove=false,title,...input},inventory){
  const before=compileAzWeave(text),{model,declarations}=before
  if(!since(model.version,'0.7'))throw Error('Intent edits require # azweave: 0.7. Preview the language upgrade first.')
  if(!Object.hasOwn(fields,kind)||typeof remove!=='boolean')throw Error('Choose asset, operation, failure or assumption.')
  if(typeof id!=='string'||!operationId.test(id)||id==='null')throw Error('Use a lowercase ID such as order-status.')
  const record=kind==='asset'||kind==='assumption'
  if((!record||remove)&&title!==undefined)throw Error('Omit title for this edit.')
  if(remove&&Object.keys(input).length)throw Error('Remove by kind and ID only.')
  for(const key of Object.keys(input))if(!fields[kind].includes(key))throw Error('Unexpected '+kind+' field: '+key)
  if(record&&!remove)title=plain('title',title)
  if(kind==='assumption'&&!remove){
    input.status??='pending'
    const ids=input.decisions??[]
    if(!Array.isArray(ids)||ids.some(d=>typeof d!=='string'||!/^[a-z0-9-]+$/.test(d)))throw Error('Provide decision IDs as a list.')
    input.decisions=ids.length?ids.join(', '):undefined
  }
  const values=Object.fromEntries(fields[kind].map(k=>[k,input[k]==null?null:plain(k,input[k])]))
  const name=kind==='failure'?'journeys':kind+'s'
  const maps=declarations[name]
  const entry=kind==='operation'?selectConnection(before,{operation:id},inventory).entry:
    maps.flatMap(m=>m.children).find(e=>e.key===id)
  const eol=text.includes('\r\n')?'\r\n':'\n'
  let next
  if(!entry){
    if(remove||!record)throw Error('Unknown '+name+' ID: '+id)
    const head=id+': '+JSON.stringify(title)
    const lines=Object.entries(values).filter(([,v])=>v!==null).map(([k,v])=>k+': '+quote(v))
    if(!lines.length)throw Error('Provide an asset classification.')
    next=maps.length?append(text,maps.at(-1),head,lines,eol):addMap(text,name,head,lines,eol)
  }else if(record&&remove)next=removeEntry(text,entry)
  else next=updateMap(text,entry,title,values,eol)

  const {model:after}=compileAzWeave(next)
  const saved=kind==='operation'?after.connections.find(c=>c.operation===id):after[name]?.find(r=>r.id===id)
  if(record&&remove){
    if(saved)throw Error('Could not remove '+id+'.')
  }else if(!saved||(record&&saved.title!==title)||Object.entries(values).some(([k,v])=>
    (k==='decisions'?saved.decisions.join(', ')||null:saved[k]??null)!==v))
    throw Error('Could not preserve the requested fields. Check the declaration in Code.')
  return {text:next,id}
}
