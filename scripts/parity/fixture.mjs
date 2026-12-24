import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {existsSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright-core'

export async function startServer(cwd,dir){
  const listener=createServer().listen(0,'127.0.0.1')
  await once(listener,'listening')
  const {port}=listener.address()
  await new Promise(resolve=>listener.close(resolve))
  const origin='http://127.0.0.1:'+port
  const env={...process.env,AZWEAVE_DIR:dir,AZWEAVE_PORT:String(port)}
  const server=spawn(process.execPath,['server.mjs'],{cwd,env,stdio:['ignore','pipe','inherit']})
  const closed=once(server,'exit')
  const stop=async()=>{
    if(server.exitCode===null&&server.signalCode===null)server.kill()
    await closed
  }
  try{
    const [line]=await Promise.race([once(server.stdout,'data'),closed.then(([code])=>{
      throw Error('Studio exited before listening, code '+code)
    })])
    if(!line.toString().includes(origin))throw Error('Unexpected Studio origin')
    return {env,origin,stop}
  }catch(error){await stop();throw error}
}

// Every scenario gets its own library, server and browser profile. All fixture
// files, exports and downloads are disposable, including on an assertion failure.
export async function exercise(name,run){
  const base=mkdtempSync(join(tmpdir(),'azweave-parity-'))
  const dir=join(base,'library')
  const executablePath=[process.env.AZWEAVE_BROWSER,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome'
  ].find(file=>file&&existsSync(file))
  let server,browser
  try{
    mkdirSync(dir)
    server=await startServer(process.cwd(),dir)
    browser=await chromium.launch({executablePath})
    await run({base,dir,browser,...server})
    console.log('PASS',name)
  }finally{
    try{await browser?.close()}finally{
      try{await server?.stop()}finally{rmSync(base,{recursive:true,force:true,maxRetries:4})}
    }
  }
}
