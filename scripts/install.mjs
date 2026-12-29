// `npm ci` for a checkout behind a company npm feed that lags the public
// registry. The lockfile pins the D2 release tested here. Where a feed does
// not offer it yet, install the earlier 0.5 release and put the lockfile back.
import fs from 'node:fs'
import {spawn} from 'node:child_process'

const d2='@d2lang/d2',fallback='0.5.0'
const lockfile=new URL('../package-lock.json',import.meta.url)

const npmCi=()=>new Promise(resolve=>{
  let errors=''
  const child=spawn('npm ci',{cwd:new URL('..',import.meta.url),shell:true,stdio:['inherit','inherit','pipe']})
  child.stderr.on('data',chunk=>{errors+=chunk;process.stderr.write(chunk)})
  child.on('close',code=>resolve({code,errors}))
})

// Ctrl+C reaches npm too. Stay alive so the lockfile is put back.
process.on('SIGINT',()=>{})

const original=fs.readFileSync(lockfile,'utf8')
let {code,errors}=await npmCi()
const lock=JSON.parse(original),locked=lock.packages['node_modules/'+d2]
if(code&&locked.version!==fallback&&/@d2lang(\/|%2f)d2/i.test(errors)){
  console.log(`\nThis npm feed did not provide D2 ${locked.version}. Trying D2 ${fallback}.\n`)
  try{
    // Without an address or checksum, npm asks the feed for this version.
    lock.packages['node_modules/'+d2]={...locked,version:fallback,resolved:undefined,integrity:undefined}
    fs.writeFileSync(lockfile,JSON.stringify(lock,null,2)+'\n')
    ;({code}=await npmCi())
  }finally{fs.writeFileSync(lockfile,original)}
  if(!code)console.log(`\nInstalled D2 ${fallback} in place of ${locked.version}. TALA layouts are slower with it.`)
}
process.exitCode=code??1
