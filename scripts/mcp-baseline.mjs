import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import {execFileSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'

const root=join(import.meta.dirname,'..')
// Replay the assumptions in AW-50. This is a test input, not a proposed design.
const web=`# azweave: 0.2
direction: right
web: Front end {service: azure.app-service}
api: API {service: azure.app-service; identity: system-assigned}
db: Database {service: azure.sql-database}
web -> api: Request {authentication: entra-id; protocol: HTTPS}
api -> db: Query {authentication: managed-identity; protocol: TDS}
`

// Keep the requirements and expected edges independent of the candidate.
const cases=[
  {id:'web',statement:'The front end must call the API.',text:web,src:'web',dst:'api',other:[{src:'api',dst:'db'}]},
  {id:'analytics',statement:'The report must read the dataset.',src:'report',dst:'dataset',
    text:'# azweave: 0.2\nreport: Report\ndataset: Dataset\nreport -> dataset: Read\n'}
]

async function probeProposals(call){
  const outcomes=[]
  for(const {id,statement,text,src,dst,other=[]} of cases){
    const spec={schemaVersion:1,requirements:[{id,statement,kind:'functional',
      priority:'mandatory',status:'proposed',acceptance:statement}],links:[]}
    const expectedEdges=[{src,dst},...other]
    const expectedNodes=[...new Set(expectedEdges.flatMap(e=>[e.src,e.dst]))]
    const missing=text.split('\n').filter(line=>!line.startsWith(src+' -> '+dst)).join('\n')
    for(const [stage,candidate] of [['brief',undefined],['intact',text],['missing',missing]]){
      const args={spec,...(candidate?{text:candidate}:{})}
      const proposal={map:{nodes:expectedNodes,edges:expectedEdges}}
      const result=await call('propose_design',{...args,proposal})
      const unmapped=await call('propose_design',{...args,proposal:{}})
      const control=candidate?await call('compile_azweave',{text:candidate,expectedNodes,expectedEdges}):null
      outcomes.push({id,stage,coverage:result.coverage,withoutMap:unmapped.coverage,independentMatch:control?.expectationsMet,canCreate:result.canCreate,errors:result.errors,
        expected:result.map?.edges?.map(e=>e.src+' -> '+e.dst),
        ordersAssumption:result.assumptions.some(a=>a.includes('Orders'))})
    }
  }
  return outcomes
}

export async function measureSession(readOnly,encoder){
  function measure(value){
    const text=typeof value==='string'?value:JSON.stringify(value)
    return {chars:text.length,bytes:Buffer.byteLength(text),tokens:encoder?.encode(text).length}
  }
  const dir=mkdtempSync(join(tmpdir(),'azweave-baseline-'))
  const client=new Client({name:'azweave-baseline',version:'1'})
  try{
    await client.connect(new StdioClientTransport({command:process.execPath,
      args:[join(root,'mcp.mjs'),...(readOnly?['--read-only']:[])],env:{AZWEAVE_DIR:dir}}))
    const {tools}=await client.listTools()
    const instructions=client.getInstructions()??''
    const calls=[]
    async function call(name,args={}){
      const result=await client.callTool({name,arguments:args})
      if(result.isError)throw Error(name+': '+result.content[0].text)
      // Count visible text once, excluding the duplicate structuredContent.
      calls.push({name,...measure(result.content.map(x=>x.text).join('\n'))})
      return result.structuredContent
    }
    await call('get_agent_guide')
    const draft={text:web,format:'azweave'}
    const compiled=await call('compile_azweave',{text:web,expectedNodes:['web','api','db'],
      expectedEdges:[{src:'web',dst:'api'},{src:'api',dst:'db'}]})
    const layout=await call('check_layout',draft)
    const review=await call('review_design',draft)
    const orders=await call('propose_design',{spec:readFileSync(join(root,'examples/Orders API.spec.json'),'utf8')})
    const controlStart=calls.length
    const proposals=await probeProposals(call)
    const probes=calls.splice(controlStart)
    const prompts=[]
    for(const brief of ['I need a web front end, an API and a SQL database for a customer.',
      'Only the web server calls the API.','The browser must call the API directly.',
      'Just sketch it, no questions.']){
      const result=await client.getPrompt({name:'design_architecture',arguments:{brief,format:'azweave',...(brief.startsWith('Just sketch')?{mode:'quick'}:{})}})
      prompts.push(result.messages.map(m=>m.content.text).join('\n').replace(JSON.stringify(brief),'<brief>'))
    }
    const selected=tools.filter(t=>calls.some(c=>c.name===t.name))
    return {readOnly,server:client.getServerVersion(),tools:tools.length,
      writes:tools.filter(t=>!t.annotations?.readOnlyHint).length,
      instructions:measure(instructions),descriptions:measure(tools.map(t=>t.description).join('')),
      eager:measure(tools),deferred:measure(selected),calls,
      promptTemplates:new Set(prompts).size,designerPrompt:prompts[0],
      web:{expectationsMet:compiled.expectationsMet,layout:layout.issues.length,findings:review.findings.map(f=>f.id),priorities:review.priorities},
      probes,proposals,orders:orders.canCreate,files:readdirSync(dir).length}
  }finally{
    try{await client.close()}finally{rmSync(dir,{recursive:true,force:true})}
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const tokenizer=process.argv.includes('--tokens')?'o200k_base':null
  const encoder=tokenizer?createRequire(import.meta.url)('js-tiktoken').getEncoding(tokenizer):null
  const modified=execFileSync('git',['diff','--name-only','HEAD','--','mcp.mjs','src','docs/AGENT_GUIDE.md'],{cwd:root,encoding:'utf8'}).trim().split('\n').filter(Boolean)
  const build=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim()
  console.log(JSON.stringify({build,modified,node:process.version,tokenizer,
    sessions:[await measureSession(false,encoder),await measureSession(true,encoder)]},null,2))
}
