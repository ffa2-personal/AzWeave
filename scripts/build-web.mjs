import {createHash} from 'node:crypto'
import fs from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'

const root=fileURLToPath(new URL('../',import.meta.url))
const read=path=>fs.readFileSync(join(root,path),'utf8')
const sha=data=>createHash('sha256').update(data).digest('hex').slice(0,16)
// Only these leave public/. index.html is rewritten below.
const copied=['logo.svg','preview.png','inter.woff2','mono.woff2']
// What search results and link previews show for the hosted site.
const message='Turn a customer conversation into a reviewable Azure recommendation'
const title=`AzWeave · ${message}`
const description=`${message}. No sign-in, and diagrams stay in your browser. An independent open-source project, not a Microsoft product.`
const about=[`<title>${title}</title>`,
  `<meta name="description" content="${description}">`,
  '<meta property="og:type" content="website">',
  '<meta property="og:url" content="https://azweave.com/">',
  `<meta property="og:title" content="${title}">`,
  `<meta property="og:description" content="${description}">`,
  '<meta property="og:image" content="https://azweave.com/preview.png">',
  '<meta name="twitter:card" content="summary_large_image">'].join('\n')
const wording=[
  ['<span>Saved locally</span>','<span>Saved in this browser</span>'],
  ['Diagrams saved in your local workspace.','Diagrams saved in this browser.'],
  ['Changed on disk','Changed in another tab'],
  ['Another editor or a connected assistant saved','Another tab saved'],
  ['Loading the version on disk keeps your edits in undo history. Keeping your version replaces the changes on disk.',
    'Loading the saved version keeps your edits in undo history. Keeping your version replaces the other tab’s changes.'],
  ['Load version on disk','Load saved version']
]
function replaceOnce(text,from,to){
  if(text.split(from).length!==2)throw Error(`Expected exactly one "${String(from).slice(0,60)}" in public/index.html.`)
  return text.replace(from,()=>to)
}
const bundle=options=>build({absWorkingDir:root,bundle:true,minify:true,write:false,metafile:true,legalComments:'none',
  platform:'browser',loader:{'.azweave':'text','.d2':'text'},...options})
// Only the version of this project's own package.json is public.
const publicPackage={name:'public-package',setup(api){
  api.onLoad({filter:/[\\/]package\.json$/},({path})=>path===join(root,'package.json')?
    {contents:JSON.stringify({version:JSON.parse(read('package.json')).version}),loader:'json'}:undefined)
}}
const hostedTransport={name:'hosted-transport',setup(api){
  api.onResolve({filter:/^\.\/transport\.js$/},({resolveDir})=>
    /[\\/]src[\\/]editor$/.test(resolveDir)?{path:join(root,'src/browser/transport.js')}:undefined)
}}

// The licence texts of every package whose code, fonts or artwork is served.
function licenses(metafiles){
  const packages=new Set(['node_modules/@fontsource-variable/inter','node_modules/@fontsource/jetbrains-mono','node_modules/@fabric-msft/svg-icons'])
  for(const {inputs} of metafiles)for(const path of Object.keys(inputs)){
    const at=path.lastIndexOf('node_modules/'),name=at<0?null:path.slice(at).match(/^node_modules\/(?:@[^/]+\/)?[^/]+/)?.[0]
    if(name)packages.add(path.slice(0,at)+name)
  }
  const texts=[...packages].sort().map(path=>{
    const files=fs.readdirSync(join(root,path)).filter(name=>/^(licen[sc]e|notice|third_party_notices)/i.test(name))
    const {license,homepage}=JSON.parse(read(path+'/package.json'))
    return `${path.slice(path.lastIndexOf('node_modules/')+13)}\n\n${files.length?files.map(name=>read(path+'/'+name)).join('\n'):`License: ${license}\n${homepage??''}`}`
  })
  return [read('THIRD_PARTY_NOTICES.md'),read('LICENSE'),...texts].join('\n'+'-'.repeat(72)+'\n')
}

// Writes the hosted edition: static files with no server, plugin or library.
export async function buildWeb(out){
  for(const path of [...copied.map(name=>'public/'+name),'public/offline.html','generated/azure.json'])
    if(!fs.existsSync(join(root,path)))throw Error(`Missing ${path}. Run npm run build first.`)
  const engine=await bundle({entryPoints:['src/browser/engine-worker.mjs'],format:'esm',plugins:[publicPackage]})
  const engineCode=engine.outputFiles[0].contents,engineName=`assets/engine-${sha(engineCode)}.js`
  const viewer=fs.readFileSync(join(root,'public/offline.html')),viewerName=`assets/offline-${sha(viewer)}.html`
  const app=await bundle({entryPoints:['src/editor/app.js'],plugins:[publicPackage,hostedTransport],
    define:{AZWEAVE_ENGINE:JSON.stringify('/'+engineName),AZWEAVE_VIEWER:JSON.stringify('/'+viewerName)}})
  const appCode=app.outputFiles[0].contents,appName=`assets/app-${sha(appCode)}.js`

  fs.rmSync(out,{recursive:true,force:true})
  fs.mkdirSync(join(out,'assets'),{recursive:true})
  fs.writeFileSync(join(out,engineName),engineCode)
  fs.writeFileSync(join(out,appName),appCode)
  fs.writeFileSync(join(out,viewerName),viewer)
  for(const name of copied)fs.copyFileSync(join(root,'public',name),join(out,name))
  fs.copyFileSync(join(root,'web/staticwebapp.config.json'),join(out,'staticwebapp.config.json'))
  fs.writeFileSync(join(out,'licenses.txt'),licenses([engine.metafile,app.metafile]))

  let html=read('public/index.html')
  const setup=html.match(/<dialog id="setup"[\s\S]*?<\/dialog>\r?\n?/)?.[0]
  if(!setup)throw Error('Expected the assistant setup dialog in public/index.html.')
  html=html.replace(setup,'')
  for(const [from,to] of wording)html=replaceOnce(html,from,to)
  html=replaceOnce(html,'<title>AzWeave · Architecture studio</title>',about)
  html=replaceOnce(html,'src="app.js"',`src="/${appName}"`)
  // A new page never pairs with styles cached from the version before it.
  html=html.replace(/href="([\w-]+\.css)"/g,(_,name)=>{
    const css=fs.readFileSync(join(root,'public',name))
    fs.writeFileSync(join(out,name),css)
    return `href="${name}?v=${sha(css)}"`
  })
  fs.writeFileSync(join(out,'index.html'),html)
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  await buildWeb('dist-web')
  console.log('Built dist-web')
}
