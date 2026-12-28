import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync,execSync} from 'node:child_process'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {unzipSync} from 'fflate'
import {blankIcon} from '../src/core/blank-icon.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const json=path=>JSON.parse(fs.readFileSync(join(root,path),'utf8'))
// The Node.js that runs Studio, so nobody has to install it. Update the
// version and the checksum of its win-x64 ZIP together, from
// https://nodejs.org/dist/vVERSION/SHASUMS256.txt.
export const node={version:'24.24.0',sha256:'97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'}
// What an installation needs to prepare and run Studio and the MCP server.
// Tests, hosting, specs and release tooling stay out.
const keep=/^(?:(?:server|mcp)\.mjs|package(?:-lock)?\.json|LICENSE|THIRD_PARTY_NOTICES\.md|(?:bin|src|schemas|knowledge|examples|public)\/.+|docs\/[^/]+\.md|scripts\/(?:build|build-viewer|icons|import-azure|import-microsoft)\.mjs)$/
const artwork=['generated/azure.json','generated/microsoft.json']
const sizes=[16,32,48,256]

// The logo as a Windows icon. Small sizes are bitmaps, which every part of
// Windows reads, and the largest is a PNG.
async function icon(){
  const {Resvg,initWasm}=await import('@resvg/resvg-wasm')
  await initWasm(fs.readFileSync(fileURLToPath(import.meta.resolve('@resvg/resvg-wasm/index_bg.wasm'))))
  const svg=fs.readFileSync(join(root,'public/logo.svg'),'utf8')
  const images=sizes.map(size=>{
    const drawing=new Resvg(svg,{fitTo:{mode:'width',value:size}}).render()
    if(size===256)return Buffer.from(drawing.asPng())
    // A bottom-up BGRA bitmap, followed by an empty transparency mask.
    const head=Buffer.alloc(40),pixels=Buffer.alloc(size*size*4),mask=Buffer.alloc(Math.ceil(size/32)*4*size)
    head.writeUInt32LE(40,0)
    head.writeInt32LE(size,4)
    head.writeInt32LE(size*2,8)
    head.writeUInt16LE(1,12)
    head.writeUInt16LE(32,14)
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const from=(y*size+x)*4,to=((size-1-y)*size+x)*4,[r,g,b,a]=drawing.pixels.subarray(from,from+4)
      // The renderer multiplies colour by opacity; a bitmap stores it plain.
      pixels.set(a?[b,g,r].map(c=>Math.min(255,Math.round(c*255/a))).concat(a):[0,0,0,0],to)
    }
    return Buffer.concat([head,pixels,mask])
  })
  const head=Buffer.alloc(6+16*images.length)
  head.writeUInt16LE(1,2)
  head.writeUInt16LE(images.length,4)
  let offset=head.length
  images.forEach((image,i)=>{
    const at=6+16*i
    head.writeUInt8(sizes[i]%256,at)
    head.writeUInt8(sizes[i]%256,at+1)
    head.writeUInt16LE(1,at+4)
    head.writeUInt16LE(32,at+6)
    head.writeUInt32LE(image.length,at+8)
    head.writeUInt32LE(offset,at+12)
    offset+=image.length
  })
  return Buffer.concat([head,...images])
}

// Node.js and its license from the official ZIP, kept in `cache` between builds.
async function runtime(cache){
  const name=`node-v${node.version}-win-x64`,path=join(cache,name+'.zip')
  if(!fs.existsSync(path)){
    const res=await fetch(`https://nodejs.org/dist/v${node.version}/${name}.zip`,{signal:AbortSignal.timeout(300_000)})
    if(!res.ok)throw Error(`Could not download ${name}.zip: HTTP ${res.status}.`)
    fs.mkdirSync(cache,{recursive:true})
    fs.writeFileSync(path,new Uint8Array(await res.arrayBuffer()))
  }
  const data=fs.readFileSync(path)
  if(createHash('sha256').update(data).digest('hex')!==node.sha256){
    fs.rmSync(path)
    throw Error(`Unexpected ${name}.zip checksum.`)
  }
  const files=unzipSync(data,{filter:file=>[`${name}/node.exe`,`${name}/LICENSE`].includes(file.name)})
  return {exe:files[`${name}/node.exe`],license:files[`${name}/LICENSE`]}
}

// Lays out an installation in `out/stage` and returns that folder. It holds the
// tracked source, never a library, and icon names without Microsoft artwork.
// `modules` and `runtime` can be left out to check the layout quickly.
export async function stageWindows(out,{modules=true,runtime:withNode=true}={}){
  const stage=join(resolve(out),'stage')
  fs.rmSync(stage,{recursive:true,force:true})
  const put=(path,data)=>{
    fs.mkdirSync(dirname(join(stage,path)),{recursive:true})
    fs.writeFileSync(join(stage,path),data)
  }
  const tracked=execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8'}).split('\0').filter(path=>keep.test(path))
  for(const path of tracked)put(path,fs.readFileSync(join(root,path)))
  // Icon names let Studio start, search and validate before the artwork arrives.
  for(const path of artwork)put(path,JSON.stringify(json(path).map(icon=>({...icon,src:blankIcon}))))
  put('start.mjs',fs.readFileSync(join(root,'scripts/windows/start.mjs')))
  put('azweave.ico',await icon())
  if(modules){
    execSync('npm ci --omit=dev --ignore-scripts --no-audit --no-fund',{cwd:stage,stdio:['ignore','ignore','inherit']})
    // Used only by the icon script, so it is a development dependency here.
    fs.cpSync(join(root,'node_modules/fflate'),join(stage,'node_modules/fflate'),{recursive:true})
  }
  if(withNode){
    const {exe,license}=await runtime(join(resolve(out),'cache'))
    put('node.exe',exe)
    put('licenses/Node.js.txt',license)
  }
  return stage
}

// Compiles the staged files into the setup program with Inno Setup 6.
export function compileWindows(stage,out){
  const local=name=>join(process.env[name]||'','Inno Setup 6','ISCC.exe')
  const iscc=[process.env.ISCC,local('ProgramFiles(x86)'),local('ProgramFiles'),join(process.env.LOCALAPPDATA||'','Programs','Inno Setup 6','ISCC.exe')].find(path=>path&&fs.existsSync(path))
  if(!iscc)throw Error('Inno Setup 6 was not found. Install it from https://jrsoftware.org/isdl.php or set ISCC to the path of ISCC.exe.')
  const {version}=json('package.json')
  execFileSync(iscc,['/Q',`/DVersion=${version}`,`/DNumeric=${version.match(/^\d+\.\d+\.\d+/)[0]}`,`/DStage=${stage}`,`/DOutput=${resolve(out)}`,
    join(root,'scripts/windows/azweave.iss')],{stdio:'inherit'})
  return join(resolve(out),`AzWeave-Setup-${version}.exe`)
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  if(process.platform!=='win32')throw Error('The installer is built on Windows.')
  const path=compileWindows(await stageWindows('dist-windows'),'dist-windows')
  console.log(`Built ${path} (${(fs.statSync(path).size/1e6).toFixed(1)} MB)`)
}
