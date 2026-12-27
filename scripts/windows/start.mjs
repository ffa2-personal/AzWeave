// Starts Studio from the Windows installation, with the Node.js beside it.
import fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {blankIcon} from './src/core/blank-icon.mjs'

const here=import.meta.dirname
process.title='AzWeave'
process.chdir(here)
// The same folder as the MCP package, so an assistant and Studio share designs.
process.env.AZWEAVE_DIR||=join(homedir(),'Documents','AzWeave')

// A window that closes at once hides the reason, so wait for a key.
function stop(error){
  console.error(`\nAzWeave could not start: ${error?.message||error}\nSee https://github.com/ffa2-personal/AzWeave/blob/main/docs/INSTALL.md#troubleshooting`)
  if(!process.stdin.isTTY)process.exit(1)
  console.error('Press Enter to close this window.')
  process.stdin.resume().once('data',()=>process.exit(1))
}
process.on('uncaughtException',stop)

const run=script=>spawnSync(process.execPath,[join('scripts',script)],{cwd:here,stdio:['ignore','inherit','pipe'],encoding:'utf8'})
const blank=()=>['azure.json','microsoft.json'].some(name=>fs.readFileSync(join(here,'generated',name),'utf8').includes(blankIcon))
try{
  // The installer holds no Microsoft artwork. Studio's files are built around
  // the icons, so fetch them first and build once they are here.
  let arrived=false
  if(blank()){
    console.log('Getting the Microsoft icons. This needs the internet once and can take a minute.')
    const {status,stderr}=run('icons.mjs')
    arrived=status===0
    if(!arrived)console.log(`${stderr.match(/^Error: .*$/m)?.[0]||'The download failed.'}\nDrawings leave the icons blank for now. AzWeave tries again at the next start.`)
  }
  if(arrived||!fs.existsSync(join(here,'public','app.js'))){
    console.log('Preparing Studio.')
    const {status,stderr}=run('build.mjs')
    if(status)throw Error(stderr.trim().split('\n').pop()||'Studio could not be prepared.')
  }
  await import('./server.mjs')
}catch(e){stop(e)}
