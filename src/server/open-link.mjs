import fs from 'node:fs'
import {spawn} from 'node:child_process'
import {join} from 'node:path'
import {homedir,tmpdir} from 'node:os'

const prefix='azweave-link-',lifetime=60_000
const opener=()=>process.env.AZWEAVE_OPENER?JSON.parse(process.env.AZWEAVE_OPENER):
  [process.platform==='win32'?'explorer.exe':process.platform==='darwin'?'open':'xdg-open']
// Ubuntu's Firefox is a snap: it cannot read /tmp or hidden folders.
const parent=()=>process.platform==='linux'?homedir():tmpdir()
const pages=new Set()
const remove=folder=>{
  pages.delete(folder)
  try{fs.rmSync(folder,{recursive:true,force:true})}catch{/* The next call tries again. */}
}
process.on('exit',()=>pages.forEach(remove))

// A client that kills the server leaves its last page behind.
function sweep(){
  const place=parent()
  for(const name of fs.readdirSync(place))if(name.startsWith(prefix)&&!pages.has(join(place,name))){
    const folder=join(place,name),stat=fs.lstatSync(folder,{throwIfNoEntry:false})
    if(stat?.isDirectory()&&Date.now()-stat.mtimeMs>5*lifetime)remove(folder)
  }
}

// Systems limit the length of an address given to a program, so the browser
// opens a short private page that continues to the link.
export async function openLink(url){
  sweep()
  const folder=fs.mkdtempSync(join(parent(),prefix)),page=join(folder,'open.html')
  pages.add(folder)
  const address=JSON.stringify(url).replaceAll('<','\\u003c')
  fs.writeFileSync(page,`<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>Opening AzWeave Studio</title><p>Opening AzWeave Studio…</p><script>location.replace(${address})</script>\n`,{mode:0o600,flag:'wx'})
  const [program,...args]=opener()
  try{
    await new Promise((resolve,reject)=>{
      const child=spawn(program,[...args,page],{stdio:'ignore',detached:true})
      child.once('error',reject)
      // Windows Explorer reports failure even when it opens the page.
      if(process.platform==='win32')child.once('spawn',resolve)
      else{
        child.once('exit',code=>code?reject(Error('exit '+code)):resolve())
        setTimeout(resolve,2000).unref()
      }
      child.unref()
    })
  }catch{
    remove(folder)
    throw Error('No browser could be opened here. Call open_in_studio again with includeLink true and give the user the link.')
  }
  setTimeout(remove,lifetime,folder).unref()
}
