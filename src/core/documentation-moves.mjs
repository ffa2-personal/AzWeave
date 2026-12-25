import {fail} from './library-rules.mjs'
import {sourceFormat} from './formats.mjs'
import {inspectArchitecture} from './inspect.mjs'

// Studio group moves keep the last key segment. Only transfer a link when
// the old node disappeared and the new one is present in the updated graph.
export function createVerifyMoves({api}){
  return async function verifyMoves({name,text,revision,nodeMoves}){
    if(!Array.isArray(nodeMoves))fail('Invalid node moves.')
    const before=await api('read',{name})
    if(before.revision!==revision)fail('File changed on disk.',409)
    const {items,documentationRevision}=await api('readDocumentation',{name})
    if(!items.length||!nodeMoves.length)return documentationRevision
    const format=sourceFormat(name)
    const ids=async source=>new Set((await inspectArchitecture(source,{format})).shapes.map(node=>node.id))
    const old=await ids(before.text),next=await ids(text)
    for(const {from,to} of nodeMoves){
      if(!old.has(from)||!next.has(to)||next.has(from)||old.has(to)||from.split('.').at(-1)!==to.split('.').at(-1))
        fail('Cannot verify documentation targets for this group move. Undo the move and retry after saving.')
    }
    return documentationRevision
  }
}
