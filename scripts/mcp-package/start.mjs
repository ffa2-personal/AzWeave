#!/usr/bin/env node
// Starts the AzWeave MCP server from its npm package. Standard output belongs
// to the MCP protocol, so anything said here goes to standard error.
import fs from 'node:fs'
import {spawn} from 'node:child_process'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {blankIcon} from './blank-icon.mjs'

const here=import.meta.dirname,[major,minor]=process.versions.node.split('.').map(Number)
if(major<22||major===22&&minor<12){
  console.error(`AzWeave needs Node.js 22.12 or later. This is ${process.version}.`)
  process.exit(1)
}
process.env.AZWEAVE_DIR||=join(homedir(),'Documents','AzWeave')
fs.mkdirSync(process.env.AZWEAVE_DIR,{recursive:true})

// The package holds no Microsoft artwork. Fetch it from Microsoft once, but
// never hold up the assistant: a slow download finishes for the next start.
const ready=()=>['azure.json','microsoft.json'].every(name=>!fs.readFileSync(join(here,'generated',name),'utf8').includes(blankIcon))
if(!ready()){
  console.error('AzWeave is getting the Microsoft icons for the first time.')
  await new Promise(resolve=>{
    const child=spawn(process.execPath,[join(here,'scripts','icons.mjs')],{cwd:here,stdio:'ignore',windowsHide:true})
    const timer=setTimeout(resolve,15_000)
    const done=()=>{clearTimeout(timer);resolve()}
    child.once('error',done)
    child.once('exit',done)
    child.unref()
  })
  if(!ready())console.error('The icons are not available yet. Drawings leave them blank and everything else works. AzWeave tries again at the next start.')
}
await import('./mcp.mjs')
// npx stays between the assistant and this process, so a closed connection is
// the only sign that the assistant has gone.
process.stdin.once('close',()=>process.exit())
process.stdin.once('end',()=>process.exit())
