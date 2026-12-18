import {readdirSync,readFileSync} from 'node:fs'
import {referenceArchitecture} from '../core/reference-architectures.mjs'

const folder=new URL('../../knowledge/reference-architectures/',import.meta.url)
// The editor bundles the same files through src/editor/reference-starters.js.
export const referenceArchitectures=readdirSync(folder).filter(file=>file.endsWith('.azweave')).sort()
  .map(file=>referenceArchitecture(file.slice(0,-8),readFileSync(new URL(file,folder),'utf8')))
