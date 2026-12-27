import {readFileSync} from 'node:fs'
import {guideTopics,guideChapters} from './guide-topics.mjs'

const guide=readFileSync(new URL('../../docs/AZWEAVE.md',import.meta.url),'utf8')
export const azweaveGuide=guide
export const {topics:azweaveTopics,lookup:azweaveLookup}=guideTopics(guideChapters(guide),
  'Pick a topic or search by concept, e.g. managed identity or open questions. Before a first draft read first-compile, source-rules, nodes-and-containers and connections.')
