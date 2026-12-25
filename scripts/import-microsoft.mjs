// The Power Platform and Entra archives linked in README.md are extracted
// under the directory passed as the argument. Fabric comes from npm.
import {readFileSync,readdirSync,renameSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=process.argv[2]
const catalog=[]
function add(pack,title,key,path){
  const svg=readFileSync(path,'utf8')
  if(!svg.includes('<svg')||/<script|<foreignObject|(?:href|src)\s*=\s*["']https?:/i.test(svg))throw Error(path)
  if(catalog.some(item=>item.pack===pack&&item.key===key))throw Error(`Duplicate icon: ${pack}:${key}`)
  catalog.push({pack,title,key,src:'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64')})
}
const slug=text=>text.toLowerCase().replaceAll(' ','-')
// npm may install the package beside this one instead of inside it.
const fabric=fileURLToPath(new URL('svg',import.meta.resolve('@fabric-msft/svg-icons')))
const titles={
  fabric:'Microsoft Fabric',one_lake:'OneLake',power_bi:'Power BI',purview:'Microsoft Purview',
  copilot:'Microsoft Copilot',event_house:'Eventhouse',dataflow_gen2:'Dataflow Gen2',
  postgre_sql_database:'PostgreSQL Database',spark_job_direction:'Spark Job Definition',
  kql_queryset:'KQL Queryset',graph_queryset:'Graph Queryset'
}
for(const file of readdirSync(fabric).sort()){
  const match=file.match(/^(.+?)_(48_color|64_item|64_non-item|64|16_multi-color)\.svg$/)
  if(!match)continue
  const [,base,variant]=match
  if(['generic_placeholder','sample','rayfin'].includes(base))continue
  let title=titles[base]||base.split('_').map(w=>['kql','sql','rdl'].includes(w)?w.toUpperCase():w[0].toUpperCase()+w.slice(1)).join(' ')
  let key=base.replaceAll('_','-').replace('one-lake','onelake').replace('event-house','eventhouse').replace('spark-job-direction','spark-job-definition')
  if(variant==='64_item'&&['data_factory','data_warehouse'].includes(base)){
    key+='-item'
    title+=' (Item)'
  }
  if(base==='event_house'&&variant==='64_non-item')continue
  add('fabric',title,key,join(fabric,file))
}
for(const title of ['Agent 365','Copilot Studio','AI Builder','Dataverse','Power Apps','Power Automate','Power Pages','Power Platform']){
  const dir=['Agent 365','Copilot Studio'].includes(title)?root:join(root,'Power Platform')
  add('power',title,slug(title),join(dir,title.replaceAll(' ','')+'_scalable.svg'))
}
const entra=join(root,'Microsoft Entra architecture icons - Oct 2023','Microsoft Entra color icons SVG')
for(const file of readdirSync(entra).filter(file=>file.endsWith('.svg'))){
  const title=file.replace(/( color icon)?\.svg$/,'').replace(' Product Family','')
  add('entra',title,slug(title.replace('Microsoft ','')),join(entra,file))
}
// A server that starts meanwhile reads the old catalog or the new one, never a part.
const part=`generated/microsoft.json.${process.pid}.tmp`
writeFileSync(part,JSON.stringify(catalog))
renameSync(part,'generated/microsoft.json')
for(const pack of ['fabric','power','entra'])console.log(pack,catalog.filter(i=>i.pack===pack).length)
