import {readFileSync} from 'node:fs'

export const manual=readFileSync(new URL('../../docs/D2.md',import.meta.url),'utf8')
const chunks=manual.split(/^## /m).slice(1)
export const topics=chunks.map(chunk=>{
  const [topic,title]=chunk.split('\n')[0].split(' — ')
  return {topic,title,markdown:'## '+chunk.trim()}
})
export const index=topics.map(({topic,title})=>({topic,title}))
const terms=s=>s.toLowerCase().match(/[\w-]+/g)||[]
export function lookup({topic,query}){
  if(topic)return topics.find(t=>t.topic===topic)
  if(!query)return {topics:index,usage:'Pick a topic or search by concept, e.g. nested groups or SQL foreign keys.'}
  const words=[...new Set(terms(query))].filter(w=>w.length>1&&!['with','the','and','how','to','in','d2','for'].includes(w))
  const hits=topics.map(item=>{
    const title=terms(item.topic+' '+item.title),body=terms(item.markdown)
    const score=words.reduce((sum,w)=>sum+(title.some(t=>t.startsWith(w))?8:body.some(t=>t.startsWith(w))?1:0),0)
    return {score,item}
  }).filter(h=>h.score).sort((a,b)=>b.score-a.score)
  return hits.length?{results:hits.slice(0,3).map(h=>h.item)}:{results:[],topics:index}
}
export function diagnostic(message){
  const [,line,column]=message.match(/index:(\d+):(\d+)/)||[]
  const rules=[
    [/unknown shape|invalid shape/i,'shapes','Use a native shape such as cylinder for a database or person for a user.'],
    [/style keyword|style property|stroke|fill/i,'styles','Use style.fill, style.stroke and style.font-color. Quote hex values.'],
    [/block string|block delimiter|unterminated block/i,'rich','Check opening and closing pipe counts. Use ||md for tables containing pipes.'],
    [/sequence|edge-group/i,'sequence','Use shape: sequence-diagram and shape: edge-group for phases.'],
    [/index.*edge|edge index|connection/i,'connections','Check edge direction, declaration scope and zero-based index.'],
    [/maps must be terminated|unexpected.*\}/i,'basics','Balance map braces. Check the preceding line for an unfinished string or map.'],
    [/reserved|quote|escape/i,'naming','Use safe keys and quoted display labels.'],
    [/scope|ancestor|parent/i,'containers','Use dotted paths at the root or _. to reference a parent scope.']
  ]
  const [,topic,hint]=rules.find(([pattern])=>pattern.test(message))||[null,'troubleshooting','Check the first diagnostic and the preceding line.']
  return {message,...(line?{line:+line,column:+column}:{}),hint,topic}
}
