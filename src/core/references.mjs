// Plain Mermaid comments keep links portable across editors and diagram types.
export function reference({url,title,node}){
  let parsed
  try{parsed=new URL(url)}catch{}
  if(!parsed||!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password)
    throw Error('Enter an HTTP or HTTPS address without embedded credentials.')
  if(typeof title!=='string'||!title.trim()||title.length>160)throw Error('Provide a short link title.')
  if(node!=null&&typeof node!=='string')throw Error('Invalid node ID.')
  return {title:title.trim(),url:parsed.href,...(node?{node}:{})}
}

export function references(text){
  const result=[]
  for(const match of text.matchAll(/^[ \t]*(?:%%|#) @ref ([^\r\n]+)/gm)){
    try{
      const ref=reference(JSON.parse(match[1]))
      result.push({...ref,from:match.index,to:match.index+match[0].length})
    }catch{/* Leave incomplete comments editable without making them clickable. */}
  }
  return result
}
export const refLine=(data,d2=false)=>(d2?'#':'%%')+' @ref '+JSON.stringify(reference(data))
export const appendRef=(text,data,d2=false)=>text+(text.endsWith('\n')?'':'\n')+refLine(data,d2)+'\n'

export const learn={
  'Microsoft Fabric':'fabric/fundamentals/microsoft-fabric-overview',
  'OneLake':'fabric/onelake/onelake-overview',
  'Lakehouse':'fabric/data-engineering/lakehouse-overview',
  'Data Agent':'fabric/data-science/concept-data-agent',
  'Microsoft Foundry':'azure/foundry/what-is-foundry',
  'Foundry Agent Service':'azure/foundry/agents/overview',
  'Power BI':'power-bi/fundamentals/power-bi-overview',
  'Microsoft Purview':'purview/purview',
  'Microsoft Entra ID':'entra/fundamentals/whatis',
  'Data Factories':'azure/data-factory/introduction',
  'Storage Accounts':'azure/storage/common/storage-account-overview',
  'SQL Database':'azure/azure-sql/database/sql-database-paas-overview',
  'Function Apps':'azure/azure-functions/functions-overview',
  'Kubernetes Services':'azure/aks/what-is-aks'
}
export const learnUrl=title=>Object.hasOwn(learn,title)?'https://learn.microsoft.com/en-us/'+learn[title]:undefined
