import {groupKey,simplePath} from './group-source.mjs'

export const languages=['sql','python','kql','bicep','json','yaml','javascript','typescript','bash','powershell','golang','java','csharp','html','css','xml','text']

export function nodeLabel(node){
  if(!node)throw Error('Unknown node. Use the exact dotted ID from the base diagram.')
  const {id,language,label}=node
  return {id,format:language==='markdown'?'markdown':language?'code':'text',language:language||null,content:language?label.replaceAll('\r\n','\n').replace(/\r$/,''):label}
}

export function labelLiteral({format,content,language},eol='\n'){
  if(typeof content!=='string'||content.length>32768||content.includes('\0'))throw Error('Use up to 32768 characters without NUL.')
  if(format==='text')return JSON.stringify(content).replaceAll('$','\\$')
  if(!content.trim())throw Error('Enter label content or clear the label.')
  const tag=format==='markdown'?'md':language
  if(format!=='markdown'&&(format!=='code'||!languages.includes(tag)))throw Error('Choose a supported code language.')
  // A pipe in a table, query or code sample must never close the block.
  let width=1
  for(const [pipes] of content.matchAll(/\|+/g))width=Math.max(width,pipes.length+1)
  const fence='|'.repeat(width)
  return fence+tag+eol+content.replace(/\r\n?/g,'\n').split('\n').map(line=>'  '+line).join(eol)+eol+fence
}

function range(token){
  const parts=token.range.match(/:(\d+)-\d+:\d+:(\d+)$/)
  if(!parts)throw Error('Cannot locate label. Edit in Code.')
  return [+parts[1],+parts[2]]
}

// Work from D2 tokens so identical text in comments, decisions and other
// labels is untouched. Semantic source offsets have already been restored.
export function replaceNodeLabel(text,ast,node,edit){
  const {id}=nodeLabel(node)
  if(!groupKey.test(id)||['sql_table','sql-table','class'].includes(node.type))
    throw Error('Edit this special shape or quoted ID in Code.')
  const eol=text.includes('\r\n')?'\r\n':'\n'
  const literal=labelLiteral(edit,eol)
  const wanted=id.toLowerCase()
  let found
  function walk(map,scope){
    for(const {map_key:key} of map.nodes||[]){
      if(!key?.key||key.edges?.length)continue
      const path=simplePath(text.slice(...range(key.key))).toLowerCase().split('.')
      const parts=scope.slice()
      while(path[0]==='_'){parts.pop();path.shift()}
      const full=[...parts,...path],name=full.join('.')
      if(name===wanted||name===wanted+'.label'){
        const token=Object.values(key.primary||{})[0]||(!key.value?.map&&Object.values(key.value||{})[0])
        if(token)found=range(token)
      }
      if(key.value?.map&&(name===wanted||wanted.startsWith(name+'.')))walk(key.value.map,full)
    }
  }
  walk(ast,[])
  if(!found)return text+(text.endsWith('\n')?'':eol)+id+'.label: '+literal+eol
  const [start,end]=found
  return text.slice(0,start)+literal+text.slice(end)
}

export function verifyLabel(before,after,edit){
  const signature=diagram=>JSON.stringify([
    diagram.shapes.map(n=>[n.id,n.icon,...(n.id===edit.id?[]:[n.label,n.language,n.type])]),
    diagram.connections.map(e=>[e.id,e.src,e.dst,e.label])
  ])
  if(signature(before)!==signature(after))throw Error('This edit would change other nodes, icons or connections. Edit in Code.')
  const actual=nodeLabel(after.shapes.find(n=>n.id===edit.id))
  if(actual.format!==edit.format||actual.content.replaceAll('\r\n','\n')!==edit.content.replaceAll('\r\n','\n')||
    edit.format==='code'&&actual.language!==edit.language)
    throw Error('D2 could not preserve this label. Check whitespace, shape restrictions or overrides in Code.')
  return actual
}
