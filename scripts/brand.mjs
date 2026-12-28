// Run from the repository root after npm ci. No network or system fonts.
import {readFileSync,writeFileSync} from 'node:fs'
import {initWasm,Resvg} from '@resvg/resvg-wasm'
import {symbol,wordmark,appIcon} from '../src/editor/brand.js'

await initWasm(readFileSync(new URL(import.meta.resolve('@resvg/resvg-wasm/index_bg.wasm'))))
const save=(name,data)=>writeFileSync('public/'+name,data)
for(const dark of [false,true]){
  const suffix=dark?'-dark.svg':'.svg'
  save('logo'+suffix,symbol(dark))
  save('wordmark'+suffix,wordmark(dark))
}
save('favicon.svg',appIcon)
function raster(name,svg,width){
  const renderer=new Resvg(svg,{fitTo:{mode:'width',value:width}})
  const image=renderer.render()
  try{save(name,image.asPng())}
  finally{image.free();renderer.free()}
}
const tile=appIcon.replace(' rx="14"','')
  .replace('<path fill="#5E90FF"', '<path fill="#41DFCC" d="M11 37 25 31 27 37 9 43Z"/><path fill="#5E90FF"')
for(const size of [180,192,512]){
  raster(size===180?'apple-touch-icon.png':'app-icon-'+size+'.png',tile,size)
}

// Render the social card from the same outlined artwork as the README.
const card=`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
<defs><pattern id="grid" width="30" height="30" patternUnits="userSpaceOnUse">
<circle cx="15" cy="15" r="1.5" fill="#cedaf3"/></pattern></defs>
<rect width="1200" height="630" fill="#f6f9ff"/>
<rect width="1200" height="630" fill="url(#grid)"/>
<g stroke="#aebfe4" stroke-width="3" fill="none">
<path d="M-5 135H315V75H675V135H1205M-5 495H495V555H915V495H1205"/>
</g>
<g fill="#164BFF"><circle cx="315" cy="135" r="8"/><circle cx="915" cy="495" r="8"/></g>
<g fill="#009B91"><circle cx="675" cy="75" r="8"/><circle cx="495" cy="555" r="8"/></g>
${wordmark().replace('<svg ','<svg x="138" y="254.5" width="924" height="121" ')}
</svg>`
raster('preview.png',card,1200)
