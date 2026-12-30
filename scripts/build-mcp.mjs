import fs from 'node:fs'
import {execSync} from 'node:child_process'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {blankIcon} from '../src/core/blank-icon.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const json=path=>JSON.parse(fs.readFileSync(join(root,path),'utf8'))
// Files the server reads while running, and what prepares its icons.
const extra=['LICENSE','THIRD_PARTY_NOTICES.md','docs/AGENT_GUIDE.md','docs/AZWEAVE.md','docs/D2.md','examples/Orders API.azweave','public/offline.html',
  'src/server/tala-worker.mjs', // Started as a worker, so the server's imports do not show it.
  'scripts/icons.mjs','scripts/import-azure.mjs','scripts/import-microsoft.mjs']
const artwork=['generated/azure.json','generated/microsoft.json']
// Used only by the icon scripts, so the server's imports do not show them.
const iconPackages=['fflate','@fabric-msft/svg-icons']
// Left to npm within the range in package.json, because some company feeds lag
// behind the version tested here. npm takes the newest one the feed offers.
const ranged=['@d2lang/d2']

// Packs the MCP server from its own source, with dependencies locked to the
// versions tested here. Returns the path of the .tgz.
export async function buildMcp(out){
  const {metafile}=await build({absWorkingDir:root,entryPoints:['mcp.mjs'],bundle:true,platform:'node',format:'esm',packages:'external',write:false,metafile:true,logLevel:'error'})
  const references=fs.readdirSync(join(root,'knowledge/reference-architectures')).map(name=>'knowledge/reference-architectures/'+name)
  const files=new Set([...Object.keys(metafile.inputs),...references,...extra])
  for(const path of [...artwork,'package.json'])files.delete(path)
  const packages=new Set(iconPackages)
  for(const {imports} of Object.values(metafile.outputs))for(const {path,external} of imports)
    if(external&&!path.startsWith('node:'))packages.add(path.match(/^(?:@[^/]+\/)?[^/]+/)[0])

  const stage=join(out,'stage')
  fs.rmSync(stage,{recursive:true,force:true})
  const put=(path,data)=>{
    fs.mkdirSync(dirname(join(stage,path)),{recursive:true})
    fs.writeFileSync(join(stage,path),data)
  }
  for(const path of files)put(path,fs.readFileSync(join(root,path)))
  // Icon names let search and validation work before the artwork arrives.
  for(const path of artwork)put(path,JSON.stringify(json(path).map(icon=>({...icon,src:blankIcon}))))
  for(const name of ['start.mjs','README.md'])put(name,fs.readFileSync(join(root,'scripts/mcp-package',name)))
  const {version,license,repository,engines,dependencies:declared}=json('package.json'),lock=json('package-lock.json')
  const dependencies=Object.fromEntries([...packages].sort().map(name=>[name,ranged.includes(name)?declared[name]:lock.packages['node_modules/'+name].version]))
  const manifest={name:'azweave-mcp',version,description:'AzWeave MCP server: draft and check Azure architecture diagrams, then open them in Studio at azweave.com.',
    type:'module',license,repository,homepage:'https://azweave.com',engines,bin:{'azweave-mcp':'start.mjs'},dependencies}
  put('package.json',JSON.stringify(manifest,null,2)+'\n')
  // npm keeps the locked versions and drops the packages the server doesn't use.
  put('package-lock.json',JSON.stringify({...lock,name:manifest.name,version,packages:{...lock.packages,'':{name:manifest.name,version,license,engines,bin:manifest.bin,dependencies}}}))
  const npm=args=>execSync('npm '+args,{cwd:stage,encoding:'utf8',stdio:['ignore','pipe','inherit']})
  npm('install --package-lock-only --ignore-scripts --no-audit --no-fund --prefer-offline')
  const shrinkwrap=JSON.parse(fs.readFileSync(join(stage,'package-lock.json'),'utf8'))
  for(const name of ranged)delete shrinkwrap.packages['node_modules/'+name]
  put('npm-shrinkwrap.json',JSON.stringify(shrinkwrap,null,2)+'\n')
  fs.rmSync(join(stage,'package-lock.json'))
  const [{filename}]=JSON.parse(npm('pack --json --ignore-scripts --pack-destination ..'))
  fs.rmSync(stage,{recursive:true,force:true})
  return join(resolve(out),filename)
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const path=await buildMcp('dist-mcp')
  console.log(`Built ${path} (${(fs.statSync(path).size/1e6).toFixed(1)} MB)`)
}
