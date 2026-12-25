import {readFileSync} from 'node:fs'
import {guideTopics} from './guide-topics.mjs'

const guide=readFileSync(new URL('../../docs/AZWEAVE.md',import.meta.url),'utf8')
export const azweaveGuide=guide
// Headings are the topics, so a new section needs no list to update.
const chapters=guide.replaceAll('\r\n','\n').split(/^(?=##+ )/m).map(chunk=>{
  const title=chunk.match(/^#+ (.+)/)[1]
  return {topic:chunk.startsWith('# ')?'overview':title.toLowerCase().replace(/[^a-z\d]+/g,'-').replace(/^-|-$/g,''),title,markdown:chunk.trim()}
})
export const {topics:azweaveTopics,lookup:azweaveLookup}=guideTopics(chapters,
  'Pick a topic or search by concept, e.g. managed identity or open questions. Before a first draft read first-compile, source-rules, nodes-and-containers and connections.')
