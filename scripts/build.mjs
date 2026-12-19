import {build} from 'esbuild'
import {copyFileSync,existsSync} from 'node:fs'
import {buildPlugin} from '../src/server/plugin.mjs'
import {buildViewer} from './build-viewer.mjs'

if(!existsSync('generated/azure.json')||!existsSync('generated/microsoft.json'))await import('./icons.mjs')
// Catalog validation loads the icon indexes generated above on a clean install.
await import('../src/intelligence/dependency-rules.mjs')

for(const [from,to] of Object.entries({
  '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2':'inter.woff2',
  '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2':'mono.woff2'
}))copyFileSync('node_modules/'+from,'public/'+to)
await build({entryPoints:['src/editor/app.js'],loader:{'.azweave':'text','.d2':'text'},bundle:true,minify:true,outfile:'public/app.js'})
await buildViewer()
buildPlugin()
