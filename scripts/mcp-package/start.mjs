#!/usr/bin/env node
// Starts the AzWeave MCP server from its npm package. Standard output belongs
// to the MCP protocol, so anything said here goes to standard error.
import fs from 'node:fs'
import {spawn} from 'node:child_process'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {blankIcon} from './src/core/blank-icon.mjs'

const here=import.meta.dirname,[major,minor]=process.versions.node.split('.').map(Number)
if(major<22||major===22&&minor<12){
  console.error(`AzWeave needs Node.js 22.12 or later. This is ${process.version}.`)
  process.exit(1)
}
process.env.AZWEAVE_DIR||=join(homedir(),'Documents','AzWeave')
fs.mkdirSync(process.env.AZWEAVE_DIR,{recursive:true})

// The package holds no Microsoft artwork. Fetch it from Microsoft for the next
// start. Never wait: some networks don't answer, and assistants soon give up.
const ready=['azure.json','microsoft.json'].every(name=>!fs.readFileSync(join(here,'generated',name),'utf8').includes(blankIcon))
if(!ready){
  console.error('AzWeave is getting the Microsoft icons. Drawings leave them blank until the next start.')
  spawn(process.execPath,[join(here,'scripts','icons.mjs')],{cwd:here,stdio:'ignore',windowsHide:true,detached:true}).on('error',()=>{}).unref()
}
await import('./mcp.mjs')
// npx stays between the assistant and this process, so a closed connection is
// the only sign that the assistant has gone.
process.stdin.once('close',()=>process.exit())
process.stdin.once('end',()=>process.exit())
