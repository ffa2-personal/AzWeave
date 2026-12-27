import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {createHash} from 'node:crypto'
import {mkdtempSync,readdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import access from './parity/tools.json' with {type:'json'}

// The proposed starting set is an exposure model, never a permissions list.
export const startingSet=[
  'get_agent_guide','list_diagrams','read_diagram','inspect_diagram','service_catalog',
  'architecture_guidance','azweave_reference','compile_azweave','review_design','check_layout',
  'design_summary','open_in_studio','create_diagram','record_question','record_decision'
]

// Explicit paths through AW-50. Each list is a set of definitions, not a call trace.
// Never substitute a full overwrite for a targeted edit or save a diverged copy.
const research=['service_catalog','architecture_guidance','azweave_reference']
const checks=['review_design','check_layout']
const draft=[...research,'compile_azweave',...checks]
const existing=['read_diagram','inspect_diagram']
const paths={
  ambiguousWeb:['propose_design',...draft,'design_summary'],
  quickSketch:[...draft,'open_in_studio'],
  analytics:['propose_design',...draft,'create_diagram','inspect_diagram','open_in_studio'],
  changedRequirement:[...existing,'set_field','compile_azweave',...checks,'record_question'],
  concurrentStudioReturn:['compare_studio_copy','read_diagram'],
  d2Revision:[...existing,'d2_reference','validate_d2','rename_node',...checks],
  meetingReview:['list_diagrams','design_summary','review_design'],
  companionReview:['read_diagram','design_summary','review_design','evaluate_architecture']
}

async function list(readOnly){
  const dir=mkdtempSync(join(tmpdir(),'azweave-catalog-'))
  const client=new Client({name:'azweave-catalog-trial',version:'1'})
  try{
    const args=[join(import.meta.dirname,'..','mcp.mjs')]
    if(readOnly)args.push('--read-only')
    await client.connect(new StdioClientTransport({command:process.execPath,args,env:{AZWEAVE_DIR:dir}}))
    const tools=[]
    let cursor
    do{
      const page=await client.listTools({cursor})
      tools.push(...page.tools)
      cursor=page.nextCursor
    }while(cursor)
    if(readdirSync(dir).length)throw Error('Discovery changed the isolated library.')
    return {tools,server:client.getServerVersion()}
  }finally{
    try{await client.close()}finally{rmSync(dir,{recursive:true,force:true})}
  }
}

export function compareCatalog(tools,readOnly){
  const expected=new Set(readOnly?access.read:[...access.read,...access.write,...access.destructive])
  const available=new Set()
  for(const {name,annotations} of tools){
    if(!expected.has(name)||available.has(name))throw Error('Unexpected or duplicate tool: '+name)
    if(annotations?.readOnlyHint!==access.read.includes(name)||
       annotations?.destructiveHint!==access.destructive.includes(name))
      throw Error('Incorrect access hints: '+name)
    available.add(name)
  }
  for(const name of expected)if(!available.has(name))throw Error('Missing tool: '+name)
  const proposed=new Set(startingSet.filter(name=>available.has(name)))
  function size(names){
    const selected=tools.filter(tool=>names.has(tool.name))
    return {count:selected.length,bytes:Buffer.byteLength(JSON.stringify(selected))}
  }
  function scenario(requested){
    const permitted=requested.filter(name=>available.has(name))
    const blocked=requested.filter(name=>!available.has(name))
    const missing=permitted.filter(name=>!proposed.has(name))
    return {requested,blocked,missing,deferred:size(new Set(permitted)),expanded:size(new Set([...proposed,...missing]))}
  }
  const scenarios=Object.fromEntries(Object.entries(paths).map(([id,names])=>
    [id,scenario(['get_agent_guide',...names])]))
  return {readOnly,sha256:createHash('sha256').update(JSON.stringify(tools)).digest('hex'),
    full:size(available),proposed:size(proposed),scenarios,
    combined:scenario([...new Set(Object.values(scenarios).flatMap(row=>row.requested))])}
}

export async function catalogTrial(){
  const sessions=[]
  for(const readOnly of [false,true]){
    const {tools,server}=await list(readOnly)
    sessions.push({server,...compareCatalog(tools,readOnly)})
  }
  return {
    method:'Only SDK listTools is measured. Sizes are UTF-8 bytes of JSON arrays of unique tool definitions.',
    limits:'Modeled paths, no user task execution. No inference about client discovery, time, correctness or tokens. Excludes instructions, results, discovery overhead and manual Studio use.',
    paths:'Web and analytics assume a v1 companion. Quick sketch opens an unsaved draft. Changed requirement uses a targeted field edit. A concurrent return stops at comparison. D2 revision renames a node. Companion review evaluates an explicit mandatory private endpoint check.',
    keys:'blocked = unavailable by access mode. missing = permitted but outside proposed. deferred = only requested permitted definitions. expanded = proposed plus missing. combined counts each definition once across scenarios.',
    startingSet,sessions
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(await catalogTrial(),null,2))
