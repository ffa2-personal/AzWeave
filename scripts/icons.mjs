// Download once, at build time. No artwork or archives are committed to Git.
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {unzipSync} from 'fflate'

const archives=[
  ['azure.zip','https://arch-center.azureedge.net/icons/Azure_Public_Service_Icons_V25.zip',
    'f293d99252b3638557dd08ccbff9f2529083473d39b373fb2af29a7200351339'],
  ['power.zip','https://download.microsoft.com/download/498606aa-6d27-4f13-aa5c-1401078c153b/Power-Platform-icons-scalable.zip',
    'd5abafebbce553690caf7b42dd14b8335bf2c0dfc09f46bd9ac8041187da2c3a'],
  ['entra.zip','https://download.microsoft.com/download/3/1/a/31a56038-856a-4489-88e4-ee5a1c4352be/Microsoft%20Entra%20architecture%20icons%20-%20Oct%202023.zip',
    '4e07536706a2d092e6524e5417e2c861333fdbdb41c36f78d44dfa07ccc5eedc']
]
const temp=mkdtempSync(join(tmpdir(),'azweave-icons-'))
const local=process.env.AZWEAVE_ICON_ARCHIVES
console.log('Preparing Microsoft icons for architecture diagrams. See THIRD_PARTY_NOTICES.md for terms.')
try{
  for(const [archive,url,hash] of archives){
    let data
    if(local)data=readFileSync(join(local,archive))
    else{
      const res=await fetch(url,{signal:AbortSignal.timeout(60000)})
      if(!res.ok)throw Error(`Could not download ${archive}: HTTP ${res.status}. See docs/INSTALL.md.`)
      data=new Uint8Array(await res.arrayBuffer())
    }
    if(createHash('sha256').update(data).digest('hex')!==hash)throw Error(`Unexpected ${archive} checksum. See docs/INSTALL.md.`)
    for(const [name,bytes] of Object.entries(unzipSync(data,{filter:f=>f.name.endsWith('.svg')}))){
      if(/(^\/|\\|:|(^|\/)\.\.(\/|$))/.test(name))throw Error('Invalid archive path')
      const path=join(temp,name)
      mkdirSync(dirname(path),{recursive:true})
      writeFileSync(path,bytes,{flag:'wx'})
    }
  }
  mkdirSync('generated',{recursive:true})
  execFileSync(process.execPath,['scripts/import-azure.mjs',join(temp,'Azure_Public_Service_Icons','Icons')],{stdio:'inherit'})
  execFileSync(process.execPath,['scripts/import-microsoft.mjs',temp],{stdio:'inherit'})
}finally{rmSync(temp,{recursive:true,force:true})}
