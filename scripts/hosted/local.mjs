import fs from 'node:fs'
import net from 'node:net'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {join} from 'node:path'
import {tmpdir} from 'node:os'

// The local edition on an empty temporary library, for comparing answers.
export async function startLocal(){
  const probe=net.createServer().listen(0,'127.0.0.1')
  await once(probe,'listening')
  const {port}=probe.address()
  probe.close()
  await once(probe,'close')
  const dir=fs.mkdtempSync(join(tmpdir(),'azweave-hosted-'))
  const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,AZWEAVE_DIR:dir,AZWEAVE_PORT:String(port)},stdio:['ignore','pipe','inherit']})
  await once(child.stdout,'data')
  return {
    async run(action,data={}){
      const response=await fetch(`http://127.0.0.1:${port}/api/${action}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
      return response.ok?{value:await response.json()}:{error:await response.text()}
    },
    async close(){
      child.kill()
      await once(child,'exit')
      fs.rmSync(dir,{recursive:true,force:true,maxRetries:5})
    }
  }
}
