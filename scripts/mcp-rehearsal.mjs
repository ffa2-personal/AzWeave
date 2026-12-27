// Rehearse AW-50 with a real assistant. Needs the Claude Code or Codex CLI and uses its account.
// node scripts/mcp-rehearsal.mjs <output folder> [scenario ...] [--client claude|codex] [--model name]
import {spawn} from 'node:child_process'
import {mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const root=join(import.meta.dirname,'..')
const fixture=name=>readFileSync(join(root,'examples',name),'utf8')
const brief='I need a web front end, an API and a SQL database for a customer.'
const meeting=[brief,
  'Only the web server calls the API. Give me your recommendation and draft it.',
  'What do I need to confirm with the customer?',
  'The customer just changed their mind: the browser must call the API directly.',
  'Yes, go ahead with that.']
const companion=()=>[`Is this draft ready to show the customer? Requirements companion:\n${fixture('Orders API private.spec.json')}\nDraft (.azweave):\n${
  fixture('Orders API.azweave').replace('protocol: TDS','protocol: TDS\n  connectivity: public')}`]

export const scenarios={
  meeting:{turns:()=>meeting},
  'meeting-eager':{turns:()=>meeting,eager:true},
  quick:{turns:()=>[brief+' Just sketch it, no questions.'],readOnly:true},
  companion:{turns:companion,readOnly:true}
}

// Each client returns the same shape: what the SE sees, the tools used and any errors.
// Never let a rehearsal publish a link, open a browser or load the user's own setup.
export const clients={
  claude:{model:'sonnet',
    start({server,cwd,session,model,eager}){
      const config=join(cwd,'mcp.json')
      writeFileSync(config,JSON.stringify({mcpServers:{azweave:server}}))
      const env={...process.env,ENABLE_TOOL_SEARCH:eager?'false':'true',CLAUDE_CODE_DISABLE_AUTO_MEMORY:'1'}
      for(const key of Object.keys(env))if(/^CLAUDECODE$|^CLAUDE_CODE_(SESSION|ENTRYPOINT|SSE)/.test(key))delete env[key]
      return {env,args:['-p','--output-format','stream-json','--verbose','--strict-mcp-config','--mcp-config',config,
        '--setting-sources','','--tools',eager?'':'ToolSearch','--allowedTools','mcp__azweave',
        '--disallowedTools','mcp__azweave__open_in_studio','--max-budget-usd','4','--model',model,
        ...(session?['--resume',session]:[])]}
    },
    read(events){
      const result=events.findLast(e=>e.type==='result'),init=events.find(e=>e.type==='system'&&e.subtype==='init')
      if(!result)return null
      const blocks=type=>events.filter(e=>e.type===type).flatMap(e=>Array.isArray(e.message.content)?e.message.content:[])
      return {session:result.session_id,failed:result.is_error,reason:result.is_error?String(result.result??result.subtype).slice(0,300):undefined,usage:result.usage,cost:result.total_cost_usd,
        client:init&&{version:init.claude_code_version,model:init.model,mcp:init.mcp_servers,tools:init.tools.length},
        text:blocks('assistant').filter(b=>b.type==='text').map(b=>b.text).join('\n\n'),
        tools:blocks('assistant').filter(b=>b.type==='tool_use').map(b=>b.name.replace('mcp__azweave__','')),
        toolErrors:blocks('user').filter(b=>b.type==='tool_result'&&b.is_error).map(b=>JSON.stringify(b.content).slice(0,300))}
    }},
  codex:{model:'gpt-6.3-astra',
    start({server,session,model}){
      const set=Object.entries({approval_policy:'never',sandbox_mode:'read-only',model_reasoning_effort:'medium',
        'mcp_servers.azweave.command':server.command,'mcp_servers.azweave.args':server.args,
        'mcp_servers.azweave.env.AZWEAVE_DIR':server.env.AZWEAVE_DIR,'mcp_servers.azweave.required':true,
        'mcp_servers.azweave.default_tools_approval_mode':'approve','mcp_servers.azweave.disabled_tools':['open_in_studio']})
        .flatMap(([key,value])=>['-c',key+'='+JSON.stringify(value)])
      const off=['apps','plugins','remote_plugin','browser_use','browser_use_external','computer_use','shell_tool',
        'memories','multi_agent','hooks','image_generation'].flatMap(name=>['--disable',name])
      return {env:process.env,args:['exec',...(session?['resume']:[]),'--json','--ignore-user-config','--ignore-rules',
        '--skip-git-repo-check','--web-search','disabled','-m',model,...off,...set,...(session?[session]:[]),'-']}
    },
    read(events,{model}){
      const done=events.findLast(e=>e.type==='turn.completed'||e.type==='turn.failed')
      if(!done)return null
      const items=events.filter(e=>e.type==='item.completed').map(e=>e.item)
      const calls=items.filter(i=>!['agent_message','reasoning','error'].includes(i.type))
      return {session:events.find(e=>e.type==='thread.started')?.thread_id,failed:done.type==='turn.failed',reason:done.error?.message,usage:done.usage,
        client:{model},text:items.filter(i=>i.type==='agent_message').map(i=>i.text).join('\n\n'),
        tools:calls.map(i=>i.type==='mcp_tool_call'?(i.server==='azweave'?'':i.server+':')+i.tool:i.type),
        toolErrors:[...calls.filter(i=>i.error||i.result?.isError||i.result?.is_error||i.status==='failed'),...items.filter(i=>i.type==='error')]
          .map(i=>JSON.stringify(i.error??i.result??i.message).slice(0,300))}
    }}
}

function ask(client,options){
  const {args,env}=clients[client].start(options)
  return new Promise((done,fail)=>{
    const child=spawn(client,args,{cwd:options.cwd,env,timeout:900000})
    let out='',err=''
    child.stdout.setEncoding('utf8').on('data',d=>out+=d)
    child.stderr.setEncoding('utf8').on('data',d=>err+=d)
    child.on('error',fail).on('close',code=>{
      const events=out.split('\n').filter(l=>l.startsWith('{')).map(l=>JSON.parse(l))
      const reply=clients[client].read(events,options)
      if(!reply)return fail(Error(`${client} exited ${code}: ${err.slice(-500)}`))
      done({events,reply})
    })
    child.stdin.end(options.prompt)
  })
}

export async function rehearse(name,{out,client='claude',model=clients[client].model}){
  const {turns,readOnly=false,eager=false}=scenarios[name]
  const folder=join(out,name),cwd=mkdtempSync(join(tmpdir(),'aw50-client-')),library=mkdtempSync(join(tmpdir(),'aw50-library-'))
  mkdirSync(folder,{recursive:true})
  const server={command:process.execPath,args:[join(root,'mcp.mjs'),...(readOnly?['--read-only']:[])],env:{AZWEAVE_DIR:library}}
  const report={name,cli:client,readOnly,eager,turns:[]},visible=[]
  let session
  try{
    for(const [i,prompt] of turns().entries()){
      const start=Date.now(),{events,reply}=await ask(client,{server,cwd,prompt,session,model,eager})
      writeFileSync(join(folder,`turn-${i+1}.jsonl`),events.map(e=>JSON.stringify(e)).join('\n'))
      session=reply.session??session
      report.client??=reply.client
      const {tools,toolErrors,failed,reason,usage,cost}=reply
      report.turns.push({seconds:Math.round((Date.now()-start)/1000),failed,reason,tools,toolErrors,usage,cost})
      visible.push(`## SE ${i+1}\n\n${prompt}\n\n## Assistant ${i+1}\n\n${reply.text}`)
      report.files=Object.fromEntries(readdirSync(library).filter(f=>/\.(azweave|d2)$/.test(f)).map(f=>[f,readFileSync(join(library,f),'utf8')]))
      writeFileSync(join(folder,'visible.md'),visible.join('\n\n'))
      writeFileSync(join(folder,'report.json'),JSON.stringify(report,null,2))
      if(failed)break
    }
    return report
  }finally{
    // Windows can hold a folder briefly after the client exits. Keep the result.
    for(const dir of [cwd,library])try{rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:500})}
    catch{console.error('Remove this temporary folder: '+dir)}
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [target,...rest]=process.argv.slice(2)
  if(!target||target.startsWith('--'))throw Error('Name an output folder outside the repository.')
  const option=flag=>{const at=rest.indexOf(flag);return at<0?undefined:rest.splice(at,2)[1]}
  const client=option('--client')??'claude',model=option('--model')
  if(!clients[client])throw Error('Unknown client '+client)
  // Only Claude Code has a switch for loading every tool up front.
  const names=rest.length?rest:Object.keys(scenarios).filter(name=>client==='claude'||!scenarios[name].eager)
  for(const name of names)if(!scenarios[name])throw Error('Unknown scenario '+name)
  // Sessions have separate libraries, so they can run together.
  const results=await Promise.allSettled(names.map(name=>rehearse(name,{out:resolve(target),client,model})))
  for(const [i,r] of results.entries())console.log(names[i],r.status==='rejected'?'FAILED '+r.reason.message:
    JSON.stringify({client:r.value.client,files:Object.keys(r.value.files??{}),turns:r.value.turns.map(({usage,...t})=>t)}))
  // A usage limit can stop a session partway through. That is not a finding about AzWeave.
  for(const [i,r] of results.entries())for(const [n,turn] of (r.value?.turns??[]).entries())
    if(turn.failed)console.log(`${names[i]} STOPPED at turn ${n+1}: ${turn.reason}`)
  if(results.some(r=>r.status==='rejected'||r.value.turns.some(t=>t.failed)))process.exitCode=1
}
