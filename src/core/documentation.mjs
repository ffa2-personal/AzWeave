import {fail} from './library-rules.mjs'
import {sourceFormat} from './formats.mjs'
import {inspectArchitecture} from './inspect.mjs'
import {endpoints,operationEdges,pairKey} from './traceability.mjs'
import {validateItem,validId} from './documentation-validation.mjs'

function resolver({shapes,edges,model}){
  const nodes=new Set(shapes.map(shape=>shape.id))
  const operations=new Set(model?operationEdges(edges,model.connections).keys():[])
  const pairs=new Map()
  for(const edge of edges){
    if((edge.srcArrow==='none')===(edge.dstArrow==='none'))continue
    const key=pairKey(...endpoints(edge))
    pairs.set(key,(pairs.get(key)??0)+1)
  }
  return target=>{
    if(target.node)return nodes.has(target.node)?null:'Node missing from the base diagram. Choose its current ID.'
    if(target.operation)return operations.has(target.operation)?null:'Named operation missing from the base diagram.'
    const count=pairs.get(pairKey(target.src,target.dst))
    if(!count)return 'Directed connection missing from the base diagram.'
    if(count>1)return 'Parallel connections require a named AzWeave operation.'
    return null
  }
}

function conflict(){
  fail('Diagram or documentation changed. List documentation again before continuing.',409)
}

// The store may be the local folder or the browser; either may answer later.
export function createDocumentation({api}){
  // Retain only the latest target index. The source revision and format are
  // both significant: the same bytes have different meanings in plain D2.
  let latest
  async function targets(name,revision){
    const format=sourceFormat(name)
    if(latest?.revision===revision&&latest.format===format)return latest.job
    const source=await api('read',{name})
    if(source.revision!==revision)conflict()
    const job=inspectArchitecture(source.text,{format}).then(resolver,()=>{
      // Retry transient compilation failures on the next request.
      if(latest?.job===job)latest=null
      return ()=>'Cannot verify the target until the diagram compiles.'
    })
    latest={revision,format,job}
    return job
  }

  return async function documentation({action,name,id,item,ids,revision,documentationRevision}={}){
    const edit=action==='set'||action==='remove',exporting=action==='export'
    if(!edit&&!exporting&&action!=='list'&&action!=='get')fail('Unknown documentation action.')
    if(action==='set')validateItem(item)
    if((action==='get'||action==='remove')&&!validId(id))fail('Provide a valid documentation ID.')
    if(exporting&&(!Array.isArray(ids)||!ids.length||!ids.every(validId)||new Set(ids).size!==ids.length))
      fail('Select one or more distinct documentation IDs to export.')
    let state=await api('readDocumentation',{name})
    if((edit||exporting)&&(state.revision!==revision||state.documentationRevision!==documentationRevision))conflict()
    const items=new Map(state.items.map(entry=>[entry.id,entry]))
    const selected=exporting?ids:action==='get'?[id]:null
    if(selected?.some(key=>!items.has(key))||action==='remove'&&!items.has(id))fail('Documentation item not found.',404)

    const reason=items.size||action==='set'?await targets(name,state.revision):null
    if(edit){
      if(action==='set'){
        const issue=reason(item.target)
        if(issue)fail(issue)
        items.set(item.id,item)
      }else items.delete(id)
      state=await api('saveDocumentation',{name,revision,documentationRevision,items:[...items.values()]})
    }else if(exporting){
      // Compilation can yield to another writer during the initial resolve.
      const current=await api('readDocumentation',{name})
      if(current.revision!==revision||current.documentationRevision!==documentationRevision)conflict()
    }
    const response=(selected?selected.map(key=>items.get(key)):state.items).map(({content,...metadata})=>{
      const issue=reason(metadata.target)
      if(issue&&exporting)fail(`Cannot export ${metadata.id}. ${issue}`)
      return {...metadata,...(selected&&{content}),resolved:!issue,...(issue&&{reason:issue})}
    })
    return {revision:state.revision,documentationRevision:state.documentationRevision,items:response}
  }
}
