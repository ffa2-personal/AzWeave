import {readFileSync} from 'node:fs'
import {guideTopics} from './guide-topics.mjs'

export const manual=readFileSync(new URL('../../docs/D2.md',import.meta.url),'utf8')
const chunks=manual.split(/^## /m).slice(1)
export const {topics,index,lookup}=guideTopics(chunks.map(chunk=>{
  const [topic,title]=chunk.split('\n')[0].split(' — ')
  return {topic,title,markdown:'## '+chunk.trim()}
}),'Pick a topic or search by concept, e.g. nested groups or SQL foreign keys.')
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
