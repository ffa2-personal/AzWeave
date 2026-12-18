import {readFile,writeFile,rename,rm} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import catalog from '../knowledge/catalog.json' with {type:'json'}

const output=new URL('../knowledge/azure-types.json',import.meta.url)
const check=process.argv.includes('--check')
const repo='Azure/bicep-types-az'
async function download(url){
  const response=await fetch(url,{signal:AbortSignal.timeout(60000),redirect:'error'})
  if(!response.ok)throw Error(`${response.status} downloading ${url}`)
  return response.text()
}
const revision=process.env.AZWEAVE_BICEP_REVISION||
  JSON.parse(await download(`https://api.github.com/repos/${repo}/commits/main`)).sha
if(!/^[0-9a-f]{40}$/.test(revision))throw Error('Expected a full Bicep commit SHA.')
const base=`https://raw.githubusercontent.com/${repo}/${revision}/generated/`
const index=await download(base+'index.json')
const {resources}=JSON.parse(index)
const types=new Map()
for(const key of Object.keys(resources).sort()){
  if(!/^[\w.-]+\/[\w./-]+@\d{4}-\d\d-\d\d(?:-[\w.-]+)?$/.test(key))throw Error(`Unexpected resource: ${key}`)
  const [type,version]=key.split('@')
  const id=type.toLowerCase()
  if(!types.has(id))types.set(id,{type,versions:[]})
  const item=types.get(id)
  if(!item.versions.includes(version))item.versions.push(version)
}
if(types.size<1000)throw Error('Incomplete Bicep index.')
const rows=[...types.values()]
for(const row of rows)row.versions.sort().reverse()
const schemas={}
const loaded=new Map()
for(const type of [...new Set(catalog.services.flatMap(s=>s.resource?[s.resource.type]:[]))].sort()){
  const row=types.get(type.toLowerCase())
  const version=row?.versions.find(v=>v.length===10)
  if(!version)throw Error(`Missing stable definition for ${type}`)
  const key=Object.keys(resources).find(k=>k.toLowerCase()===`${type}@${version}`.toLowerCase())
  const ref=resources[key].$ref
  const match=/^([\w./-]+\/types\.json)#\/(\d+)$/.exec(ref)
  if(!match||ref.includes('..')||ref.startsWith('/'))throw Error(`Unexpected schema path for ${key}`)
  const [,path,id]=match
  if(!loaded.has(path))loaded.set(path,JSON.parse(await download(base+path)))
  const definitions=loaded.get(path)
  const resource=definitions[id]
  const body=definitions[resource?.body?.$ref?.slice(2)]
  if(resource?.name?.toLowerCase()!==key.toLowerCase()||!body?.properties)throw Error(`Unexpected schema for ${key}`)
  schemas[type]={version,ref,fields:Object.keys(body.properties).sort()}
}
const snapshot={revision,indexSha256:createHash('sha256').update(index).digest('hex'),schemas,types:rows}
console.log(`${rows.length} resource types, ${Object.keys(resources).length} API entries, ${Object.keys(schemas).length} mapped schemas at ${revision}`)
function serialize(){
  // One line per type keeps upstream changes reviewable in Git.
  const {types:records,...header}=snapshot
  return JSON.stringify(header,null,2).slice(0,-2)+',\n  "types": [\n    '+records.map(r=>JSON.stringify(r)).join(',\n    ')+'\n  ]\n}\n'
}
if(check){
  const previous=JSON.parse(await readFile(output,'utf8'))
  if(!isDeepStrictEqual(previous?.types,rows)||!isDeepStrictEqual(previous?.schemas,schemas)){
    const old=new Map(previous?.types.map(row=>[row.type,row.versions]))
    for(const row of rows){
      if(!isDeepStrictEqual(row.versions,old.get(row.type)))console.log(old.has(row.type)?'Changed':'Added',row.type)
      old.delete(row.type)
    }
    for(const type of old.keys())console.log('Removed',type)
    for(const type of Object.keys(schemas))if(!isDeepStrictEqual(previous?.schemas[type],schemas[type]))console.log('Schema changed',type)
    console.error(`Azure definitions changed. Review with AZWEAVE_BICEP_REVISION=${revision} npm run knowledge:sync`)
    if(process.argv.includes('--candidate'))await writeFile('azure-types.candidate.json',serialize(),{flag:'wx'})
    process.exitCode=1
  }
}else{
  const tmp=new URL(output.href+`.${process.pid}.tmp`)
  try{
    await writeFile(tmp,serialize(),{flag:'wx'})
    await rename(tmp,output)
  }finally{await rm(tmp,{force:true})}
}
