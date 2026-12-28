import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {build} from 'esbuild'
import {embeddedMark} from '../src/editor/brand.js'

const read=path=>readFileSync(path,'utf8')
export async function buildViewer(){
  // Fetch this template only on export. Keep the browser WASM distribution
  // out of the editor's startup bundle and out of MCP's normal responses.
  const {outputFiles,metafile}=await build({entryPoints:['src/editor/offline.js'],bundle:true,minify:true,write:false,metafile:true,
    legalComments:'inline',supported:{'inline-script':false}})
  for(const path of Object.keys(metafile.inputs)){
    if(/^(generated|knowledge|src\/intelligence)\//.test(path))throw Error(`Offline viewer must not bundle ${path}`)
  }
  const runtime=outputFiles[0].text.replaceAll('\r\n','\n')
  const hash=createHash('sha256').update(runtime).digest('base64')
  const panel=read('public/index.html').match(/<dialog id="explorer"[\s\S]*?<\/dialog>/)[0]
    .replace(/<button id="closeExplore".*?<\/button>/,'')
    .replace('<div id="exploreList">','<details id="viewerLinks"><summary>References</summary></details><div id="exploreList">')
  const styles=read('public/style.css')
  const shared=[...styles.matchAll(/\/\* offline:\w+ \*\/([\s\S]*?)\/\* offline:end \*\//g)].map(m=>m[1])
  if(shared.length!==2)throw Error('Expected shared base and Explore styles in public/style.css.')
  const font=readFileSync('public/inter.woff2').toString('base64')
  const notices=['@d2lang/d2/LICENSE.txt','@d2lang/d2/THIRD_PARTY_NOTICES.txt','@fontsource-variable/inter/LICENSE','dompurify/LICENSE','lucide/LICENSE']
    .map(path=>path+'\n'+read('node_modules/'+path)).join('\n').replaceAll('<','&lt;')
  writeFileSync('public/offline.html',`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}' 'wasm-unsafe-eval'; worker-src data:; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer"><title>AzWeave · Explore</title>
<style>
@font-face{font-family:Inter;src:url(data:font/woff2;base64,${font})}
${shared.join('\n')}
${read('public/studio.css')}
body.studio{--bar:0px;--rail:0px}
.panelHead{display:flex;align-items:center;gap:6px}
.panelHead h2{margin:0;min-width:0;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
#explorer{font:inherit}
#exploreTitle::before{content:"";display:inline-block;vertical-align:middle;width:36px;height:16px;margin-right:8px;background:url("${embeddedMark}") center/contain no-repeat}
#viewerLinks{margin-top:12px}
#viewerLinks a{display:block;color:var(--accent);padding:6px 4px;overflow-wrap:anywhere}
</style></head><body class="studio">${panel}
<noscript>Enable JavaScript to explore this diagram offline.</noscript>
<template id="licenses">D2 source: https://github.com/d2lang/d2 (MPL 2.0)
${notices}</template>
<script type="application/json" id="viewerGraph"><!--AZWEAVE_GRAPH--></script>
<script>${runtime}</script></body></html>`)
}
