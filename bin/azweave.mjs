#!/usr/bin/env node
// Offline architecture checks. No store, library discovery or implicit clock.
import {readFileSync,statSync} from 'node:fs'
import {parseArgs} from 'node:util'
import {Worker} from 'node:worker_threads'
import {isAzWeave} from '../src/core/formats.mjs'
import {utcTime} from '../src/core/digest.mjs'
import {exitDecisions} from '../src/intelligence/readiness.mjs'

const usage='Usage: node bin/azweave.mjs check FILE.azweave --spec FILE [--policy FILE]... [--format text|json] [--strict] [--evidence FILE --as-of UTC] [--baseline FILE]'
const advice={
  'invalid-arguments':usage,
  'digest-mismatch':'Review the selected pack against the pinned digest before repinning.',
  'missing-pack':'Supply each pinned policy pack with --policy FILE.',
  'read-failed':'Supply a readable local UTF-8 file.',
  'as-of-required':'Supply --as-of with --evidence.',
  'invalid-time':'Supply --as-of in UTC, e.g. 2026-12-18T09:30:00Z.',
  'compile-failed':'Check the .azweave source in the editor.',
  'execution-failed':'Check the local installation and build.',
  'invalid-json':'Correct the JSON syntax.'
}
class InputError extends Error{
  constructor(input,code){
    super(code)
    this.diagnostic={input,code}
  }
}
function options(args){
  const string={type:'string'}
  const {values,positionals,tokens}=parseArgs({args,allowPositionals:true,tokens:true,options:{
    spec:string,format:string,evidence:string,'as-of':string,baseline:string,strict:{type:'boolean'},policy:{...string,multiple:true}
  }})
  const [command,file]=positionals,seen=new Set()
  if(command!=='check'||positionals.length!==2||!isAzWeave(file)||!values.spec||!['text','json'].includes(values.format??'text'))
    throw new InputError('arguments','invalid-arguments')
  for(const {kind,name,value} of tokens)if(kind==='option'){
    if(value===''||name!=='policy'&&seen.has(name))throw new InputError('arguments','invalid-arguments')
    seen.add(name)
  }
  if(values.evidence&&!values['as-of'])throw new InputError('evidence','as-of-required')
  if(values['as-of'])try{utcTime(values['as-of'])}catch{throw new InputError('arguments','invalid-time')}
  return {...values,file}
}

function read(input,path){
  if(path===undefined)return
  try{
    if(/^(?:[\\/]{2}|[a-z][a-z\d+.-]*:\/\/)/i.test(path)||!statSync(path).isFile())throw Error()
    return new TextDecoder('utf8',{fatal:true,ignoreBOM:true}).decode(readFileSync(path))
  }catch{throw new InputError(input,'read-failed')}
}

function check({file,spec,policy=[],evidence,'as-of':asOf,baseline}){
  const workerData={source:read('source',file),companion:read('companion',spec),asOf,
    policies:policy.map(file=>read('policies',file)),
    evidence:read('evidence',evidence),baseline:read('baseline',baseline)}
  // D2 can print source-dependent warnings directly to either stream.
  // Accept only the structured response, even on engine startup failure.
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./check.mjs',import.meta.url),{workerData,stdout:true,stderr:true})
    worker.stdout.resume()
    worker.stderr.resume()
    let response
    worker.once('message',value=>{response=value})
    worker.once('error',reject)
    worker.once('exit',code=>{
      if(code||!response)reject(new InputError('check','execution-failed'))
      else resolve(response)
    })
  })
}

function text({strict,exitCode,readiness,results,excludedBoards,impact,packs=[],exclusions=[]}){
  const lines=[`Review readiness: ${readiness.status} · ${strict?'strict':'default'} exit ${exitCode}`,
    `Default: ${readiness.defaultExitCode} · Strict: ${readiness.strictExitCode} · Base diagram only. No approval recorded.`]
  if(excludedBoards)lines.push(`Excluded boards: ${excludedBoards}`)
  for(const {id,version,digest} of packs)lines.push(`Policy ${id} ${version}: ${digest}`)
  for(const {pack,rule} of exclusions)lines.push(`Excluded: ${pack}:${rule}`)
  for(const {id,requirement,basis,outcome,gating,reason} of results)
    lines.push(`${basis==='model'?'Model':'User-supplied observation'} ${id} (${requirement}): ${outcome}${reason?' · '+reason:''}${gating?'':' · for information'}`)
  for(const {id,code} of readiness.blockers)lines.push(`Blocker ${id}: ${code}`)
  if(impact){
    lines.push(`Affected requirements: ${impact.requirements.length}`)
    for(const {id,reasons} of impact.reasons)lines.push(`${id}: ${reasons.join(', ')}`)
  }
  return lines.join('\n')
}

const args=process.argv.slice(2)
let parsed,summary
try{
  parsed=options(args)
  summary=await check(parsed)
}catch(error){
  const diagnostic=error instanceof InputError?error.diagnostic:parsed?{input:'check',code:'execution-failed'}:{input:'arguments',code:'invalid-arguments'}
  summary={readiness:exitDecisions([],[diagnostic]),results:[],impact:null}
}
const strict=parsed?.strict??args.includes('--strict')
const json=parsed?parsed.format==='json':args.some((arg,i)=>arg==='--format=json'||arg==='--format'&&args[i+1]==='json')
const {readiness}=summary,exitCode=strict?readiness.strictExitCode:readiness.defaultExitCode
const output={strict,exitCode,...summary}
for(const {input,code,pointer} of readiness.diagnostics)
  process.stderr.write(`${input}${pointer??''}: ${code}. ${advice[code]??'Review this input in AzWeave.'}\n`)
process.stdout.write((json?JSON.stringify(output):text(output))+'\n')
process.exitCode=exitCode
