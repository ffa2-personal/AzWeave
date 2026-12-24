import {parseAzWeave,readScalar} from './azweave.mjs'
import {append,unique} from './d2-source.mjs'
import {readStory,writeStory} from './story-source.mjs'
import {groupKey} from './group-source.mjs'
import {catalogEntry} from '../intelligence/services.mjs'

const literal=value=>JSON.stringify(value).replaceAll('$','\\$')
const kinds=['scenarios','steps','layers']
export function boardPath(kind,name){
  if(!kinds.includes(kind)||typeof name!=='string'||!name.trim()||name.length>64||/[\x00-\x1f]/.test(name))
    throw Error('Enter a board name of up to 64 characters.')
  return JSON.stringify([kind,name.trim()])
}
function locate(text,kind,name){
  const {root}=parseAzWeave(text)
  const sections=root.filter(item=>item.key===kind)
  const section=sections[0]
  if(sections.length>1||section&&!section.children||root.some(item=>item.key.startsWith(kind+'.')))
    throw Error('Combine these board declarations in a single '+kind+' block in Code.')
  const same=section?.children.filter(item=>readScalar(item.key)===name)||[]
  if(same.length>1||same[0]&&!same[0].children)throw Error('Open the split board declaration in Code.')
  return {section,entry:same[0]}
}

// Source offsets come from the original file, including any AzWeave fields.
function extend(text,item,line,indent){
  const at=item.end-1,pad=' '.repeat(indent)
  const insertion=(text[at-1]==='\n'?'':'\n')+pad+line+'\n'+pad.slice(2)
  return text.slice(0,at)+insertion+text.slice(at)
}
export function planBoard(text,{kind,name,existing=false,label,service,from,target,caption}){
  const key=boardPath(kind,name)
  name=name.trim()
  const {section,entry}=locate(text,kind,name)
  if(existing&&!entry)throw Error('This board uses a custom declaration. Edit it in Code.')
  if(!existing&&entry)throw Error('Choose a different board name.')
  if(!label.trim()||label.length>120)throw Error('Enter a component label of up to 120 characters.')
  if(from&&!groupKey.test(from)||target&&!groupKey.test(target))throw Error('Use Code for quoted component IDs.')
  const id=target||unique(text,'proposal')
  const item=service&&catalogEntry(service)
  if(service&&!item)throw Error('Choose a catalog service.')
  // A board is visual. Service declarations on the base model must stay unchanged.
  const icon=item?' {icon: '+literal(item.icon)+'}':''
  const link=from?'\n    '+from+' -> '+id+(caption?.trim()?': '+literal(caption.trim()):''):''
  const line=id+': '+literal(label.trim())+icon+link
  const block=literal(name)+': {\n    '+line+'\n  }'
  const code=entry?extend(text,entry,line,4):section?extend(text,section,block,2):
    append(text,kind+': {\n  '+block+'\n}')
  return {code,key,id}
}
export function boardScenes(text,key){
  const [kind,name]=JSON.parse(key)
  return readStory(text).filter(scene=>{
    if(!scene.board)return false
    const path=JSON.parse(scene.board)
    return path[0]===kind&&path[1]===name
  })
}
export function removeBoard(text,key,detach=false){
  const [kind,name]=JSON.parse(key)
  const {entry,section}=locate(text,kind,name)
  if(!entry)throw Error('Choose a top-level board.')
  if(entry.children.some(child=>kinds.includes(child.key)))throw Error('This board has nested boards. Edit it in Code.')
  const scenes=readStory(text),linked=boardScenes(text,key)
  if(linked.length&&!detach)throw Error('This board is used in '+linked.length+' story scene(s).')
  const index=section.children.indexOf(entry)
  if(kind==='steps'&&index!==section.children.length-1)
    throw Error('Later steps inherit this board. Remove the last step first.')
  const code=text.slice(0,entry.start)+text.slice(entry.end)
  return linked.length?writeStory(code,true,scenes.map(s=>{
    if(s.board!==key)return s
    const {board,...scene}=s
    return {...scene,mode:'all',ids:[]}
  })):code
}
export function verifyBoard(base,result,plan){
  const inventory=items=>JSON.stringify(items.map(x=>[x.id,x.label]))
  if(inventory([...base.nodes.values()])!==inventory(result.shapes)||inventory(base.edges)!==inventory(result.edges))
    throw Error('The base diagram changed. Check the board in Code.')
  const board=result.boards.find(b=>b.key===plan.key)
  if(!board?.nodes.some(node=>node.id===plan.id))
    throw Error('The selected component was not found in the preview.')
  return board
}
