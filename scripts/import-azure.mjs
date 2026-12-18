// Run with the extracted Azure_Public_Service_Icons/Icons folder from
// https://learn.microsoft.com/azure/architecture/icons/ (Microsoft, V25).
import {readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {basename,dirname,join} from 'node:path'
const root=process.argv[2]
const catalog=new Map()
for(const file of readdirSync(root,{recursive:true}).sort()){
  if(!file.endsWith('.svg'))continue
  const title=basename(file,'.svg').replace(/^.*?icon-service-/i,'').replaceAll('-',' ').trim()
  const key=title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
  const category=dirname(file)
  if(catalog.has(key)){
    catalog.get(key).categories.push(category)
    continue
  }
  const svg=readFileSync(join(root,file),'utf8')
  if(/<script|<foreignObject|(?:href|src)\s*=\s*["']https?:/i.test(svg))throw Error(file)
  catalog.set(key,{key,title,categories:[category],src:'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64')})
}
writeFileSync('generated/azure.json',JSON.stringify([...catalog.values()]))
console.log(`${catalog.size} Azure icons`)
