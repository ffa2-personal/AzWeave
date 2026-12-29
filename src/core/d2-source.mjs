export const isD2Name=name=>/\.d2$/i.test(name)
export const layoutOf=text=>text.match(/^# @layout (tala|elk|dagre)\s*$/m)?.[1]||'tala'
// .azweave drawings use the clear connector router unless the source opts out;
// .d2 drawings keep the layout engine's routes unless the source opts in.
export const routingOf=(text,semantic=false)=>text.match(/^# @routing (clear|engine)[ \t]*\r?$/m)?.[1]||(semantic?'clear':'engine')
// Edits keep the line ending the file already uses.
// A sequence is declared with `layout: sequence`. D2 removes the earlier
// `shape: sequence-diagram` and `shape: sequence_diagram` in 1.0; both still open.
export const sequenceHeader='layout: sequence'
export const sequenceLine=/^\s*(?:layout:\s*sequence|shape:\s*sequence[-_]diagram)\s*(?:#.*)?$/
// `attributes` are those of a compiled graph's root, or of one of its objects.
export const isSequence=attributes=>attributes?.layout?.value==='sequence'||!!attributes?.shape?.value?.startsWith('sequence')
export const eolOf=text=>text.includes('\r\n')?'\r\n':'\n'
export function setRouting(text,value,semantic=false){
  const code=text.replace(/^# @routing (clear|engine)[ \t]*\r?\n?/m,'')
  return value===(semantic?'clear':'engine')?code:`# @routing ${value}`+eolOf(text)+code
}
// Metadata comments hold one JSON object or array. Name the line and the
// comment when it cannot be read, so nothing is dropped or replaced unseen.
export function metadataJson(text,index,raw,name){
  let data
  try{data=JSON.parse(raw)}catch{}
  if(!data||typeof data!=='object')throw Error(`Line ${text.slice(0,index).split('\n').length}: Check the ${name} JSON in Code.`)
  return data
}
const manual=/^# @azweave (\{[^\r\n]*)$/m
export function pins(text){
  const line=text.match(manual)
  if(!line)return {}
  const data=metadataJson(text,line.index,line[1],'@azweave')
  return Object.fromEntries(Object.entries(data.positions||{}).filter(([,p])=>
    Array.isArray(p)&&p.length===2&&p.every(v=>Number.isFinite(v)&&Math.abs(v)<1e6)))
}
export function unpin(text){
  return text.replace(/^# @azweave \{[^\r\n]*\}[ \t]*(?:\r?\n|$)/m,'')
}
export const append=(text,line)=>text+(text.endsWith('\n')?'':eolOf(text))+line+eolOf(text)
export function pin(text,positions){
  return append(unpin(text),'# @azweave '+JSON.stringify({version:1,positions}))
}
export function unique(text,base){
  let id=base
  for(let i=2;new RegExp(`\\b${id}\\b`).test(text);i++)id=base+'_'+i
  return id
}
export const snippets={
  'Story boards':`layers: {
  $id_network: {
    direction: right
    gateway: Gateway {icon: "azure:api-management-services"}
    service: Service
    gateway -> service: HTTPS
  }
}
scenarios: {
  $id_proposed: {
    $id_dashboard: Power BI {icon: "fabric:power-bi"}
  }
}
steps: {
  $id_ingest: {
    $id_source: Azure SQL {icon: "azure:sql-database"}
    $id_lake: OneLake {icon: "fabric:onelake"}
    $id_source -> $id_lake: Ingest
  }
  $id_report: {
    $id_dashboard: Power BI {icon: "fabric:power-bi"}
    $id_lake -> $id_dashboard: Report
  }
}`,
  'Microsoft Fabric pipeline':`$id: Microsoft Fabric {
  lake: OneLake {icon: "fabric:onelake"}
  curated: Lakehouse {icon: "fabric:lakehouse"}
  report: Power BI {icon: "fabric:power-bi"}
  lake -> curated: Transform
  curated -> report: Serve
}`,
  'Azure API tier':`$id: Azure {
  gateway: API Management {icon: "azure:api-management-services"}
  app: Functions {icon: "azure:function-apps"}
  db: SQL Database {icon: "azure:sql-database"}
  gateway -> app: HTTPS
  app -> db: Managed identity
}`,
  'Markdown note':`$id: |md
  ## Design decision
  **Goal:** keep data private.

  - Use private endpoints
  - Authenticate with managed identity
|`,
  'Comparison table':`$id: ||md
  | Requirement | Proposed service |
  | --- | --- |
  | Governance | Microsoft Purview |
  | Reporting | Power BI |
||`,
  'SQL schema':`$id: Orders {
  shape: sql-table
  OrderId: bigint {constraint: primary-key}
  CustomerId: int {constraint: foreign-key}
  Total: decimal
}`,
  'SQL query':`$id: |sql
  SELECT CustomerId, SUM(Total) AS Revenue
  FROM Orders
  GROUP BY CustomerId;
|`,
  'KQL query':`$id: ||kql
  AppRequests
  | where TimeGenerated > ago(24h)
  | summarize Requests=count() by ResultCode
||`,
  'Python':`$id: |python
  orders = spark.read.table("Orders")
  orders.groupBy("Region").sum("Total").show()
|`,
  'Bicep':`$id: |bicep
  param location string = resourceGroup().location
  output region string = location
|`,
  'Network boundary':`$id: Virtual network {
  style.fill: "#EFF8FF"
  style.border-radius: 12
  app: Application subnet
  data: Private endpoint {icon: "azure:private-endpoints"}
  app -> data: TLS
}`,
  'Sequence':`$id: Request {
  layout: sequence
  client -> api: Request
  api -> db: Query
  db -> api: Results
  api -> client: Response
}`
}
export const starters={
  d2:'client: Client\napi: API\nclient -> api: HTTPS\n',
  fabric:`direction: right
${snippets['Microsoft Fabric pipeline'].replace('$id','platform')}
source: Azure SQL {icon: "azure:sql-database"}
source -> platform.lake: Ingest
# @ref {"title":"OneLake overview","url":"https://learn.microsoft.com/en-us/fabric/onelake/onelake-overview","node":"platform.lake"}
`,
  azure:`direction: right
client: Customer
${snippets['Azure API tier'].replace('$id','cloud')}
client -> cloud.gateway: HTTPS
# @ref {"title":"Azure Functions","url":"https://learn.microsoft.com/en-us/azure/azure-functions/functions-overview","node":"cloud.app"}
`,
  workshop:`${snippets['Markdown note'].replace('$id','decision')}
${snippets['Comparison table'].replace('$id','options')}
${snippets['SQL schema'].replace('$id','orders')}
${snippets['SQL query'].replace('$id','revenue')}
decision -> options
orders -> revenue
`
}
