// The installer against a real npm and a small local registry that stands in
// for a company feed.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {execSync,spawn} from 'node:child_process'
import {createHash} from 'node:crypto'

function tarball(dir,version){
  const source=fs.mkdtempSync(join(dir,'pkg-'))
  fs.writeFileSync(join(source,'package.json'),JSON.stringify({name:'@d2lang/d2',version}))
  const file=execSync(`npm pack --pack-destination "${dir}"`,{cwd:source,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()
  return fs.readFileSync(join(dir,file))
}

// A checkout locked to D2 0.5.1, and a feed that offers only `versions`.
async function checkout(t,versions){
  const dir=fs.mkdtempSync(join(tmpdir(),'azweave-install-'))
  const packs=new Map([...new Set(['0.5.0','0.5.1',...versions])].map(version=>[version,tarball(dir,version)]))
  const integrity=version=>'sha512-'+createHash('sha512').update(packs.get(version)).digest('base64')
  const server=http.createServer((req,res)=>{
    const origin=`http://127.0.0.1:${server.address().port}`
    const path=decodeURIComponent(req.url)
    if(path==='/@d2lang/d2')return res.end(JSON.stringify({name:'@d2lang/d2','dist-tags':{latest:versions.at(-1)},
      versions:Object.fromEntries(versions.map(version=>[version,{name:'@d2lang/d2',version,
        dist:{tarball:`${origin}/@d2lang/d2/-/d2-${version}.tgz`,integrity:integrity(version)}}]))}))
    const version=path.match(/d2-([\d.]+)\.tgz$/)?.[1]
    if(versions.includes(version))return res.end(packs.get(version))
    res.statusCode=404
    res.end('{}')
  }).listen(0)
  await once(server,'listening')
  t.after(()=>{server.close();fs.rmSync(dir,{recursive:true,force:true})})
  const root=join(dir,'checkout')
  fs.mkdirSync(join(root,'scripts'),{recursive:true})
  fs.copyFileSync(new URL('../scripts/install.mjs',import.meta.url),join(root,'scripts/install.mjs'))
  const app={name:'app',version:'1.0.0',dependencies:{'@d2lang/d2':'^0.5.0'}}
  const files={
    'package.json':JSON.stringify(app,null,2)+'\n',
    'package-lock.json':JSON.stringify({name:'app',version:'1.0.0',lockfileVersion:3,requires:true,packages:{'':app,
      'node_modules/@d2lang/d2':{version:'0.5.1',resolved:'https://registry.npmjs.org/@d2lang/d2/-/d2-0.5.1.tgz',integrity:integrity('0.5.1')}}},null,2)+'\n'
  }
  for(const [name,text] of Object.entries(files))fs.writeFileSync(join(root,name),text)
  async function install(){
    const child=spawn(process.execPath,['scripts/install.mjs'],{cwd:root,env:{...process.env,
      npm_config_registry:`http://127.0.0.1:${server.address().port}/`,npm_config_cache:join(dir,'cache'),
      npm_config_fetch_retries:'0',npm_config_audit:'false',npm_config_fund:'false',npm_config_noproxy:'127.0.0.1'}})
    let output=''
    for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>output+=chunk)
    const [code]=await once(child,'close')
    return {code,output}
  }
  const installed=()=>JSON.parse(fs.readFileSync(join(root,'node_modules/@d2lang/d2/package.json'))).version
  const unchanged=()=>{
    for(const [name,text] of Object.entries(files))assert.equal(fs.readFileSync(join(root,name),'utf8'),text,name)
  }
  return {root,install,installed,unchanged}
}

test('installs the locked D2 when the feed has it',async t=>{
  const {install,installed,unchanged}=await checkout(t,['0.5.0','0.5.1'])
  const {code,output}=await install()
  assert.equal(code,0,output)
  assert.equal(installed(),'0.5.1')
  unchanged()
})

test('installs D2 0.5.0 from a feed without 0.5.1 and leaves the checkout unchanged',async t=>{
  const {install,installed,unchanged}=await checkout(t,['0.5.0'])
  const {code,output}=await install()
  assert.equal(code,0,output)
  assert.equal(installed(),'0.5.0')
  assert.match(output,/installed D2 0\.5\.0/i)
  unchanged()
})

test('fails, leaving the checkout unchanged, when the feed has neither',async t=>{
  const {install,unchanged}=await checkout(t,['0.4.0'])
  const {code}=await install()
  assert.notEqual(code,0)
  unchanged()
})
